// The Edit-mode timeline's edits as pure functions: project in, command drafts out.
//
// The main video track (the lowest enabled one) is the picture sequence; every other lane is
// a free layer over it. Two modes decide what an edit on the main track does to its neighbours:
//
// - magnetic: clips close up behind the edit and the other lanes follow the picture. A gap
//   someone authored in free mode keeps its length and its place in the sequence.
// - free: only the clips being edited change. They land at their authored time, or in the
//   nearest slot that holds them, and leave a gap where they were.
//
// Either way main-track clips never overlap except across a transition, joined pairs meet
// exactly, and a locked clip never moves: `primarySegments` and the reducer require it.

import {
  applyEditorCommandBatch,
  type EditorAudioClip,
  type EditorClip,
  type EditorOverlayClip,
  type EditorProjectV2,
  type EditorTrack,
  type EditorVideoClip,
  mergeSpeech,
  resolveNestedSequence,
  type VideoEditorPoolAsset,
} from '@continuum/contracts';
import {
  type EditorCommandDraft,
  joinOverlapSec,
  MIN_ASSEMBLY_CLIP_SEC,
  orderedVideoClips,
  positionedVideoClips,
} from '../editorProjectV2AssemblyModel';

/** Whether an edit on the main track closes up behind itself or leaves every other clip alone. */
export type TimelineMode = 'magnetic' | 'free';
export type TimelineEdit = { label: string; forward: EditorCommandDraft[] };
/**
 * An edit, or how to build one. Builders run when the edit is applied, against the project
 * the previous edit left — an edit computed from what the page showed a moment ago would
 * silently undo whatever landed in between. The workspace passes the timeline mode too.
 */
export type EditBuild =
  | TimelineEdit
  | null
  | ((current: EditorProjectV2, mode?: TimelineMode) => TimelineEdit | null);
export type ClipRef = { track: EditorTrack; clip: EditorClip };
type VideoTrack = Extract<EditorTrack, { kind: 'video' }>;
export type LaneKind = 'video' | 'overlay' | 'text' | 'caption' | 'audio' | 'nested_sequence';

const EPSILON = 0.001;
/** Below this two times are the same number; the reducer's own tolerance is EPSILON. */
const FLOAT_NOISE = 1e-9;
const DEFAULT_STILL_SEC = 3;
const LANE_ORDER: Record<LaneKind, number> = {
  nested_sequence: 0,
  overlay: 1,
  video: 2,
  text: 3,
  caption: 4,
  audio: 5,
};

export const isLaneKind = (kind: EditorTrack['kind']): kind is LaneKind => kind in LANE_ORDER;
export const clipEnd = (clip: EditorClip): number => clip.timelineStartSec + clip.durationSec;
/** Keep simultaneous clips reachable without changing their authored tracks or timing. */
export function clipRows(clips: readonly EditorClip[]): {
  rows: Map<string, number>;
  count: number;
} {
  const ends: number[] = [],
    rows = new Map<string, number>();
  for (const clip of clips.toSorted((a, b) => a.timelineStartSec - b.timelineStartSec)) {
    // ponytail: scan visible rows; use an end-time heap if dense tracks make this measurable.
    const reusable = ends.findIndex((end) => end <= clip.timelineStartSec);
    const row = reusable < 0 ? ends.length : reusable;
    ends[row] = clipEnd(clip);
    rows.set(clip.id, row);
  }
  return { rows, count: Math.max(1, ends.length) };
}

const rateOf = (clip: EditorClip): number =>
  'playbackRate' in clip && clip.playbackRate > 0 ? clip.playbackRate : 1;
const onFrame = (project: EditorProjectV2, sec: number): number => {
  const fps = project.frameRate.numerator / project.frameRate.denominator;
  return Math.round(sec * fps) / fps;
};
const halfFrame = (project: EditorProjectV2): number =>
  project.frameRate.denominator / project.frameRate.numerator / 2 + FLOAT_NOISE;
const newId = (): string => crypto.randomUUID();

/**
 * The track the compositor packs as the canonical sequence: the lowest enabled video track.
 * Muting a video track silences it and never changes which track this is.
 */
export function mainVideoTrack(project: EditorProjectV2): VideoTrack | undefined {
  const videos = project.tracks
    .filter((track): track is VideoTrack => track.kind === 'video')
    .sort((left, right) => left.order - right.order);
  return videos.find((track) => track.enabled) ?? videos[0];
}

export const mainEndSec = (project: EditorProjectV2): number =>
  orderedVideoClips(mainVideoTrack(project)).reduce((end, clip) => Math.max(end, clipEnd(clip)), 0);

/** Lanes top to bottom: groups, overlays, video (V2 above V1), text, captions, audio. */
export function laneTracks(project: EditorProjectV2): EditorTrack[] {
  return project.tracks
    .filter((track) => isLaneKind(track.kind))
    .sort((left, right) => {
      const byKind = LANE_ORDER[left.kind as LaneKind] - LANE_ORDER[right.kind as LaneKind];
      return (
        byKind || (left.kind === 'video' ? right.order - left.order : left.order - right.order)
      );
    });
}

export function findClip(project: EditorProjectV2, clipId: string): ClipRef | undefined {
  for (const track of project.tracks) {
    const clip = track.clips.find((candidate) => candidate.id === clipId);
    if (clip) return { track, clip };
  }
  return undefined;
}

/** Runs drafts through the real reducer — what the server will do with them. */
export function simulate(
  project: EditorProjectV2,
  drafts: readonly EditorCommandDraft[],
): EditorProjectV2 {
  if (drafts.length === 0) return project;
  const issuedAt = new Date().toISOString();
  const actor = { actorId: 'workspace-preview', actorType: 'user' as const };
  return applyEditorCommandBatch(project, {
    batchId: 'workspace-preview',
    projectId: project.projectId,
    sequenceId: project.sequenceId,
    idempotencyKey: 'workspace-preview',
    expectedRevision: project.revision,
    expectedFingerprint: project.fingerprint,
    atomic: true,
    issuedAt,
    actor,
    commands: drafts.map((draft, index) => ({
      ...draft,
      commandId: `preview-${index}`,
      idempotencyKey: `workspace-preview-${index}`,
      expectedRevision: project.revision,
      issuedAt,
      actor,
    })),
  } as Parameters<typeof applyEditorCommandBatch>[1]);
}

const spanOf = (clip: EditorClip): Span => ({
  startSec: clip.timelineStartSec,
  endSec: clipEnd(clip),
});

const removeTransitionDraft = (transitionId: string): EditorCommandDraft => ({
  commandType: 'remove_transition',
  transitionId,
});

/** Moves for the clips whose start changes. Refuses the whole edit when a locked one would. */
function startMoves(
  trackId: string,
  clips: readonly EditorVideoClip[],
  starts: readonly number[],
): EditorCommandDraft[] {
  return clips.flatMap((clip, index): EditorCommandDraft[] => {
    const timelineStartSec = starts[index];
    const shift = Math.abs(timelineStartSec - clip.timelineStartSec);
    if (shift <= (clip.locked ? EPSILON : FLOAT_NOISE)) return [];
    if (clip.locked) {
      throw new Error(`"${clip.name ?? clip.id}" is locked and this edit would move it.`);
    }
    return [
      {
        commandType: 'move_clip',
        clipId: clip.id,
        fromTrackId: trackId,
        toTrackId: trackId,
        timelineStartSec,
      },
    ];
  });
}

/** The empty time in front of each main-track clip, as authored. */
function authoredGaps(project: EditorProjectV2): Map<string, number> {
  const gaps = new Map<string, number>();
  let endSec = 0;
  let previousId: string | undefined;
  for (const clip of orderedVideoClips(mainVideoTrack(project))) {
    const gapSec =
      clip.timelineStartSec -
      (endSec - (joinOverlapSec(project.transitions, previousId, clip.id) ?? 0));
    gaps.set(clip.id, gapSec > EPSILON ? gapSec : 0);
    endSec = clipEnd(clip);
    previousId = clip.id;
  }
  return gaps;
}

export const mainHasGap = (project: EditorProjectV2): boolean =>
  [...authoredGaps(project).values()].some((gapSec) => gapSec > 0);

/**
 * Close the main track up in `order`, each clip carrying the start it has now. Authored gaps
 * keep their place in the sequence: a clip that leaves hands its leading gap to the next one,
 * and one that arrives (`placedId`) sits against the clip before it. Transitions whose clips
 * stop being neighbours are dropped first — the reducer refuses a transition between clips
 * that are not adjacent.
 */
function repackMain(
  project: EditorProjectV2,
  trackId: string,
  order: EditorVideoClip[],
  {
    transitions = project.transitions,
    placedId,
  }: { transitions?: EditorProjectV2['transitions']; placedId?: string } = {},
): EditorCommandDraft[] {
  const position = new Map(order.map((clip, index) => [clip.id, index] as const));
  const isStale = (transition: EditorProjectV2['transitions'][number]) => {
    if (transition.trackId !== trackId) return false;
    const from = position.get(transition.fromClipId);
    return from === undefined || position.get(transition.toClipId) !== from + 1;
  };
  const kept = transitions.filter((transition) => !isStale(transition));

  const authored = authoredGaps(project);
  const sameOrder =
    authored.size === order.length &&
    [...authored.keys()].every((id, index) => order[index].id === id);
  const gaps = new Map<string, number>();
  let carriedSec = 0;
  for (const [id, gapSec] of authored) {
    carriedSec += gapSec;
    if (!position.has(id) || (id === placedId && !sameOrder)) continue;
    gaps.set(id, carriedSec);
    carriedSec = 0;
  }
  let gapSoFar = 0;
  const starts = positionedVideoClips(order, kept).map((clip) => {
    gapSoFar += gaps.get(clip.id) ?? 0;
    return clip.timelineStartSec + gapSoFar;
  });
  return [
    ...transitions.filter(isStale).map((transition) => removeTransitionDraft(transition.id)),
    ...startMoves(trackId, order, starts),
  ];
}

/**
 * The shift nearest `desiredSec` that drops `members`, moved as one unit, clear of every
 * obstacle and no earlier than `floorSec`. Within half a frame of an edge it lands on the
 * edge, so clips that look joined are joined.
 */
function nearestFreeShift(
  project: EditorProjectV2,
  members: readonly Span[],
  obstacles: readonly Span[],
  desiredSec: number,
  floorSec: number,
): number {
  const unit = mergeSpeech([...members], 0);
  const taken = mergeSpeech([...obstacles], 0);
  const fits = (shift: number) =>
    shift >= floorSec - FLOAT_NOISE &&
    unit.every((member) =>
      taken.every(
        (span) =>
          member.startSec + shift >= span.endSec - EPSILON ||
          member.endSec + shift <= span.startSec + EPSILON,
      ),
    );
  const contact = [
    floorSec,
    ...unit.flatMap((member) =>
      taken.flatMap((span) => [span.endSec - member.startSec, span.startSec - member.endSec]),
    ),
  ]
    .toSorted((left, right) => Math.abs(left - desiredSec) - Math.abs(right - desiredSec))
    .find(fits);
  // Past the last obstacle there is always room, so `contact` exists.
  if (contact === undefined) return Math.max(floorSec, desiredSec);
  if (Math.abs(contact - desiredSec) <= halfFrame(project)) return contact;
  return fits(desiredSec) ? desiredSec : contact;
}

/** Where a clip dropped at `atSec` on the main track lands in free mode. */
function freeMainStart(
  project: EditorProjectV2,
  main: VideoTrack | undefined,
  atSec: number,
  durationSec: number,
  excludeId?: string,
): number {
  const obstacles = (main?.clips ?? []).filter((clip) => clip.id !== excludeId).map(spanOf);
  return nearestFreeShift(project, [{ startSec: 0, endSec: durationSec }], obstacles, atSec, 0);
}

/** Transitions that join a clip that is moving to one that is not: they part, so they go. */
const partedTransitions = (
  project: EditorProjectV2,
  movingIds: ReadonlySet<string>,
): EditorCommandDraft[] =>
  project.transitions
    .filter(
      (transition) => movingIds.has(transition.fromClipId) !== movingIds.has(transition.toClipId),
    )
    .map((transition) => removeTransitionDraft(transition.id));

/**
 * The last check before an edit is sent: the reducer accepts it whole. Other lanes keep their
 * authored length even past the picture; the export holds the background under them.
 */
export function finalizeEdit(project: EditorProjectV2, edit: TimelineEdit): TimelineEdit {
  simulate(project, edit.forward);
  return edit;
}

type Span = { startSec: number; endSec: number };

const measureBefore = (spans: readonly Span[], sec: number): number =>
  spans.reduce((sum, span) => sum + Math.max(0, Math.min(span.endSec, sec) - span.startSec), 0);

/**
 * The main track lost `removed` time and gained `inserted` time (both in the old
 * timeline's seconds), so every clip on every other lane after it follows — captions,
 * text, overlays and music stay on the picture they were cut to. Caption words are
 * clip-relative, so moving the clip is the whole job.
 */
function followMainTrack(
  project: EditorProjectV2,
  change: { removed?: readonly Span[]; inserted?: readonly { atSec: number; sec: number }[] },
  skip: ReadonlySet<string> = new Set(),
): EditorCommandDraft[] {
  const main = mainVideoTrack(project);
  const removed = change.removed ?? [];
  const inserted = change.inserted ?? [];
  return project.tracks.flatMap((track) =>
    track.id === main?.id || track.locked || !isLaneKind(track.kind)
      ? []
      : track.clips.flatMap((clip): EditorCommandDraft[] => {
          if (skip.has(clip.id) || clip.locked) return [];
          const at = clip.timelineStartSec;
          const shifted =
            at -
            measureBefore(removed, at) +
            inserted.reduce((sum, gap) => sum + (gap.atSec <= at + EPSILON ? gap.sec : 0), 0);
          const next = Math.max(0, shifted);
          return Math.abs(next - at) > EPSILON
            ? [
                {
                  commandType: 'move_clip',
                  clipId: clip.id,
                  fromTrackId: track.id,
                  toTrackId: track.id,
                  timelineStartSec: next,
                },
              ]
            : [];
        }),
  );
}

// ── Tracks ────────────────────────────────────────────────────────────────────────────

const TRACK_NAMES: Record<LaneKind, string> = {
  nested_sequence: 'Group',
  video: 'V',
  overlay: 'Overlay',
  text: 'Text',
  caption: 'Captions',
  audio: 'Audio',
};

export function addTrackDraft(
  project: EditorProjectV2,
  kind: LaneKind,
  trackId: string = `${kind}-${newId().slice(0, 8)}`,
): EditorCommandDraft {
  const count = project.tracks.filter((track) => track.kind === kind).length + 1;
  return {
    commandType: 'add_track',
    track: {
      id: trackId,
      name: kind === 'video' ? `V${count}` : `${TRACK_NAMES[kind]} ${count}`,
      order: Math.max(-1, ...project.tracks.map((track) => track.order)) + 1,
      enabled: true,
      locked: false,
      muted: false,
      solo: false,
      kind,
      clips: [],
    } as EditorTrack,
  };
}

export const addTrackEdit = (project: EditorProjectV2, kind: LaneKind): TimelineEdit => ({
  label: `Add ${TRACK_NAMES[kind]} track`,
  forward: [addTrackDraft(project, kind)],
});

// ── Placing media ─────────────────────────────────────────────────────────────────────

const IDENTITY_TRANSFORM = {
  position: { x: 0.5, y: 0.5, unit: 'normalized' as const },
  scaleX: 1,
  scaleY: 1,
  rotationDeg: 0,
  rotateXDeg: 0,
  rotateYDeg: 0,
  perspective: 0,
  anchorX: 0.5,
  anchorY: 0.5,
  opacity: 1,
};
const NO_CROP = { left: 0, top: 0, right: 0, bottom: 0 };

const libraryRef = (asset: VideoEditorPoolAsset) => ({
  sourceType: 'library_asset' as const,
  assetId: asset.assetId,
  ...(asset.versionId ? { renditionId: asset.versionId } : {}),
});

/** The lane kind an asset lands on: stills can only be layers, never the main sequence. */
export const laneKindForAsset = (asset: VideoEditorPoolAsset): LaneKind =>
  asset.kind === 'audio' ? 'audio' : asset.kind === 'image' ? 'overlay' : 'video';

function clipForAsset(
  asset: VideoEditorPoolAsset,
  startSec: number,
  durationSec: number,
): EditorClip {
  const base = {
    id: newId(),
    name: asset.title,
    timelineStartSec: startSec,
    durationSec,
    enabled: true,
    locked: false,
    tags: [],
  };
  if (asset.kind === 'audio') {
    return {
      ...base,
      kind: 'audio',
      source: libraryRef(asset),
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
    } satisfies EditorAudioClip;
  }
  if (asset.kind === 'image') {
    return {
      ...base,
      kind: 'overlay',
      source: libraryRef(asset),
      mediaKind: 'image',
      sourceInSec: 0,
      transform: IDENTITY_TRANSFORM,
      crop: NO_CROP,
      blendMode: 'normal',
      effects: [],
      keyframes: [],
    } satisfies EditorOverlayClip;
  }
  return {
    ...base,
    kind: 'video',
    source: libraryRef(asset),
    sourceInSec: 0,
    playbackRate: 1,
    reverse: false,
    transform: IDENTITY_TRANSFORM,
    crop: NO_CROP,
    blendMode: 'normal',
    audioEnabled: true,
    effects: [],
    keyframes: [],
  } satisfies EditorVideoClip;
}

/** Where a clip dropped at `atSec` goes in the magnetic main sequence. */
function mainInsertIndex(clips: readonly EditorVideoClip[], atSec: number): number {
  const index = clips.findIndex((clip) => atSec < clip.timelineStartSec + clip.durationSec / 2);
  return index < 0 ? clips.length : index;
}

/**
 * Place an asset at a time. `trackId` is the lane it was dropped on; a lane of the wrong
 * kind (a still dropped on V1) falls back to the first lane that can hold it. In free mode it
 * starts where it was dropped, or in the nearest slot on the main track that holds it.
 */
export function placeAssetEdit(
  project: EditorProjectV2,
  asset: VideoEditorPoolAsset,
  input: { atSec: number; trackId?: string; durationSec?: number },
  mode: TimelineMode = 'magnetic',
): TimelineEdit {
  const kind = laneKindForAsset(asset);
  const durationSec = Math.max(
    MIN_ASSEMBLY_CLIP_SEC,
    input.durationSec ?? asset.durationSec ?? DEFAULT_STILL_SEC,
  );
  const atSec = Math.max(0, mode === 'free' ? onFrame(project, input.atSec) : input.atSec);
  const dropped = project.tracks.find((track) => track.id === input.trackId);
  const main = mainVideoTrack(project);
  const target =
    dropped?.kind === kind
      ? dropped
      : kind === 'video'
        ? main
        : laneTracks(project).find((track) => track.kind === kind);
  const forward: EditorCommandDraft[] = [];
  let trackId = target?.id;
  if (!trackId) {
    const add = addTrackDraft(project, kind);
    forward.push(add);
    trackId = (add as Extract<EditorCommandDraft, { commandType: 'add_track' }>).track.id;
  }
  const onMain = kind === 'video' && (!target || target.id === main?.id);
  const startSec =
    onMain && mode === 'free' ? freeMainStart(project, main, atSec, durationSec) : atSec;
  const clip = clipForAsset(asset, startSec, durationSec);
  const label = `Add ${asset.title}`;
  if (onMain && mode === 'magnetic') {
    const current = orderedVideoClips(main);
    const order = [...current];
    order.splice(mainInsertIndex(current, atSec), 0, clip as EditorVideoClip);
    forward.push({ commandType: 'upsert_clip', trackId, clip });
    return {
      label,
      forward: [...forward, ...repackMain(project, trackId, order, { placedId: clip.id })],
    };
  }
  forward.push({ commandType: 'upsert_clip', trackId, clip });
  return { label, forward };
}

// One revision-checked batch so two tabs opening a blank project cannot append the cut twice.
export function canvasStartingCut(
  project: EditorProjectV2,
  pool: readonly VideoEditorPoolAsset[],
): TimelineEdit | null {
  if (project.production.shots.length || project.tracks.some((track) => track.clips.length)) {
    return null;
  }
  const videos = pool.filter((asset) => asset.origin === 'graph' && asset.kind === 'video');
  if (!videos.length) return null;
  const main = mainVideoTrack(project);
  const trackId = main?.id ?? newId();
  const forward: EditorCommandDraft[] = main ? [] : [addTrackDraft(project, 'video', trackId)];
  let start = 0;
  for (const asset of videos) {
    const duration = Math.max(MIN_ASSEMBLY_CLIP_SEC, asset.durationSec ?? DEFAULT_STILL_SEC);
    const clip = clipForAsset(asset, start, duration);
    forward.push({ commandType: 'upsert_clip', trackId, clip });
    start += duration;
  }
  return { label: 'Canvas', forward };
}

// ── Moving ────────────────────────────────────────────────────────────────────────────

/**
 * Move one clip to `startSec` on `toTrackId` — the lane-crossing drag. Magnetic: onto or
 * within the main track the drop time picks a slot and the sequence closes up. Free: the clip
 * starts at the drop time, or in the nearest slot that holds it, and nothing else moves.
 */
export function moveClipEdit(
  project: EditorProjectV2,
  clipId: string,
  toTrackId: string,
  startSec: number,
  mode: TimelineMode = 'magnetic',
): TimelineEdit | null {
  const found = findClip(project, clipId);
  const target = project.tracks.find((track) => track.id === toTrackId);
  if (
    !found ||
    !target ||
    target.kind !== found.clip.kind ||
    target.locked ||
    found.track.locked ||
    found.clip.locked
  ) {
    return null;
  }
  const label = 'Move clip';
  const main = mainVideoTrack(project);
  const at = Math.max(0, onFrame(project, startSec));
  const fromMain = found.track.id === main?.id;
  const toMain = target.id === main?.id;
  const changesLane = found.track.id !== toTrackId;
  const moveTo = (timelineStartSec: number): EditorCommandDraft => ({
    commandType: 'move_clip',
    clipId,
    fromTrackId: found.track.id,
    toTrackId,
    timelineStartSec,
  });
  if (mode === 'free' || (!fromMain && !toMain)) {
    const landing =
      mode === 'free' && toMain
        ? freeMainStart(project, main, at, found.clip.durationSec, clipId)
        : at;
    if (!changesLane && Math.abs(landing - found.clip.timelineStartSec) <= FLOAT_NOISE) return null;
    // Changing lanes drops the clip's transitions in the reducer already.
    const parted = changesLane ? [] : partedTransitions(project, new Set([clipId]));
    return { label, forward: [...parted, moveTo(landing)] };
  }
  // A clip that changes lanes loses its transitions; the rest of the main track keeps its own.
  const transitions = project.transitions.filter(
    (transition) =>
      !changesLane || (transition.fromClipId !== clipId && transition.toClipId !== clipId),
  );
  const mainTrack = main as VideoTrack;
  const order = orderedVideoClips(mainTrack).filter((clip) => clip.id !== clipId);
  if (toMain) {
    const moving = found.clip as EditorVideoClip;
    order.splice(
      mainInsertIndex(order, at),
      0,
      changesLane ? { ...moving, timelineStartSec: at } : moving,
    );
  }
  const forward = [
    ...(changesLane ? [moveTo(at)] : []),
    ...repackMain(project, mainTrack.id, order, { transitions, placedId: clipId }),
  ];
  return forward.length > 0 ? { label, forward } : null;
}

/**
 * Shift several clips by the same time on their own lanes (a multi-select drag). Magnetic
 * leaves the main track's clips out; free moves them too, the whole group landing together
 * in the nearest place where its main-track clips fit.
 */
export function nudgeClipsEdit(
  project: EditorProjectV2,
  clipIds: readonly string[],
  deltaSec: number,
  mode: TimelineMode = 'magnetic',
): TimelineEdit | null {
  const main = mainVideoTrack(project);
  const refs = clipIds
    .map((id) => findClip(project, id))
    .filter((ref): ref is ClipRef =>
      Boolean(
        ref &&
          !ref.track.locked &&
          !ref.clip.locked &&
          (mode === 'free' || ref.track.id !== main?.id),
      ),
    );
  if (refs.length === 0 || Math.abs(deltaSec) < EPSILON) return null;
  const moving = new Set(refs.map((ref) => ref.clip.id));
  const floorSec = -Math.min(...refs.map((ref) => ref.clip.timelineStartSec));
  const onMain = refs.filter((ref) => ref.track.id === main?.id);
  const desiredSec = Math.max(onFrame(project, deltaSec), floorSec);
  const shift =
    onMain.length > 0
      ? nearestFreeShift(
          project,
          onMain.map((ref) => spanOf(ref.clip)),
          (main?.clips ?? []).filter((clip) => !moving.has(clip.id)).map(spanOf),
          desiredSec,
          floorSec,
        )
      : desiredSec;
  if (Math.abs(shift) <= FLOAT_NOISE) return null;
  return {
    label: `Move ${refs.length} clips`,
    forward: [
      ...partedTransitions(project, moving),
      ...refs.map((ref) => ({
        commandType: 'move_clip' as const,
        clipId: ref.clip.id,
        fromTrackId: ref.track.id,
        toTrackId: ref.track.id,
        timelineStartSec: Math.max(0, ref.clip.timelineStartSec + shift),
      })),
    ],
  };
}

/** Where a move edit puts a clip, for drawing the drag where it will land. */
export function landingSec(edit: TimelineEdit | null, clipId: string): number | undefined {
  const move = edit?.forward.findLast(
    (draft) => draft.commandType === 'move_clip' && draft.clipId === clipId,
  );
  return move?.commandType === 'move_clip' ? move.timelineStartSec : undefined;
}

// ── Trimming, splitting, deleting ─────────────────────────────────────────────────────

/**
 * How far each edge of a main-track clip may go in free mode: up to its neighbours, and never
 * so far in that it passes the clip it is crossfaded with on the other side.
 */
function freeTrimLimits(project: EditorProjectV2, main: VideoTrack, clipId: string) {
  const order = orderedVideoClips(main);
  const index = order.findIndex((clip) => clip.id === clipId);
  const previous = order[index - 1];
  const next = order[index + 1];
  const overlapsPrevious = (joinOverlapSec(project.transitions, previous?.id, clipId) ?? 0) > 0;
  const overlapsNext =
    next !== undefined && (joinOverlapSec(project.transitions, clipId, next.id) ?? 0) > 0;
  return {
    start: {
      min: previous ? clipEnd(previous) : 0,
      max: overlapsNext ? next.timelineStartSec : Number.POSITIVE_INFINITY,
    },
    end: {
      min: overlapsPrevious ? clipEnd(previous) : 0,
      max: next ? next.timelineStartSec : Number.POSITIVE_INFINITY,
    },
  };
}

/**
 * Drag a clip edge to `toSec`. A media clip cannot start before its source or (when the
 * source length is known) run past it; with no known length the end only shrinks. In free
 * mode the opposite edge stays put and the drag stops at the neighbouring clip.
 */
export function trimEdit(
  project: EditorProjectV2,
  clipId: string,
  edge: 'start' | 'end',
  toSec: number,
  sourceDurationSec?: number,
  mode: TimelineMode = 'magnetic',
): TimelineEdit | null {
  const found = findClip(project, clipId);
  if (!found || found.track.locked || found.clip.locked) return null;
  const { clip, track } = found;
  const main = mainVideoTrack(project);
  const limits =
    mode === 'free' && main && track.id === main.id ? freeTrimLimits(project, main, clipId) : null;
  const rate = rateOf(clip);
  const sourceIn = 'sourceInSec' in clip ? (clip.sourceInSec ?? 0) : 0;
  const hasMedia =
    clip.kind === 'nested_sequence' ||
    ('source' in clip && !(clip.kind === 'overlay' && clip.mediaKind === 'image'));
  const sourceDuration =
    clip.kind === 'nested_sequence'
      ? resolveNestedSequence(project, clip)?.durationSec
      : sourceDurationSec;
  const start = clip.timelineStartSec;
  const end = clipEnd(clip);
  const fps = project.frameRate.numerator / project.frameRate.denominator;
  const minimumSec = Math.ceil(MIN_ASSEMBLY_CLIP_SEC * fps) / fps;
  toSec = onFrame(project, toSec);
  let draft: EditorCommandDraft;
  if (edge === 'start') {
    const earliest = hasMedia ? start - sourceIn / rate : 0;
    let nextStart = Math.max(
      Math.max(0, Math.ceil(earliest * fps - 1e-9) / fps),
      Math.min(toSec, Math.floor((end - minimumSec) * fps + 1e-9) / fps),
    );
    if (limits) {
      // Already against (or crossfaded into) the clip before it: there is nowhere to extend to.
      if (nextStart < start && limits.start.min > start - EPSILON) return null;
      nextStart = Math.min(Math.max(nextStart, limits.start.min), limits.start.max);
      const touches = nextStart - limits.start.min <= halfFrame(project);
      if (touches && limits.start.min >= earliest) nextStart = limits.start.min;
      if (end - nextStart < MIN_ASSEMBLY_CLIP_SEC) return null;
    }
    if (Math.abs(nextStart - start) < EPSILON) return null;
    draft = {
      commandType: 'trim_clip',
      trackId: track.id,
      clipId,
      durationSec: end - nextStart,
      timelineStartSec: nextStart,
      ...('sourceInSec' in clip
        ? { sourceInSec: Math.max(0, sourceIn + (nextStart - start) * rate) }
        : {}),
    };
  } else {
    const latest = !hasMedia
      ? Number.POSITIVE_INFINITY
      : sourceDuration
        ? start + (sourceDuration - sourceIn) / rate
        : end;
    let nextEnd = Math.min(
      Math.floor(latest * fps + 1e-9) / fps,
      Math.max(toSec, Math.ceil((start + minimumSec) * fps - 1e-9) / fps),
    );
    if (limits) {
      if (nextEnd > end && limits.end.max < end + EPSILON) return null;
      nextEnd = Math.max(Math.min(nextEnd, limits.end.max), limits.end.min);
      const touches = limits.end.max - nextEnd <= halfFrame(project);
      if (touches && limits.end.max <= latest + FLOAT_NOISE) nextEnd = limits.end.max;
      if (nextEnd - start < MIN_ASSEMBLY_CLIP_SEC) return null;
    }
    if (Math.abs(nextEnd - end) < EPSILON) return null;
    draft = {
      commandType: 'trim_clip',
      trackId: track.id,
      clipId,
      durationSec: nextEnd - start,
      timelineStartSec: start,
      ...('sourceInSec' in clip ? { sourceInSec: sourceIn } : {}),
    };
  }
  if (limits) {
    // The edge that moved leaves the clip it was joined to.
    const parted = project.transitions.filter((transition) =>
      edge === 'start' ? transition.toClipId === clipId : transition.fromClipId === clipId,
    );
    return {
      label: 'Trim clip',
      forward: [...parted.map((transition) => removeTransitionDraft(transition.id)), draft],
    };
  }
  const forward: EditorCommandDraft[] = [draft];
  if (main && track.id === main.id) {
    const trim = draft as Extract<EditorCommandDraft, { commandType: 'trim_clip' }>;
    const order = orderedVideoClips(main).map((candidate) =>
      candidate.id === clipId
        ? {
            ...candidate,
            durationSec: trim.durationSec,
            timelineStartSec: trim.timelineStartSec ?? start,
          }
        : candidate,
    );
    forward.push(...repackMain(project, main.id, order));
    // The main clip keeps its start; what changed is how much picture it holds.
    const lost = clip.durationSec - trim.durationSec;
    const edgeSec = edge === 'start' ? start : end;
    forward.push(
      ...followMainTrack(
        project,
        lost > 0
          ? {
              removed: [
                {
                  startSec: edge === 'start' ? start : end - lost,
                  endSec: edge === 'start' ? start + lost : end,
                },
              ],
            }
          : { inserted: [{ atSec: edgeSec, sec: -lost }] },
      ),
    );
  }
  return { label: 'Trim clip', forward };
}

const clipsUnder = (project: EditorProjectV2, atSec: number, clipIds: readonly string[]) => {
  const all = laneTracks(project).flatMap((track) =>
    track.locked ? [] : track.clips.map((clip) => ({ track, clip })),
  );
  const inside = all.filter(
    ({ clip }) =>
      !clip.locked &&
      atSec > clip.timelineStartSec + MIN_ASSEMBLY_CLIP_SEC &&
      atSec < clipEnd(clip) - MIN_ASSEMBLY_CLIP_SEC,
  );
  const selected = inside.filter(({ clip }) => clipIds.includes(clip.id));
  return clipIds.length > 0 ? selected : inside;
};

/** Split at the playhead: the selected clips under it, or every clip under it. */
export function splitEdit(
  project: EditorProjectV2,
  clipIds: readonly string[],
  atSec: number,
): TimelineEdit | null {
  atSec = onFrame(project, atSec);
  const targets = clipsUnder(project, atSec, clipIds);
  if (targets.length === 0) return null;
  return {
    label: targets.length === 1 ? 'Split clip' : `Split ${targets.length} clips`,
    forward: targets.map(({ track, clip }) => ({
      commandType: 'split_clip' as const,
      trackId: track.id,
      clipId: clip.id,
      splitAtSec: atSec - clip.timelineStartSec,
      rightClipId: newId(),
    })),
  };
}

/** Q / W: cut the part of each clip before (start) or after (end) the playhead. */
export function trimToPlayheadEdit(
  project: EditorProjectV2,
  clipIds: readonly string[],
  edge: 'start' | 'end',
  atSec: number,
  mode: TimelineMode = 'magnetic',
): TimelineEdit | null {
  const targets = clipsUnder(project, atSec, clipIds);
  if (targets.length === 0) return null;
  // Main-track trims re-pack, which moves later targets — apply them one at a time.
  let current = project;
  const forward: EditorCommandDraft[] = [];
  for (const { clip } of targets) {
    const step = trimEdit(current, clip.id, edge, atSec, undefined, mode);
    if (!step) continue;
    forward.push(...step.forward);
    current = simulate(current, step.forward);
  }
  return forward.length > 0
    ? { label: edge === 'start' ? 'Trim start to playhead' : 'Trim end to playhead', forward }
    : null;
}

/**
 * Delete clips. Magnetic: the main track always closes the gap; with `ripple` every other
 * lane does too — each later clip slides left by what was removed before it on its lane.
 * Free: a plain delete lifts the clips out and nothing else moves; `ripple` still closes up.
 */
export function deleteClipsEdit(
  project: EditorProjectV2,
  clipIds: readonly string[],
  ripple: boolean,
  mode: TimelineMode = 'magnetic',
): TimelineEdit | null {
  const refs = clipIds
    .map((id) => findClip(project, id))
    .filter((ref): ref is ClipRef => Boolean(ref && !ref.track.locked && !ref.clip.locked));
  if (refs.length === 0) return null;
  const removing = new Set(refs.map((ref) => ref.clip.id));
  const forward: EditorCommandDraft[] = refs.map((ref) => ({
    commandType: 'remove_clip' as const,
    trackId: ref.track.id,
    clipId: ref.clip.id,
  }));
  const label = `${ripple ? 'Ripple delete' : 'Delete'} ${refs.length === 1 ? 'clip' : `${refs.length} clips`}`;
  if (mode === 'free' && !ripple) return { label, forward };
  const main = mainVideoTrack(project);
  const removedMain = main
    ? orderedVideoClips(main)
        .filter((clip) => removing.has(clip.id))
        .map((clip) => ({ startSec: clip.timelineStartSec, endSec: clipEnd(clip) }))
    : [];
  if (main && removedMain.length > 0) {
    const transitions = project.transitions.filter(
      (transition) => !removing.has(transition.fromClipId) && !removing.has(transition.toClipId),
    );
    const order = orderedVideoClips(main).filter((clip) => !removing.has(clip.id));
    forward.push(
      ...repackMain(project, main.id, order, { transitions }).map((command) =>
        command.commandType === 'move_clip' ? { ...command, preserveParentMotion: true } : command,
      ),
    );
  }
  for (const track of project.tracks) {
    if (track.id === main?.id || track.locked || !isLaneKind(track.kind)) continue;
    // Matching cuts on picture and another lane remove the same time only once.
    const removed = mergeSpeech(
      [
        ...removedMain,
        ...(ripple
          ? track.clips
              .filter((clip) => removing.has(clip.id))
              .map((clip) => ({ startSec: clip.timelineStartSec, endSec: clipEnd(clip) }))
          : []),
      ],
      0,
    );
    for (const clip of track.clips) {
      if (removing.has(clip.id) || clip.locked) continue;
      const shift = measureBefore(removed, clip.timelineStartSec);
      if (shift > EPSILON) {
        forward.push({
          commandType: 'move_clip',
          clipId: clip.id,
          fromTrackId: track.id,
          toTrackId: track.id,
          timelineStartSec: Math.max(0, clip.timelineStartSec - shift),
          preserveParentMotion: true,
        });
      }
    }
  }
  return { label, forward };
}

// ── Copy, paste, duplicate ────────────────────────────────────────────────────────────

/**
 * Paste copied clips with their relative timing kept, the earliest landing at `atSec`. In
 * free mode the group stays one unit: its main-track clips take the nearest place they fit
 * and the rest keep their distance from them.
 */
export function pasteClipsEdit(
  project: EditorProjectV2,
  copied: readonly ClipRef[],
  atSec: number,
  label = 'Paste',
  mode: TimelineMode = 'magnetic',
): TimelineEdit | null {
  if (copied.length === 0) return null;
  const earliest = Math.min(...copied.map((ref) => ref.clip.timelineStartSec));
  let current = project;
  const forward: EditorCommandDraft[] = [];
  const add = (drafts: EditorCommandDraft[]) => {
    forward.push(...drafts);
    current = simulate(current, drafts);
  };
  const placed: { trackId: string; clip: EditorClip }[] = [];
  for (const ref of [...copied].sort(
    (left, right) => left.clip.timelineStartSec - right.clip.timelineStartSec,
  )) {
    const lane =
      current.tracks.find((track) => track.id === ref.track.id && !track.locked) ??
      laneTracks(current).find((track) => track.kind === ref.clip.kind && !track.locked);
    const trackId = lane?.id ?? `${ref.clip.kind}-${newId().slice(0, 8)}`;
    const addTrack = lane ? [] : [addTrackDraft(current, ref.clip.kind as LaneKind, trackId)];
    // A copy is new work: it never arrives locked.
    const clip = { ...ref.clip, id: newId(), locked: false } as EditorClip;
    if (mode === 'free') {
      if (addTrack.length > 0) add(addTrack);
      placed.push({ trackId, clip });
      continue;
    }
    clip.timelineStartSec = Math.max(0, atSec + ref.clip.timelineStartSec - earliest);
    const main = mainVideoTrack(current);
    const step: EditorCommandDraft[] = [...addTrack, { commandType: 'upsert_clip', trackId, clip }];
    if (main && trackId === main.id) {
      const order = orderedVideoClips(main);
      order.splice(mainInsertIndex(order, clip.timelineStartSec), 0, clip as EditorVideoClip);
      step.push(...repackMain(current, trackId, order, { placedId: clip.id }));
    }
    add(step);
  }
  if (mode === 'magnetic') return { label, forward };

  const main = mainVideoTrack(current);
  const onMain = placed.filter((entry) => entry.trackId === main?.id);
  // Copies do not bring their transition along, so a crossfaded pair pastes end to end.
  let mainEnd = 0;
  for (const { clip } of onMain) {
    clip.timelineStartSec = Math.max(clip.timelineStartSec, mainEnd);
    mainEnd = clipEnd(clip);
  }
  const desiredSec = Math.max(0, onFrame(project, atSec)) - earliest;
  const shift =
    onMain.length > 0
      ? nearestFreeShift(
          project,
          onMain.map(({ clip }) => spanOf(clip)),
          (main?.clips ?? []).map(spanOf),
          desiredSec,
          -earliest,
        )
      : desiredSec;
  forward.push(
    ...placed.map(({ trackId, clip }) => ({
      commandType: 'upsert_clip' as const,
      trackId,
      clip: { ...clip, timelineStartSec: Math.max(0, clip.timelineStartSec + shift) },
    })),
  );
  return { label, forward };
}

/** ⌘D: each clip's copy lands right after it on its own lane. */
export function duplicateClipsEdit(
  project: EditorProjectV2,
  clipIds: readonly string[],
  mode: TimelineMode = 'magnetic',
): TimelineEdit | null {
  const refs = clipIds
    .map((id) => findClip(project, id))
    .filter((ref): ref is ClipRef => Boolean(ref));
  if (refs.length === 0) return null;
  const end = Math.max(...refs.map((ref) => clipEnd(ref.clip)));
  return pasteClipsEdit(project, refs, end, 'Duplicate', mode);
}

// ── Snapping and markers ──────────────────────────────────────────────────────────────

/** Snap targets: the playhead, every clip edge not being dragged, and the beat grid. */
export function snapTimes(
  project: EditorProjectV2,
  playheadSec: number,
  excludeClipIds: readonly string[] = [],
): number[] {
  const times = new Set<number>([0, playheadSec]);
  for (const track of project.tracks) {
    for (const clip of track.clips) {
      if (excludeClipIds.includes(clip.id)) continue;
      times.add(clip.timelineStartSec);
      times.add(clipEnd(clip));
    }
  }
  for (const marker of project.markers) times.add(marker.timeSec);
  return [...times];
}

export const beatTimes = (project: EditorProjectV2): number[] =>
  project.markers.filter((marker) => marker.kind === 'beat').map((marker) => marker.timeSec);

export const addMarkerEdit = (project: EditorProjectV2, atSec: number): TimelineEdit => ({
  label: 'Add marker',
  forward: [
    {
      commandType: 'upsert_marker',
      marker: { id: newId(), kind: 'timeline', timeSec: onFrame(project, atSec), label: 'Marker' },
    },
  ],
});

export const setTrackStateEdit = (
  track: EditorTrack,
  state: { muted?: boolean; locked?: boolean; enabled?: boolean },
): TimelineEdit => ({
  label: `Update ${track.name}`,
  forward: [{ commandType: 'set_track_state', trackId: track.id, ...state }],
});

/**
 * Track header toggles. Muting a video track silences its clips' own sound — it never
 * takes the picture away or hands the main-track role to another track (the compositor,
 * the render gate and the reducer all read `muted` on a video track as "not in picture").
 * Hiding picture is `enabled`.
 */
export function trackStateEdit(
  project: EditorProjectV2,
  trackId: string,
  state: { muted?: boolean; locked?: boolean; enabled?: boolean },
): TimelineEdit | null {
  const track = project.tracks.find((candidate) => candidate.id === trackId);
  if (!track) return null;
  const { muted, ...rest } = state;
  const forward: EditorCommandDraft[] = [];
  if (muted !== undefined && track.kind === 'video') {
    forward.push(
      ...track.clips
        .filter((clip) => clip.audioEnabled === muted)
        .map((clip) => ({
          commandType: 'upsert_clip' as const,
          trackId,
          clip: { ...clip, audioEnabled: !muted },
        })),
    );
    if (track.muted) forward.push({ commandType: 'set_track_state', trackId, muted: false });
  } else if (muted !== undefined) {
    forward.push({ commandType: 'set_track_state', trackId, muted });
  }
  if (Object.keys(rest).length > 0) {
    forward.push({ commandType: 'set_track_state', trackId, ...rest });
  }
  return forward.length > 0 ? { label: `Update ${track.name}`, forward } : null;
}

export function removeTrackEdit(track: EditorTrack): TimelineEdit {
  // The reducer checks the track's lock but would delete a locked clip with its track.
  const locked = track.clips.find((clip) => clip.locked);
  if (locked) throw new Error(`"${locked.name ?? locked.id}" on ${track.name} is locked.`);
  return {
    label: `Delete ${track.name}`,
    forward: [{ commandType: 'remove_track', trackId: track.id, deleteClips: true }],
  };
}

/**
 * Replace a clip with an edited copy (inspector changes). When a main-track clip's length
 * changed — a new constant speed — magnetic closes the sequence up behind it. Free leaves the
 * others where they are, so a clip that would run into the next one is refused.
 */
export function replaceClipEdit(
  project: EditorProjectV2,
  clip: EditorClip,
  label = 'Edit clip',
  mode: TimelineMode = 'magnetic',
): TimelineEdit | null {
  const found = findClip(project, clip.id);
  if (!found || found.track.locked || found.clip.locked) return null;
  const forward: EditorCommandDraft[] = [
    { commandType: 'upsert_clip', trackId: found.track.id, clip },
  ];
  const main = mainVideoTrack(project);
  if (
    !main ||
    found.track.id !== main.id ||
    Math.abs(clip.durationSec - found.clip.durationSec) <= EPSILON
  ) {
    return { label, forward };
  }
  if (mode === 'free') {
    const { max } = freeTrimLimits(project, main, clip.id).end;
    if (clipEnd(clip) > max + EPSILON) {
      throw new Error('The clip would run into the next one. Move that clip first.');
    }
    const parted = project.transitions.filter((transition) => transition.fromClipId === clip.id);
    forward.unshift(...parted.map((transition) => removeTransitionDraft(transition.id)));
    return { label, forward };
  }
  const order = orderedVideoClips(main).map((candidate) =>
    candidate.id === clip.id ? (clip as EditorVideoClip) : candidate,
  );
  forward.push(...repackMain(project, main.id, order));
  return { label, forward };
}

/**
 * Settle the main track after its transitions change to `transitions`. `change` holds the
 * transition commands themselves. Magnetic closes the sequence up; free moves only what the
 * joins require: a joined clip meets the one before it, and any other stays unless pushed.
 */
export function retimeTransitionsEdit(
  project: EditorProjectV2,
  label: string,
  change: EditorCommandDraft[],
  transitions: EditorProjectV2['transitions'],
  mode: TimelineMode = 'magnetic',
): TimelineEdit | null {
  const main = mainVideoTrack(project);
  if (!main) return null;
  const order = orderedVideoClips(main);
  const gaps = authoredGaps(project);
  if (transitions.some((transition) => (gaps.get(transition.toClipId) ?? 0) > 0)) {
    throw new Error('Close the gap between these clips to add a transition.');
  }
  if (mode === 'magnetic') {
    return { label, forward: [...change, ...repackMain(project, main.id, order, { transitions })] };
  }
  let endSec = 0;
  let previousId: string | undefined;
  const starts = order.map((clip) => {
    const overlapSec = joinOverlapSec(transitions, previousId, clip.id);
    const startSec =
      overlapSec === null ? Math.max(clip.timelineStartSec, endSec) : endSec - overlapSec;
    endSec = startSec + clip.durationSec;
    previousId = clip.id;
    return startSec;
  });
  return { label, forward: [...change, ...startMoves(main.id, order, starts)] };
}
