import {
  applyEditorCommandBatch,
  applyMotionRecipe,
  type EditorAudioClip,
  type EditorClip,
  type EditorCommand,
  type EditorKeyframe,
  type EditorMediaSourceRef,
  type EditorNestedSequence,
  type EditorOverlayClip,
  type EditorProjectV2,
  type EditorTextClip,
  type EditorTrack,
  type EditorTransition,
  type EditorVideoClip,
  editorClipAtSourceIn,
  editorClipWithLocalFades,
  editorClipWithRetainedFades,
  editorTextWithRetainedAnimation,
  type MediaAssetVersion,
  type MotionRecipe,
} from '@continuum/contracts';
import type { TimelineInputSource, TimelineItem } from '../../types';
import {
  type ClipTransition,
  computeOutputPlacements,
  overlapInSecFor,
} from '../../utils/render/transitions';
import type { ClipPlacement } from './commentMapping';
import { computeLayout, type TimelineLayout } from './useTimelineEditorModel';

export type EditorCommandDraft = EditorCommand extends infer Command
  ? Command extends EditorCommand
    ? Omit<Command, 'commandId' | 'idempotencyKey' | 'expectedRevision' | 'issuedAt' | 'actor'>
    : never
  : never;

export interface EditorAssemblyOperation {
  label: string;
  forward: EditorCommandDraft[];
  inverse: EditorCommandDraft[];
}

export const MIN_ASSEMBLY_CLIP_SEC = 0.1;
/** What a placed source gets when nothing knows its real length (a still, an unprobeable URL). */
export const DEFAULT_PLACED_CLIP_SEC = 3;

// A media bin source pinned to a Library version is placed as that exact version; one
// that is only a wire on the canvas is placed as the canvas node it came from. Both are
// durable references, but only the pinned one can reach the final render — the render
// job builder refuses anything else, by name (video-projects/store.ts).
export function editorSourceRef(source: TimelineInputSource): EditorMediaSourceRef {
  return source.sourceAssetId && source.sourceVersionId
    ? {
        sourceType: 'library_asset',
        assetId: source.sourceAssetId,
        renditionId: source.sourceVersionId,
      }
    : { sourceType: 'canvas_node', nodeId: source.nodeId };
}

function placementStart(project: EditorProjectV2, requested: number): number {
  if (project.durationSec < MIN_ASSEMBLY_CLIP_SEC) {
    throw new Error('The assembly needs at least 0.1 seconds before media can be placed.');
  }
  return Math.max(0, Math.min(requested, project.durationSec - MIN_ASSEMBLY_CLIP_SEC));
}

export function exactVersionPreviewUrl(
  versions: readonly MediaAssetVersion[],
  versionId: string,
): string | undefined {
  const exact = versions.find((version) => version.id === versionId);
  // The editor plays an MP4's ready 720p `preview_video` (same timing, a fraction of the
  // bitrate; the export reads the version itself, server-side). Any other preview can be a
  // poster image, unplayable in the timeline's <video>, and the H.264 ladder drops alpha, so
  // a WebM/MOV cutout keeps its own file.
  const proxy =
    exact?.mimeType === 'video/mp4' &&
    exact.preview?.role === 'preview_video' &&
    exact.preview.state === 'ready'
      ? exact.preview.signedUrl
      : null;
  return proxy ?? exact?.signedUrl ?? exact?.preview?.signedUrl ?? undefined;
}

export function primaryVideoTrack(
  project: EditorProjectV2,
): Extract<EditorTrack, { kind: 'video' }> | undefined {
  const tracks = project.tracks.filter(
    (track): track is Extract<EditorTrack, { kind: 'video' }> => track.kind === 'video',
  );
  return tracks.find((track) => track.id === 'production-masters') ?? tracks[0];
}

export function orderedVideoClips(
  track: Extract<EditorTrack, { kind: 'video' }> | undefined,
): EditorVideoClip[] {
  return [...(track?.clips ?? [])].sort(
    (left, right) =>
      left.timelineStartSec - right.timelineStartSec || left.id.localeCompare(right.id),
  );
}

export function videoTimelineItems(project: EditorProjectV2): TimelineItem[] {
  const clips = orderedVideoClips(primaryVideoTrack(project));
  return clips.map((clip, order) => ({
    id: clip.id,
    order,
    sourceNodeId: clip.id,
    kind: 'video',
    trimStartSec: clip.sourceInSec,
    trimEndSec: clip.sourceInSec + clip.durationSec * clip.playbackRate,
    muteAudio: !clip.audioEnabled,
    transition:
      order > 0
        ? clipTransitionForBoundary(project.transitions, clips[order - 1].id, clip.id)
        : undefined,
  }));
}

/** Clips sit where they were authored: a gap in the edit is a gap on the ruler. */
export function videoLayout(project: EditorProjectV2, pxPerSec: number): TimelineLayout {
  const clips = new Map(
    orderedVideoClips(primaryVideoTrack(project)).map((clip) => [clip.id, clip] as const),
  );
  const packed = computeLayout(
    videoTimelineItems(project),
    (item) => clips.get(item.id)?.durationSec ?? MIN_ASSEMBLY_CLIP_SEC,
    pxPerSec,
  );
  const placed = packed.clips.map((placement) => {
    const startSec = clips.get(placement.item.id)?.timelineStartSec ?? placement.startSec;
    return { ...placement, startSec, leftPx: startSec * pxPerSec };
  });
  return {
    clips: placed,
    totalSec: placed.reduce((end, clip) => Math.max(end, clip.startSec + clip.durationSec), 0),
  };
}

export type PrimarySegment =
  | {
      kind: 'clip';
      clip: EditorVideoClip;
      startSec: number;
      durationSec: number;
      /** How much of this clip's head plays over the clip before it. */
      overlapSec: number;
    }
  | { kind: 'gap'; startSec: number; durationSec: number };

export const PRIMARY_SEGMENT_TOLERANCE_SEC = 0.001;

/**
 * The picture sequence as authored: every enabled clip of the lowest enabled video track in
 * time order, with the empty stretches before, between and after them named as gaps up to the
 * project's end. The edit view and the export both read this, so they cannot disagree on
 * where a clip sits. Clips joined by a transition must meet exactly, and nothing else overlaps.
 */
export function primarySegments(project: EditorProjectV2): PrimarySegment[] {
  const primary = project.tracks
    .filter(
      (track): track is Extract<EditorTrack, { kind: 'video' }> =>
        track.kind === 'video' && track.enabled,
    )
    .sort((left, right) => left.order - right.order)[0];
  const clips = orderedVideoClips(primary).filter((clip) => clip.enabled);
  const transitions = project.transitions.filter(
    (transition) => transition.trackId === primary?.id,
  );
  const segments: PrimarySegment[] = [];
  let cursorSec = 0;
  for (const [index, clip] of clips.entries()) {
    const joinSec = joinOverlapSec(transitions, clips[index - 1]?.id, clip.id);
    const overlapSec = joinSec ?? 0;
    const expectedStartSec = cursorSec - overlapSec;
    const gapSec = clip.timelineStartSec - expectedStartSec;
    if (
      gapSec < -PRIMARY_SEGMENT_TOLERANCE_SEC ||
      (joinSec !== null && gapSec > PRIMARY_SEGMENT_TOLERANCE_SEC)
    ) {
      throw new Error(
        `Primary clip "${clip.id}" starts at ${clip.timelineStartSec}s; the canonical sequence requires ${expectedStartSec}s.`,
      );
    }
    if (gapSec > PRIMARY_SEGMENT_TOLERANCE_SEC) {
      segments.push({ kind: 'gap', startSec: cursorSec, durationSec: gapSec });
    }
    segments.push({
      kind: 'clip',
      clip,
      startSec: clip.timelineStartSec,
      durationSec: clip.durationSec,
      overlapSec,
    });
    cursorSec = clip.timelineStartSec + clip.durationSec;
  }
  const tailSec = project.durationSec - cursorSec;
  if (tailSec < -PRIMARY_SEGMENT_TOLERANCE_SEC) {
    throw new Error(
      `Project duration ${project.durationSec}s does not match the canonical sequence duration ${cursorSec}s.`,
    );
  }
  if (tailSec > PRIMARY_SEGMENT_TOLERANCE_SEC) {
    segments.push({ kind: 'gap', startSec: cursorSec, durationSec: tailSec });
  }
  return segments;
}

export function editorProjectV2CommentPlacements(
  project: EditorProjectV2,
  layout: TimelineLayout,
): ClipPlacement[] {
  const videoById = new Map(
    project.tracks
      .filter((track): track is Extract<EditorTrack, { kind: 'video' }> => track.kind === 'video')
      .flatMap((track) => track.clips.map((clip) => [clip.id, clip] as const)),
  );
  const base = layout.clips.flatMap((placement): ClipPlacement[] => {
    const clip = videoById.get(placement.item.id);
    if (!clip || clip.source.sourceType !== 'library_asset') return [];
    return [
      {
        itemId: clip.id,
        assetId: clip.source.assetId,
        trimStartSec: clip.sourceInSec,
        trimEndSec: clip.sourceInSec + placement.durationSec * clip.playbackRate,
        speed: clip.playbackRate,
        outputStartSec: placement.startSec,
        track: 'base',
      },
    ];
  });
  const overlays = project.tracks
    .filter((track): track is Extract<EditorTrack, { kind: 'overlay' }> => track.kind === 'overlay')
    .flatMap((track) => track.clips)
    .flatMap((clip): ClipPlacement[] => {
      if (clip.mediaKind !== 'video' || clip.source.sourceType !== 'library_asset' || !clip.enabled)
        return [];
      const trimStartSec = clip.sourceInSec ?? 0;
      return [
        {
          itemId: clip.id,
          assetId: clip.source.assetId,
          trimStartSec,
          trimEndSec: trimStartSec + clip.durationSec,
          speed: 1,
          outputStartSec: clip.timelineStartSec,
          track: 'overlay',
        },
      ];
    });
  return [...base, ...overlays];
}

function findTrack(project: EditorProjectV2, trackId: string): EditorTrack {
  const track = project.tracks.find((candidate) => candidate.id === trackId);
  if (!track) throw new Error(`Timeline track "${trackId}" was not found.`);
  return track;
}

function findClip(project: EditorProjectV2, trackId: string, clipId: string): EditorClip {
  const clip = findTrack(project, trackId).clips.find((candidate) => candidate.id === clipId);
  if (!clip) throw new Error(`Timeline clip "${clipId}" was not found.`);
  return clip;
}

// The transitions the compositor draws beyond the original dissolve / slide / wipe / zoom set. The
// layout needs the right one: `flash` sits on the cut while the rest overlap, and reading one as
// a dissolve would place every clip after it half a transition off the render.
const NEW_TRANSITION_TYPES: Partial<
  Record<EditorTransition['transitionType'], ClipTransition['type']>
> = { blur: 'blur', zoom_blur: 'zoomBlur', flash: 'flash', glitch: 'glitch' };

function whipFor(transition: EditorTransition): ClipTransition['type'] | undefined {
  if (transition.transitionType !== 'whip') return undefined;
  const { direction } = transition.parameters;
  return direction === 'right'
    ? 'whipRight'
    : direction === 'up'
      ? 'whipUp'
      : direction === 'down'
        ? 'whipDown'
        : 'whipLeft';
}

function clipTransitionForBoundary(
  transitions: readonly EditorTransition[],
  fromClipId: string,
  toClipId: string,
): ClipTransition | undefined {
  const transition = transitions.find(
    (candidate) => candidate.fromClipId === fromClipId && candidate.toClipId === toClipId,
  );
  if (!transition || transition.transitionType === 'cut') return undefined;
  const type: ClipTransition['type'] =
    transition.transitionType === 'crossfade'
      ? 'crossDissolve'
      : transition.transitionType === 'dip_to_black'
        ? 'fade'
        : transition.transitionType === 'dip_to_white'
          ? 'dipWhite'
          : transition.transitionType === 'slide'
            ? transition.parameters.direction === 'right'
              ? 'slideRight'
              : transition.parameters.direction === 'up'
                ? 'slideUp'
                : transition.parameters.direction === 'down'
                  ? 'slideDown'
                  : 'slideLeft'
            : transition.transitionType === 'wipe'
              ? transition.parameters.direction === 'right'
                ? 'wipeRight'
                : 'wipeLeft'
              : transition.transitionType === 'zoom'
                ? 'zoomIn'
                : (NEW_TRANSITION_TYPES[transition.transitionType] ??
                  whipFor(transition) ??
                  'crossDissolve');
  return { type, durationSec: transition.durationSec };
}

/** The head overlap of a joined pair; null when no transition joins these two clips. */
export function joinOverlapSec(
  transitions: readonly EditorTransition[],
  fromClipId: string | undefined,
  toClipId: string,
): number | null {
  const joined = transitions.some(
    (transition) => transition.fromClipId === fromClipId && transition.toClipId === toClipId,
  );
  if (!fromClipId || !joined) return null;
  return overlapInSecFor(clipTransitionForBoundary(transitions, fromClipId, toClipId));
}

/** The clips laid end to end from zero in the given order, joined pairs overlapping. */
export function positionedVideoClips(
  clips: readonly EditorVideoClip[],
  transitions: readonly EditorTransition[],
): EditorVideoClip[] {
  const { placements } = computeOutputPlacements(
    clips.map((clip, index) => ({
      outputDurationSec: clip.durationSec,
      crossDissolveInSec:
        index > 0
          ? overlapInSecFor(clipTransitionForBoundary(transitions, clips[index - 1].id, clip.id))
          : 0,
    })),
  );
  return clips.map((clip, index) => ({
    ...clip,
    timelineStartSec: placements[index]?.outputStartSec ?? 0,
  }));
}

export function moveCommands(
  trackId: string,
  clips: readonly EditorVideoClip[],
  transitions: readonly EditorTransition[] = [],
): EditorCommandDraft[] {
  return positionedVideoClips(clips, transitions).map((clip) => {
    const command: EditorCommandDraft = {
      commandType: 'move_clip',
      clipId: clip.id,
      fromTrackId: trackId,
      toTrackId: trackId,
      timelineStartSec: clip.timelineStartSec,
    };
    return command;
  });
}

function projectEndWithTrack(
  project: EditorProjectV2,
  trackId: string,
  replacementClips: readonly EditorClip[],
): number {
  return Math.max(
    0,
    ...project.tracks.flatMap((track) =>
      (track.id === trackId ? replacementClips : track.clips).map(
        (clip) => clip.timelineStartSec + clip.durationSec,
      ),
    ),
  );
}

export function reorderVideoOperation(
  project: EditorProjectV2,
  trackId: string,
  fromClipId: string,
  toClipId: string,
): EditorAssemblyOperation | null {
  const track = findTrack(project, trackId);
  if (track.kind !== 'video') throw new Error('Only a video track can be reordered.');
  const current = orderedVideoClips(track);
  const from = current.findIndex((clip) => clip.id === fromClipId);
  const to = current.findIndex((clip) => clip.id === toClipId);
  if (from < 0 || to < 0 || from === to) return null;
  const next = [...current];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return {
    label: 'Reorder clips',
    forward: moveCommands(trackId, next, project.transitions),
    inverse: moveCommands(trackId, current, project.transitions),
  };
}

export function trimClipOperation(
  project: EditorProjectV2,
  trackId: string,
  clipId: string,
  input: { sourceInSec?: number; durationSec: number },
): EditorAssemblyOperation {
  const clip = findClip(project, trackId, clipId);
  if (!('sourceInSec' in clip)) throw new Error('This clip does not have trimmable media.');
  const durationSec = Math.max(
    MIN_ASSEMBLY_CLIP_SEC,
    Math.min(input.durationSec, clip.durationSec),
  );
  const sourceInSec = Math.max(0, input.sourceInSec ?? clip.sourceInSec ?? 0);
  const track = findTrack(project, trackId);
  const timelineReflow =
    track.kind === 'video'
      ? moveCommands(
          trackId,
          orderedVideoClips(track).map((candidate) =>
            candidate.id === clipId ? { ...candidate, durationSec } : candidate,
          ),
          project.transitions,
        )
      : [];
  const inverseReflow =
    track.kind === 'video'
      ? moveCommands(trackId, orderedVideoClips(track), project.transitions)
      : [];
  const replacementClips = track.clips.map((candidate) =>
    candidate.id === clipId ? { ...candidate, durationSec } : candidate,
  );
  const positionedReplacement =
    track.kind === 'video'
      ? positionedVideoClips(replacementClips as EditorVideoClip[], project.transitions)
      : replacementClips;
  const nextDurationSec = projectEndWithTrack(project, trackId, positionedReplacement);
  return {
    label: 'Trim clip',
    forward: [
      {
        commandType: 'trim_clip',
        trackId,
        clipId,
        sourceInSec,
        timelineStartSec: clip.timelineStartSec,
        durationSec,
      },
      ...timelineReflow,
      { commandType: 'set_project_metadata', durationSec: nextDurationSec },
    ],
    inverse: [
      {
        commandType: 'trim_clip',
        trackId,
        clipId,
        sourceInSec: clip.sourceInSec,
        timelineStartSec: clip.timelineStartSec,
        durationSec: clip.durationSec,
      },
      ...inverseReflow,
      { commandType: 'set_project_metadata', durationSec: project.durationSec },
    ],
  };
}

export function splitClipOperation(
  project: EditorProjectV2,
  trackId: string,
  clipId: string,
  splitAtSec: number,
  rightClipId: string,
): EditorAssemblyOperation | null {
  const clip = findClip(project, trackId, clipId);
  if (
    splitAtSec <= MIN_ASSEMBLY_CLIP_SEC ||
    splitAtSec >= clip.durationSec - MIN_ASSEMBLY_CLIP_SEC
  ) {
    return null;
  }
  return {
    label: 'Split clip',
    forward: [{ commandType: 'split_clip', trackId, clipId, splitAtSec, rightClipId }],
    inverse: [
      { commandType: 'remove_clip', trackId, clipId: rightClipId },
      {
        commandType: 'trim_clip',
        trackId,
        clipId,
        ...('sourceInSec' in clip ? { sourceInSec: clip.sourceInSec } : {}),
        timelineStartSec: clip.timelineStartSec,
        durationSec: clip.durationSec,
      },
    ],
  };
}

export function removeClipOperation(
  project: EditorProjectV2,
  trackId: string,
  clipId: string,
): EditorAssemblyOperation {
  const clip = findClip(project, trackId, clipId);
  const track = findTrack(project, trackId);
  const currentVideo = track.kind === 'video' ? orderedVideoClips(track) : [];
  const remainingVideo = currentVideo.filter((candidate) => candidate.id !== clipId);
  let remainingStart = 0;
  const positionedRemaining = remainingVideo.map((candidate) => {
    const positioned = { ...candidate, timelineStartSec: remainingStart };
    remainingStart += candidate.durationSec;
    return positioned;
  });
  const remainingClips =
    track.kind === 'video'
      ? positionedRemaining
      : track.clips.filter((candidate) => candidate.id !== clipId);
  const nextDurationSec = projectEndWithTrack(project, trackId, remainingClips);
  return {
    label: 'Delete clip',
    forward: [
      { commandType: 'remove_clip', trackId, clipId },
      ...(track.kind === 'video' ? moveCommands(trackId, remainingVideo, project.transitions) : []),
      { commandType: 'set_project_metadata', durationSec: nextDurationSec },
    ],
    inverse: [
      { commandType: 'upsert_clip', trackId, clip },
      ...(track.kind === 'video' ? moveCommands(trackId, currentVideo, project.transitions) : []),
      { commandType: 'set_project_metadata', durationSec: project.durationSec },
    ],
  };
}

function nextTrackOrder(project: EditorProjectV2): number {
  return Math.max(-1, ...project.tracks.map((track) => track.order)) + 1;
}

// Append a media bin source to the end of the primary video track. Appending — rather
// than dropping at the playhead — is what keeps the sequence canonical: the reducer
// requires every primary clip to start where the one before it ends, and reordering
// afterwards is already a drag away.
export function placeVideoOperation(
  project: EditorProjectV2,
  input: { source: TimelineInputSource; durationSec?: number },
): EditorAssemblyOperation {
  const existingTrack = primaryVideoTrack(project);
  const trackId = existingTrack?.id ?? 'production-masters';
  const clipId = crypto.randomUUID();
  const timelineStartSec = orderedVideoClips(existingTrack).reduce(
    (end, clip) => Math.max(end, clip.timelineStartSec + clip.durationSec),
    0,
  );
  const clip: EditorVideoClip = {
    id: clipId,
    name: input.source.label,
    timelineStartSec,
    durationSec: Math.max(MIN_ASSEMBLY_CLIP_SEC, input.durationSec || DEFAULT_PLACED_CLIP_SEC),
    enabled: true,
    locked: false,
    tags: [],
    kind: 'video',
    source: editorSourceRef(input.source),
    sourceInSec: 0,
    playbackRate: 1,
    reverse: false,
    transform: {
      position: { x: 0.5, y: 0.5, unit: 'normalized' },
      scaleX: 1,
      scaleY: 1,
      rotationDeg: 0,
      rotateXDeg: 0,
      rotateYDeg: 0,
      perspective: 0,
      anchorX: 0.5,
      anchorY: 0.5,
      opacity: 1,
    },
    crop: { left: 0, top: 0, right: 0, bottom: 0 },
    blendMode: 'normal',
    audioEnabled: true,
    effects: [],
    keyframes: [],
  };
  const forward: EditorCommandDraft[] = [];
  if (!existingTrack) {
    forward.push({
      commandType: 'add_track',
      track: {
        id: trackId,
        name: 'Timeline',
        order: nextTrackOrder(project),
        enabled: true,
        locked: false,
        muted: false,
        solo: false,
        kind: 'video',
        clips: [],
      },
    });
  }
  forward.push({ commandType: 'upsert_clip', trackId, clip });
  return {
    label: 'Add clip',
    forward,
    inverse: [
      { commandType: 'remove_clip', trackId, clipId },
      ...(!existingTrack
        ? ([{ commandType: 'remove_track', trackId, deleteClips: true }] as EditorCommandDraft[])
        : []),
    ],
  };
}

export function upsertTextOperation(
  project: EditorProjectV2,
  input: {
    clipId?: string;
    text: string;
    timelineStartSec: number;
    durationSec: number;
    fontSizePx?: number;
    color?: string;
    x?: number;
    y?: number;
    animationIn?: 'none' | 'pop' | 'scaleIn' | 'floatIn';
    animationOut?: 'none' | 'pop' | 'scaleIn' | 'floatIn';
  },
): EditorAssemblyOperation {
  const text = input.text.trim();
  if (!text) throw new Error('Text overlays cannot be empty.');
  const existingTrack = project.tracks.find(
    (track): track is Extract<EditorTrack, { kind: 'text' }> => track.kind === 'text',
  );
  const existing = input.clipId
    ? existingTrack?.clips.find((clip) => clip.id === input.clipId)
    : undefined;
  const trackId = existingTrack?.id ?? `${project.sequenceId}:text`;
  const clipId = input.clipId ?? crypto.randomUUID();
  const timelineStartSec = placementStart(project, input.timelineStartSec);
  const maxDuration = project.durationSec - timelineStartSec;
  const retained =
    existing && input.durationSec !== existing.durationSec
      ? editorTextWithRetainedAnimation(existing)
      : existing;
  const clip: EditorTextClip = {
    id: clipId,
    name: existing?.name ?? 'Text overlay',
    timelineStartSec,
    durationSec: Math.max(MIN_ASSEMBLY_CLIP_SEC, Math.min(input.durationSec, maxDuration)),
    enabled: true,
    locked: false,
    tags: existing?.tags ?? [],
    kind: 'text',
    text,
    style: {
      fontFamily: existing?.style.fontFamily ?? 'Inter',
      fontSizePx: input.fontSizePx ?? existing?.style.fontSizePx ?? 64,
      fontWeight: existing?.style.fontWeight ?? 700,
      italic: existing?.style.italic ?? false,
      underline: existing?.style.underline ?? false,
      alignment: existing?.style.alignment ?? 'center',
      color: input.color ?? existing?.style.color ?? '#ffffff',
      backgroundColor: existing?.style.backgroundColor,
      outlineColor: existing?.style.outlineColor,
      outlineWidthPx: existing?.style.outlineWidthPx ?? 0,
      shadowColor: existing?.style.shadowColor,
      shadowBlurPx: existing?.style.shadowBlurPx ?? 0,
      lineHeight: existing?.style.lineHeight ?? 1.2,
      trackingEm: existing?.style.trackingEm ?? 0,
    },
    transform: {
      ...(existing?.transform ?? {
        position: { x: 0.5, y: 0.18, unit: 'normalized' as const },
        scaleX: 1,
        scaleY: 1,
        rotationDeg: 0,
        rotateXDeg: 0,
        rotateYDeg: 0,
        perspective: 0,
        anchorX: 0.5,
        anchorY: 0.5,
        opacity: 1,
      }),
      position: {
        x: input.x ?? existing?.transform.position.x ?? 0.5,
        y: input.y ?? existing?.transform.position.y ?? 0.18,
        unit: 'normalized',
      },
    },
    animationIn:
      input.animationIn === 'none' ? undefined : (input.animationIn ?? existing?.animationIn),
    animationOut:
      input.animationOut === 'none' ? undefined : (input.animationOut ?? existing?.animationOut),
    ...((input.animationIn !== undefined &&
      (input.animationIn === 'none' ? undefined : input.animationIn) !== existing?.animationIn) ||
    (input.animationOut !== undefined &&
      (input.animationOut === 'none' ? undefined : input.animationOut) !== existing?.animationOut)
      ? { textAnimationClock: undefined }
      : retained?.textAnimationClock
        ? { textAnimationClock: retained.textAnimationClock }
        : {}),
    effects: existing?.effects ?? [],
    keyframes: existing?.keyframes ?? [],
    ...(existing?.keyframeOffsetSec !== undefined
      ? { keyframeOffsetSec: existing.keyframeOffsetSec }
      : {}),
  };
  const forward: EditorCommandDraft[] = [];
  if (!existingTrack) {
    forward.push({
      commandType: 'add_track',
      track: {
        id: trackId,
        name: 'Text overlays',
        order: nextTrackOrder(project),
        enabled: true,
        locked: false,
        muted: false,
        solo: false,
        kind: 'text',
        clips: [],
      },
    });
  }
  forward.push({ commandType: 'upsert_clip', trackId, clip });
  return {
    label: existing ? 'Edit text overlay' : 'Add text overlay',
    forward,
    inverse: existing
      ? [{ commandType: 'upsert_clip', trackId, clip: existing }]
      : [
          { commandType: 'remove_clip', trackId, clipId },
          ...(!existingTrack
            ? ([
                { commandType: 'remove_track', trackId, deleteClips: true },
              ] as EditorCommandDraft[])
            : []),
        ],
  };
}

export function upsertOverlayOperation(
  project: EditorProjectV2,
  input: {
    clipId?: string;
    assetId: string;
    versionId: string;
    label: string;
    mediaKind: 'video' | 'image';
    timelineStartSec: number;
    durationSec: number;
    x?: number;
    y?: number;
    scale?: number;
    opacity?: number;
    rotationDeg?: number;
    rotateXDeg?: number;
    rotateYDeg?: number;
    perspective?: number;
  },
): EditorAssemblyOperation {
  const existingTrack = project.tracks.find(
    (track): track is Extract<EditorTrack, { kind: 'overlay' }> => track.kind === 'overlay',
  );
  const existing = input.clipId
    ? existingTrack?.clips.find((clip) => clip.id === input.clipId)
    : undefined;
  const trackId = existingTrack?.id ?? `${project.sequenceId}:overlays`;
  const clipId = input.clipId ?? crypto.randomUUID();
  const timelineStartSec = placementStart(project, input.timelineStartSec);
  const maxDuration = project.durationSec - timelineStartSec;
  const scale = Math.max(0.05, Math.min(4, input.scale ?? existing?.transform.scaleX ?? 0.4));
  const clip: EditorOverlayClip = {
    id: clipId,
    name: input.label.trim() || existing?.name || 'Overlay',
    timelineStartSec,
    durationSec: Math.max(MIN_ASSEMBLY_CLIP_SEC, Math.min(input.durationSec, maxDuration)),
    enabled: true,
    locked: false,
    tags: existing?.tags ?? [],
    kind: 'overlay',
    source: {
      sourceType: 'library_asset',
      assetId: input.assetId,
      renditionId: input.versionId,
    },
    mediaKind: input.mediaKind,
    sourceInSec: existing?.sourceInSec ?? 0,
    transform: {
      ...(existing?.transform ?? {
        position: { x: 0.5, y: 0.5, unit: 'normalized' as const },
        rotationDeg: 0,
        rotateXDeg: 0,
        rotateYDeg: 0,
        perspective: 0,
        anchorX: 0.5,
        anchorY: 0.5,
      }),
      position: {
        x: Math.max(0, Math.min(1, input.x ?? existing?.transform.position.x ?? 0.5)),
        y: Math.max(0, Math.min(1, input.y ?? existing?.transform.position.y ?? 0.5)),
        unit: 'normalized',
      },
      scaleX: scale,
      scaleY: scale,
      rotationDeg: input.rotationDeg ?? existing?.transform.rotationDeg ?? 0,
      rotateXDeg: input.rotateXDeg ?? existing?.transform.rotateXDeg ?? 0,
      rotateYDeg: input.rotateYDeg ?? existing?.transform.rotateYDeg ?? 0,
      perspective: input.perspective ?? existing?.transform.perspective ?? 0,
      opacity: Math.max(0, Math.min(1, input.opacity ?? existing?.transform.opacity ?? 1)),
    },
    crop: existing?.crop ?? { left: 0, top: 0, right: 0, bottom: 0 },
    blendMode: existing?.blendMode ?? 'normal',
    effects: existing?.effects ?? [],
    keyframes: existing?.keyframes ?? [],
    ...(existing?.keyframeOffsetSec !== undefined
      ? { keyframeOffsetSec: existing.keyframeOffsetSec }
      : {}),
    parentClipId: existing?.parentClipId,
  };
  const forward: EditorCommandDraft[] = [];
  if (!existingTrack) {
    forward.push({
      commandType: 'add_track',
      track: {
        id: trackId,
        name: 'Media overlays',
        order: nextTrackOrder(project),
        enabled: true,
        locked: false,
        muted: false,
        solo: false,
        kind: 'overlay',
        clips: [],
      },
    });
  }
  forward.push({ commandType: 'upsert_clip', trackId, clip });
  return {
    label: existing ? 'Edit media overlay' : 'Add media overlay',
    forward,
    inverse: existing
      ? [{ commandType: 'upsert_clip', trackId, clip: existing }]
      : [
          { commandType: 'remove_clip', trackId, clipId },
          ...(!existingTrack
            ? ([
                { commandType: 'remove_track', trackId, deleteClips: true },
              ] as EditorCommandDraft[])
            : []),
        ],
  };
}

export function applyAnimationStyleOperation(
  project: EditorProjectV2,
  input: {
    trackId: string;
    clipId: string;
    styleId: 'fade' | 'move' | 'scale' | 'rotate';
    timelineOffsetSec: number;
    durationSec?: number;
  },
): EditorAssemblyOperation {
  const track = project.tracks.find((candidate) => candidate.id === input.trackId);
  const clip = track?.clips.find((candidate) => candidate.id === input.clipId);
  const previous = clip && 'keyframes' in clip ? clip.keyframes : [];
  return {
    label: `Apply ${input.styleId} style`,
    forward: [
      {
        commandType: 'apply_animation_style',
        trackId: input.trackId,
        clipId: input.clipId,
        styleId: input.styleId,
        instanceId: crypto.randomUUID(),
        timelineOffsetSec: input.timelineOffsetSec,
        durationSec: input.durationSec ?? 0.4,
      },
    ],
    inverse: [
      {
        commandType: 'set_keyframes',
        trackId: input.trackId,
        clipId: input.clipId,
        keyframes: previous,
      },
    ],
  };
}

export function trimAnimationStyleOperation(
  project: EditorProjectV2,
  input: {
    trackId: string;
    clipId: string;
    instanceId: string;
    startSec: number;
    endSec: number;
  },
): EditorAssemblyOperation {
  const track = project.tracks.find((candidate) => candidate.id === input.trackId);
  const clip = track?.clips.find((candidate) => candidate.id === input.clipId);
  const previous = clip && 'keyframes' in clip ? clip.keyframes : [];
  return {
    label: 'Trim animation style',
    forward: [
      {
        commandType: 'trim_animation_style',
        trackId: input.trackId,
        clipId: input.clipId,
        instanceId: input.instanceId,
        startSec: input.startSec,
        endSec: input.endSec,
      },
    ],
    inverse: [
      {
        commandType: 'set_keyframes',
        trackId: input.trackId,
        clipId: input.clipId,
        keyframes: previous,
      },
    ],
  };
}

export function setClipParentOperation(
  project: EditorProjectV2,
  input: { trackId: string; clipId: string; parentClipId: string | null },
): EditorAssemblyOperation {
  const track = project.tracks.find((candidate) => candidate.id === input.trackId);
  const clip = track?.clips.find((candidate) => candidate.id === input.clipId);
  return {
    label: 'Set clip parent',
    forward: [
      {
        commandType: 'set_clip_parent',
        trackId: input.trackId,
        clipId: input.clipId,
        parentClipId: input.parentClipId,
      },
    ],
    inverse: [
      {
        commandType: 'set_clip_parent',
        trackId: input.trackId,
        clipId: input.clipId,
        parentClipId: clip && 'parentClipId' in clip ? (clip.parentClipId ?? null) : null,
      },
    ],
  };
}

export function applyMotionRecipeOperation(
  project: EditorProjectV2,
  input: { trackId: string; clipId: string; recipe: MotionRecipe },
): EditorAssemblyOperation {
  const track = project.tracks.find((candidate) => candidate.id === input.trackId);
  const clip = track?.clips.find((candidate) => candidate.id === input.clipId);
  if (!clip || !('keyframes' in clip)) throw new Error('Clip does not support a motion Element.');
  const next = applyMotionRecipe(clip, input.recipe);
  return {
    label: 'Place motion Element',
    forward: [{ commandType: 'upsert_clip', trackId: input.trackId, clip: next }],
    inverse: [{ commandType: 'upsert_clip', trackId: input.trackId, clip }],
  };
}

export function upsertKeyframeOperation(
  project: EditorProjectV2,
  input: { trackId: string; clipId: string; keyframe: EditorKeyframe },
): EditorAssemblyOperation {
  const track = project.tracks.find((candidate) => candidate.id === input.trackId);
  const clip = track?.clips.find((candidate) => candidate.id === input.clipId);
  const previous = clip && 'keyframes' in clip ? clip.keyframes : [];
  return {
    label: 'Set keyframe',
    forward: [
      {
        commandType: 'upsert_keyframe',
        trackId: input.trackId,
        clipId: input.clipId,
        keyframe: previous.some((key) => key.id === input.keyframe.id)
          ? input.keyframe
          : { ...input.keyframe, timeSec: input.keyframe.timeSec + (clip?.keyframeOffsetSec ?? 0) },
      },
    ],
    inverse: [
      {
        commandType: 'set_keyframes',
        trackId: input.trackId,
        clipId: input.clipId,
        keyframes: previous,
      },
    ],
  };
}

export function precomposeClipsOperation(
  project: EditorProjectV2,
  input: { clipIds: string[]; name?: string },
): EditorAssemblyOperation {
  const nestedSequenceId = crypto.randomUUID();
  const instanceClipId = crypto.randomUUID();
  const existingTrack = project.tracks.find((track) => track.kind === 'nested_sequence');
  const instanceTrackId = existingTrack?.id ?? `${project.sequenceId}:precomps`;
  const first = project.tracks
    .flatMap((track): EditorClip[] => track.clips)
    .find((clip) => input.clipIds.includes(clip.id));
  return {
    label: 'Precompose',
    forward: [
      {
        commandType: 'precompose_clips',
        clipIds: input.clipIds,
        nestedSequenceId,
        instanceClipId,
        instanceTrackId,
        name: input.name ?? first?.name ?? 'Precomp',
      },
    ],
    inverse: [
      {
        commandType: 'restore_timeline_snapshot',
        snapshot: {
          sourceRevision: project.revision,
          sourceFingerprint: project.fingerprint,
          durationSec: project.durationSec,
          tracks: project.tracks,
          transitions: project.transitions,
          nestedSequences: project.nestedSequences,
        },
      },
    ],
  };
}

export function viewProjectForSequence(
  project: EditorProjectV2,
  sequenceId: string | null,
): EditorProjectV2 {
  if (!sequenceId) return project;
  const nested = project.nestedSequences.find((sequence) => sequence.id === sequenceId);
  if (!nested) return project;
  return {
    ...project,
    durationSec: nested.durationSec,
    canvas: nested.canvas,
    tracks: nested.tracks,
    transitions: nested.transitions,
  };
}

export function applyNestedSequenceEdit(
  project: EditorProjectV2,
  sequenceId: string,
  operation: EditorAssemblyOperation,
): EditorAssemblyOperation {
  const nested = project.nestedSequences.find((sequence) => sequence.id === sequenceId);
  if (!nested) return operation;
  const view = viewProjectForSequence(project, sequenceId);
  const issuedAt = '2026-01-01T00:00:00.000Z';
  const actor = { actorId: 'assembly', actorType: 'user' as const };
  const apply = (base: EditorProjectV2, drafts: EditorAssemblyOperation['forward']) =>
    applyEditorCommandBatch(base, {
      batchId: `nested-${base.revision}`,
      projectId: base.projectId,
      sequenceId: base.sequenceId,
      idempotencyKey: `nested-key-${base.revision}-${drafts.length}`,
      expectedRevision: base.revision,
      expectedFingerprint: base.fingerprint,
      atomic: true,
      issuedAt,
      actor,
      commands: drafts.map(
        (draft, index) =>
          ({
            ...draft,
            commandId: `nested-cmd-${base.revision}-${index}`,
            idempotencyKey: `nested-cmd-key-${base.revision}-${index}`,
            expectedRevision: base.revision,
            issuedAt,
            actor,
          }) as EditorCommand,
      ),
    });
  const nextView = apply(view, operation.forward);
  const nextSequence: EditorNestedSequence = {
    ...nested,
    durationSec: nextView.durationSec,
    canvas: nextView.canvas,
    tracks: nextView.tracks,
    transitions: nextView.transitions,
  };
  return {
    label: operation.label,
    forward: [{ commandType: 'set_nested_sequence', sequence: nextSequence }],
    inverse: [{ commandType: 'set_nested_sequence', sequence: nested }],
  };
}

export function upsertTransitionOperation(
  project: EditorProjectV2,
  input: {
    transitionId?: string;
    trackId: string;
    fromClipId: string;
    toClipId: string;
    transitionType: EditorTransition['transitionType'];
    durationSec: number;
  },
): EditorAssemblyOperation {
  const existing = input.transitionId
    ? project.transitions.find((transition) => transition.id === input.transitionId)
    : project.transitions.find(
        (transition) =>
          transition.trackId === input.trackId &&
          transition.fromClipId === input.fromClipId &&
          transition.toClipId === input.toClipId,
      );
  const track = findTrack(project, input.trackId);
  if (track.kind !== 'video') throw new Error('Transitions require a video track.');
  const from = track.clips.find((clip) => clip.id === input.fromClipId);
  const to = track.clips.find((clip) => clip.id === input.toClipId);
  if (!from || !to) throw new Error('Both transition clips must exist on the video track.');
  const transition: EditorTransition = {
    id: existing?.id ?? input.transitionId ?? crypto.randomUUID(),
    trackId: input.trackId,
    fromClipId: input.fromClipId,
    toClipId: input.toClipId,
    transitionType: input.transitionType,
    durationSec: Math.max(
      MIN_ASSEMBLY_CLIP_SEC,
      Math.min(input.durationSec, from.durationSec, to.durationSec),
    ),
    alignment: existing?.alignment ?? 'centered',
    parameters: existing?.parameters ?? {},
    transitionId: existing?.transitionId,
  };
  const nextTransitions = existing
    ? project.transitions.map((candidate) =>
        candidate.id === transition.id ? transition : candidate,
      )
    : [...project.transitions, transition];
  const ordered = orderedVideoClips(track);
  const positioned = positionedVideoClips(ordered, nextTransitions);
  const nextDurationSec = projectEndWithTrack(project, input.trackId, positioned);
  return {
    label: existing ? 'Edit transition' : 'Add transition',
    forward: [
      { commandType: 'upsert_transition', transition },
      ...moveCommands(input.trackId, ordered, nextTransitions),
      { commandType: 'set_project_metadata', durationSec: nextDurationSec },
    ],
    inverse: existing
      ? [
          { commandType: 'upsert_transition', transition: existing },
          ...moveCommands(input.trackId, ordered, project.transitions),
          { commandType: 'set_project_metadata', durationSec: project.durationSec },
        ]
      : [
          { commandType: 'remove_transition', transitionId: transition.id },
          ...moveCommands(input.trackId, ordered, project.transitions),
          { commandType: 'set_project_metadata', durationSec: project.durationSec },
        ],
  };
}

export function removeTransitionOperation(
  project: EditorProjectV2,
  transitionId: string,
): EditorAssemblyOperation {
  const transition = project.transitions.find((candidate) => candidate.id === transitionId);
  if (!transition) throw new Error('Timeline transition was not found.');
  const track = findTrack(project, transition.trackId);
  if (track.kind !== 'video') throw new Error('Transitions require a video track.');
  const ordered = orderedVideoClips(track);
  const nextTransitions = project.transitions.filter((candidate) => candidate.id !== transitionId);
  const positioned = positionedVideoClips(ordered, nextTransitions);
  const nextDurationSec = projectEndWithTrack(project, transition.trackId, positioned);
  return {
    label: 'Delete transition',
    forward: [
      { commandType: 'remove_transition', transitionId },
      ...moveCommands(transition.trackId, ordered, nextTransitions),
      { commandType: 'set_project_metadata', durationSec: nextDurationSec },
    ],
    inverse: [
      { commandType: 'upsert_transition', transition },
      ...moveCommands(transition.trackId, ordered, project.transitions),
      { commandType: 'set_project_metadata', durationSec: project.durationSec },
    ],
  };
}

export function placeAudioOperation(
  project: EditorProjectV2,
  input: {
    source: TimelineInputSource;
    timelineStartSec: number;
    sourceDurationSec?: number;
  },
): EditorAssemblyOperation {
  const existingTrack = project.tracks.find(
    (track): track is Extract<EditorTrack, { kind: 'audio' }> =>
      track.kind === 'audio' && track.id !== `${project.sequenceId}:audio`,
  );
  const trackId = existingTrack?.id ?? `${project.sequenceId}:soundtrack`;
  const clipId = crypto.randomUUID();
  const start = placementStart(project, input.timelineStartSec);
  const available = project.durationSec - start;
  const durationSec = Math.max(
    MIN_ASSEMBLY_CLIP_SEC,
    Math.min(input.sourceDurationSec ?? available, available),
  );
  const clip: EditorAudioClip = {
    id: clipId,
    name: input.source.label,
    timelineStartSec: start,
    durationSec,
    enabled: true,
    locked: false,
    tags: [],
    kind: 'audio',
    source: editorSourceRef(input.source),
    sourceInSec: 0,
    playbackRate: 1,
    reverse: false,
    volume: 1,
    pan: 0,
    muted: false,
    fadeInSec: 0,
    fadeOutSec: 0,
    effects: [],
    keyframes: [],
  };
  const forward: EditorCommandDraft[] = [];
  if (!existingTrack) {
    forward.push({
      commandType: 'add_track',
      track: {
        id: trackId,
        name: 'Soundtrack',
        order: nextTrackOrder(project),
        enabled: true,
        locked: false,
        muted: false,
        solo: false,
        kind: 'audio',
        clips: [],
      },
    });
  }
  forward.push({ commandType: 'upsert_clip', trackId, clip });
  return {
    label: 'Add audio',
    forward,
    inverse: [
      { commandType: 'remove_clip', trackId, clipId },
      ...(!existingTrack
        ? ([{ commandType: 'remove_track', trackId, deleteClips: true }] as EditorCommandDraft[])
        : []),
    ],
  };
}

export function patchAudioOperation(
  project: EditorProjectV2,
  trackId: string,
  clipId: string,
  patch: Partial<
    Pick<
      EditorAudioClip,
      'timelineStartSec' | 'sourceInSec' | 'durationSec' | 'volume' | 'fadeInSec' | 'fadeOutSec'
    >
  >,
): EditorAssemblyOperation {
  const current = findClip(project, trackId, clipId);
  if (current.kind !== 'audio') throw new Error('Only audio clips accept audio placement edits.');
  const start = placementStart(project, patch.timelineStartSec ?? current.timelineStartSec);
  const available = project.durationSec - start;
  const durationSec = Math.max(
    MIN_ASSEMBLY_CLIP_SEC,
    Math.min(patch.durationSec ?? current.durationSec, available),
  );
  const clip: EditorAudioClip = {
    ...editorClipAtSourceIn(
      durationSec !== current.durationSec ? editorClipWithRetainedFades(current) : current,
      Math.max(0, patch.sourceInSec ?? current.sourceInSec),
    ),
    timelineStartSec: start,
    sourceInSec: Math.max(0, patch.sourceInSec ?? current.sourceInSec),
    durationSec,
    volume: Math.max(0, Math.min(4, patch.volume ?? current.volume)),
  };
  return {
    label: 'Edit audio placement',
    forward: [
      {
        commandType: 'upsert_clip',
        trackId,
        clip:
          patch.fadeInSec !== undefined || patch.fadeOutSec !== undefined
            ? editorClipWithLocalFades(clip, {
                ...(patch.fadeInSec !== undefined
                  ? { fadeInSec: Math.max(0, patch.fadeInSec) }
                  : {}),
                ...(patch.fadeOutSec !== undefined
                  ? { fadeOutSec: Math.max(0, patch.fadeOutSec) }
                  : {}),
              })
            : clip,
      },
    ],
    inverse: [{ commandType: 'upsert_clip', trackId, clip: current }],
  };
}
