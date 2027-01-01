import {
  type EditorAudioFadeClock,
  type EditorClipTiming,
  type EditorTimeRemapPoint,
  editorSpanShowsAt,
  type NumericKeyframe,
  nestedChildTimeSec,
} from '@continuum/contracts';
import type { CaptionStyle } from '@/lib/clips/clipCaptionStyle';
import {
  type ClipEffectSpec,
  drawTextOverlays,
  resolveTextOverlays,
  speedFor,
} from '../render/effectSpec';
import {
  type ClipTransition,
  computeOutputPlacements,
  type FadeOverlay,
  headFadeFor,
  overlapInSecFor,
  tailFadeFor,
} from '../render/transitions';
import { calibratedAacConfig, trimAacPadding } from './aacTiming';
import { absentSourceError, isAbsentSource } from './absentSources';
import { appendRange, appendStill, loadMediabunny, throwIfAborted } from './appendRange';
import type { AudioPlanItem, AudioSourceLease } from './audioMix';
import {
  type CaptionCue,
  type CaptionWord,
  findActiveCues,
  groupWordsIntoCues,
} from './captionCues';
import { appendOverlapTransition, type CrossDissolveClip } from './crossDissolve';
import { drawActiveCaption } from './drawCaptions';
import { drawEffectFrame } from './frameDraw';
import { tickGraceSec } from './frameGrid';
import { createOverlayReader } from './overlayFrames';
import { assertGpuLayersCanRender, layersNeedingWebGpu } from './renderLanes';
import { atDecodableTime, isRetimed, retimedClock } from './sourceClock';
import type { SpliceProgress, SpliceResult } from './spliceClips';
import { resolveTimelineAudioEnvelope } from './timelineAudioEnvelope';
import { feedTimelineAudio } from './timelineAudioWindows';
import { absolutePlacements, scheduleTimeline, snapshotRun } from './timelineSchedule';
import { type TimelineVideoTrack, timelineVideoTrack } from './timelineVideoTrack';

// Timeline renderer for the Video Editor (timelineEditor) node. Sibling to
// spliceClips concatenates video clips; this higher-level renderer composes an
// ordered mix of trimmed video clips and image stills onto one canvas via the
// same mediabunny/WebCodecs pipeline. Reorder, trim, and split are pure data
// (ordered items + ranges) so they need no encoder support here. Video items
// keep their own audio; stills (and muted clips) are padded with silence.

const TARGET_SAMPLE_RATE = 48_000;
const TARGET_CHANNEL_COUNT = 2;
const DEFAULT_VIDEO_BITRATE = 6_000_000;
const DEFAULT_AUDIO_BITRATE = 192_000;
const DEFAULT_STILL_DURATION_SEC = 3;
/** How far a file may end before its clip does: the last frame holds that long, in silence. */
const SOURCE_SHORTFALL_TOLERANCE_SEC = 0.1;

export type TimelineRenderItem = {
  itemId: string;
  kind: 'video' | 'image';
  blob: Blob;
  trimStartSec?: number;
  trimEndSec?: number;
  // Where the item starts on the output. Set on every item or on none: with it each item sits
  // at its authored time for its authored `durationSec` and the items must tile the timeline (a
  // gap is a background still); without it items are packed end to end.
  startSec?: number;
  // How long an image still holds (seconds, defaults to 3s), and the authored length of a
  // retimed clip or of any item with a `startSec`.
  durationSec?: number;
  muteAudio?: boolean;
  // Per-clip audio gain (1 = unchanged) and manual audio fades, applied in the
  // mixdown on top of any transition crossfade.
  volume?: number;
  volumeKeyframes?: NumericKeyframe[];
  keyframeOffsetSec?: number;
  audioFadeClock?: EditorAudioFadeClock;
  audioFadeInSec?: number;
  audioFadeOutSec?: number;
  // Per-clip visual/audio effects (color, opacity, transform, Ken Burns, speed,
  // text). Baked into the frame here so the export matches the CSS preview.
  effects?: ClipEffectSpec;
  // Transition into this clip from the previous one.
  transition?: ClipTransition;
  // A reversed or speed-ramped clip (video items). `timeRemap` maps clip-local OUTPUT seconds
  // to ABSOLUTE source seconds and wins over `reverse` and `effects.speed`; `trimStartSec` /
  // `trimEndSec` are then the lowest / highest source second the clip reaches and `durationSec`
  // is its length on the timeline. Plain data, so it crosses the worker boundary.
  reverse?: boolean;
  timeRemap?: EditorTimeRemapPoint[];
};

// An overlay-track placement, composited over the base track at its absolute
// `startSec` (positioned/scaled via its transform effects).
export type TimelineOverlayRenderItem = {
  itemId: string;
  kind: 'video' | 'image';
  blob: Blob;
  startSec: number;
  trimStartSec?: number;
  trimEndSec?: number;
  durationSec?: number;
  // Overlay audio (video overlays only) is mixed into the timeline like a base
  // clip: silent unless the overlay has audio and is not muted.
  muteAudio?: boolean;
  volume?: number;
  audioFadeInSec?: number;
  audioFadeOutSec?: number;
  effects?: ClipEffectSpec;
};

export type TimelineAudioRenderItem = {
  itemId: string;
  blob: Blob;
  startSec: number;
  trimStartSec?: number;
  trimEndSec?: number;
  speed?: number;
  volume?: number;
  audioFadeClock?: EditorAudioFadeClock;
  fadeInSec?: number;
  fadeOutSec?: number;
  /** `audio.volume` keyframes, clip-local seconds (a ducked music bed). */
  volumeKeyframes?: NumericKeyframe[];
  keyframeOffsetSec?: number;
  groupVolumeKeyframes?: NumericKeyframe[];
  groupKeyframeOffsetSec?: number;
};

/** Child-local layers, rasterized transparently before applying the host instance. */
export type TimelineNestedRenderGroup = {
  itemId: string;
  startSec: number;
  durationSec: number;
  sourceInSec: number;
  playbackRate: number;
  childDurationSec: number;
  width: number;
  height: number;
  effects?: ClipEffectSpec;
  overlays: TimelineOverlayRenderItem[];
  captionCues: CaptionCue[];
};

export type ComposeTimelineOptions = {
  items: TimelineRenderItem[];
  overlays?: TimelineOverlayRenderItem[];
  groups?: TimelineNestedRenderGroup[];
  audioTracks?: TimelineAudioRenderItem[];
  videoBitrate?: number;
  audioBitrate?: number;
  // Export codec + container. The defaults ('avc' in mp4, aac audio) preserve prior
  // behavior byte-for-byte when neither field is set. WebM cannot carry avc/hevc or
  // aac, so 'webm' pairs with vp9 video and opus audio.
  videoCodec?: 'avc' | 'hevc' | 'vp9';
  container?: 'mp4' | 'webm';
  // Exact output cadence. Append helpers sample the source at these ticks;
  // Mediabunny's track metadata snaps timestamps but does not fill missing frames.
  frameRate?: number;
  /** Render one composed PNG instead of encoding the timeline. */
  frameTimeSec?: number;
  // Export-preset frame size. When both are set the timeline is letterboxed into
  // these dimensions (aspect conversion); otherwise the first clip's size is used.
  targetWidth?: number;
  targetHeight?: number;
  backgroundColor?: string;
  // Editable caption cues (already in OUTPUT time) take precedence over the
  // flat-word compatibility input.
  captionCues?: CaptionCue[];
  captionWords?: CaptionWord[];
  captionStyle?: CaptionStyle;
  onProgress?: (progress: SpliceProgress) => void;
  signal?: AbortSignal;
};

type OverlayFrame = { image: CanvasImageSource; width: number; height: number };
type PreparedOverlay = {
  kind: 'video' | 'image';
  frameAt: (sourceSec: number) => Promise<OverlayFrame | null>;
  /** Close what `frameAt` opened. A later `frameAt` opens it again. */
  release: () => Promise<void>;
  onScreen: boolean;
  startSec: number;
  outputDurationSec: number;
  sourceStartSec: number;
  // Audio decode source (video overlays) + its mix settings; null/silent for images.
  audioSource: AudioSourceLease | null;
  sourceEndSec: number;
  muteAudio: boolean;
  volume: number;
  audioFadeInSec: number;
  audioFadeOutSec: number;
  speed: number;
  effects?: ClipEffectSpec;
};

type PreparedGroup = {
  spec: TimelineNestedRenderGroup;
  /** Sized to the group only while it is on screen. */
  canvas: OffscreenCanvas;
  context: OffscreenCanvasRenderingContext2D;
  overlays: PreparedOverlay[];
};

type MediabunnyModule = Awaited<ReturnType<typeof loadMediabunny>>;
type MbInput = InstanceType<MediabunnyModule['Input']>;

export type PreparedTimelineAudio = {
  input: AudioPlanItem['input'];
  sourceStartSec: number;
  sourceEndSec: number;
  speed: number;
  outputStartSec: number;
  gain: number;
  fadeInSec: number;
  fadeOutSec: number;
  audioFadeClock?: EditorAudioFadeClock;
  volumeKeyframes?: NumericKeyframe[];
  keyframeOffsetSec?: number;
  groupVolumeKeyframes?: NumericKeyframe[];
  groupKeyframeOffsetSec?: number;
};

export function buildAudioBedPlanItems(items: PreparedTimelineAudio[]): AudioPlanItem[] {
  return items.map((item) => ({
    input: item.input,
    sourceStartSec: item.sourceStartSec,
    sourceEndSec: item.sourceEndSec,
    speed: item.speed,
    outputStartSec: item.outputStartSec,
    gain: item.gain,
    audioFadeClock: item.audioFadeClock,
    fadeInSec: item.fadeInSec,
    fadeOutSec: item.fadeOutSec,
    ...(item.volumeKeyframes?.length
      ? { volumeKeyframes: item.volumeKeyframes, keyframeOffsetSec: item.keyframeOffsetSec }
      : {}),
    ...(item.groupVolumeKeyframes?.length
      ? {
          groupVolumeKeyframes: item.groupVolumeKeyframes,
          groupKeyframeOffsetSec: item.groupKeyframeOffsetSec,
        }
      : {}),
  }));
}

type PreparedItem = {
  headFade?: FadeOverlay;
  tailFade?: FadeOverlay;
} & (
  | {
      kind: 'video';
      source: AudioSourceLease;
      /** The same file, opened again for the sound, which plays through it at its own pace. */
      sound: AudioSourceLease;
      range: { startSec: number; endSec: number; durationSec: number; decodableEndSec?: number };
      // Output seconds this clip occupies after speed (range.durationSec / speed).
      outputDurationSec: number;
      muteAudio: boolean;
      effects?: ClipEffectSpec;
      // Present only when the clip is reversed or speed-ramped.
      clock?: EditorClipTiming;
    }
  | { kind: 'image'; still: StillLease; durationSec: number; effects?: ClipEffectSpec }
);

type CompositeOverlays = (
  ctx: OffscreenCanvasRenderingContext2D,
  outputTimestampSec: number,
) => Promise<void>;

type StillLease = {
  open: () => Promise<ImageBitmap>;
  release: () => void;
};

/**
 * Every source and decoded still of one render. A lease opens its media on first use and again
 * after a release, so media off screen can be let go; `releaseAll` closes whatever is still open,
 * however far the render got.
 */
function mediaLeases(mb: MediabunnyModule) {
  const releases: (() => void)[] = [];
  const quietly = (close: () => void) => {
    try {
      close();
    } catch {
      // Already closed.
    }
  };
  return {
    source(blob: Blob): AudioSourceLease {
      let input: MbInput | undefined;
      const release = () => {
        const open = input;
        input = undefined;
        if (open) quietly(() => open.dispose());
      };
      releases.push(release);
      return {
        open: () => {
          input ??= new mb.Input({ source: new mb.BlobSource(blob), formats: mb.ALL_FORMATS });
          return input;
        },
        release,
      };
    },
    still(blob: Blob): StillLease {
      let bitmap: ImageBitmap | undefined;
      const release = () => {
        const open = bitmap;
        bitmap = undefined;
        if (open) quietly(() => open.close());
      };
      releases.push(release);
      return {
        open: async () => {
          bitmap ??= await createImageBitmap(blob);
          return bitmap;
        },
        release,
      };
    },
    releaseAll: () => {
      for (const release of releases) release();
    },
  };
}
type MediaLeases = ReturnType<typeof mediaLeases>;

/** Stands where a frame request left a source out: it holds the clip's place and cannot be drawn. */
const absentStill = (itemId: string): StillLease => ({
  open: async () => {
    throw absentSourceError(itemId);
  },
  release: () => {},
});

/** A still's size. Decoding it up front fails a bad image before the render, not in the middle. */
async function measureStill(still: StillLease): Promise<{ width: number; height: number }> {
  const { width, height } = await still.open();
  still.release();
  return { width, height };
}

// Open each overlay's source and expose a frame accessor keyed by source time,
// so the compositor can draw the right overlay frame onto any base frame.
async function prepareOverlays(
  mb: MediabunnyModule,
  media: MediaLeases,
  overlays: TimelineOverlayRenderItem[],
  snapshot: boolean,
  signal?: AbortSignal,
): Promise<PreparedOverlay[]> {
  const prepared: PreparedOverlay[] = [];
  for (const overlay of overlays) {
    throwIfAborted(signal);
    const absent = snapshot && isAbsentSource(overlay.blob);
    if (overlay.kind === 'image' || absent) {
      const still = absent ? absentStill(overlay.itemId) : media.still(overlay.blob);
      if (!absent) await measureStill(still);
      const durationSec =
        overlay.durationSec && overlay.durationSec > 0
          ? overlay.durationSec
          : DEFAULT_STILL_DURATION_SEC;
      prepared.push({
        kind: 'image',
        frameAt: async () => {
          const bitmap = await still.open();
          return { image: bitmap, width: bitmap.width, height: bitmap.height };
        },
        release: async () => still.release(),
        onScreen: false,
        startSec: overlay.startSec,
        outputDurationSec: durationSec,
        sourceStartSec: 0,
        audioSource: null,
        sourceEndSec: durationSec,
        muteAudio: true,
        volume: 0,
        audioFadeInSec: 0,
        audioFadeOutSec: 0,
        speed: 1,
        effects: overlay.effects,
      });
      continue;
    }
    const source = media.source(overlay.blob);
    const input = source.open();
    const track = await input.getPrimaryVideoTrack();
    if (!track) {
      source.release();
      continue;
    }
    const width = await track.getCodedWidth();
    const height = await track.getCodedHeight();
    const fullDuration = await input.computeDuration();
    const trimStart = Math.max(0, overlay.trimStartSec ?? 0);
    const trimEnd =
      overlay.trimEndSec !== undefined ? Math.min(overlay.trimEndSec, fullDuration) : fullDuration;
    const speed = speedFor(overlay.effects);
    // `alpha: true` on the OVERLAY decode specifically. A CanvasSink defaults to
    // flattening onto black, which is the right answer for a base track and exactly
    // the wrong one for a layer that is supposed to reveal what is beneath it — a
    // transparent cutout composited this way would paint a black rectangle. Harmless
    // for an opaque overlay, whose every pixel is already alpha 255.
    // Pinned by `matte:alpha:bench`, which decodes the same clip both ways.
    const firstFrameSec = await track.getFirstTimestamp();
    // The lease may have reopened the source since, so ask it for the track each time.
    const openSink = async (options: { poolSize?: number } = {}) => {
      const current = await source.open().getPrimaryVideoTrack();
      if (!current) throw new Error(`Overlay "${overlay.itemId}": no video track found`);
      return new mb.CanvasSink(current, { alpha: true, ...options });
    };
    const reader = snapshot
      ? undefined
      : createOverlayReader(async function* (start) {
          yield* (await openSink({ poolSize: 2 })).canvases(start);
        }, signal);
    prepared.push({
      kind: 'video',
      frameAt: async (sourceSec) => {
        const time = atDecodableTime(sourceSec, firstFrameSec);
        const wrapped = reader
          ? await reader.frameAt(time)
          : await (await openSink()).getCanvas(time);
        return wrapped ? { image: wrapped.canvas, width, height } : null;
      },
      release: async () => {
        try {
          await reader?.close();
        } finally {
          source.release();
        }
      },
      onScreen: false,
      startSec: overlay.startSec,
      outputDurationSec:
        overlay.durationSec && overlay.durationSec > 0
          ? overlay.durationSec
          : Math.max(0.1, (trimEnd - trimStart) / speed),
      sourceStartSec: trimStart,
      audioSource: media.source(overlay.blob),
      sourceEndSec: trimEnd,
      muteAudio: Boolean(overlay.muteAudio),
      volume: typeof overlay.volume === 'number' && overlay.volume >= 0 ? overlay.volume : 1,
      audioFadeInSec: Math.max(0, overlay.audioFadeInSec ?? 0),
      audioFadeOutSec: Math.max(0, overlay.audioFadeOutSec ?? 0),
      speed,
      effects: overlay.effects,
    });
  }
  return prepared;
}

async function releaseOverlays(overlays: PreparedOverlay[]): Promise<void> {
  for (const overlay of overlays) {
    if (!overlay.onScreen) continue;
    overlay.onScreen = false;
    await overlay.release();
  }
}

async function drawPreparedOverlays(
  context: OffscreenCanvasRenderingContext2D,
  overlays: PreparedOverlay[],
  sec: number,
  width: number,
  height: number,
  graceSec: number,
): Promise<void> {
  for (const overlay of overlays) {
    if (!editorSpanShowsAt(overlay.startSec, overlay.outputDurationSec, sec, graceSec)) {
      await releaseOverlays([overlay]);
      continue;
    }
    overlay.onScreen = true;
    const local = Math.max(0, sec - overlay.startSec);
    const frame = await overlay.frameAt(
      overlay.kind === 'video' ? overlay.sourceStartSec + local * overlay.speed : 0,
    );
    if (!frame) continue;
    await drawEffectFrame(
      context,
      frame.image,
      frame.width,
      frame.height,
      width,
      height,
      overlay.effects,
      local / overlay.outputDurationSec,
      1,
      local,
    );
    drawTextOverlays(context, resolveTextOverlays(overlay.effects), width, height);
  }
}

async function releaseGroup(group: PreparedGroup): Promise<void> {
  if (group.canvas.width === 0) return;
  group.canvas.width = 0;
  group.canvas.height = 0;
  await releaseOverlays(group.overlays);
}

async function prepareGroup(
  mb: MediabunnyModule,
  media: MediaLeases,
  spec: TimelineNestedRenderGroup,
  snapshot: boolean,
  signal?: AbortSignal,
): Promise<PreparedGroup> {
  const canvas = new OffscreenCanvas(0, 0);
  const context = canvas.getContext('2d');
  if (!context) throw new Error(`Nested group "${spec.itemId}": no 2D canvas.`);
  const overlays = await prepareOverlays(mb, media, spec.overlays, snapshot, signal);
  return { spec, canvas, context, overlays };
}

async function drawPreparedGroups(
  context: OffscreenCanvasRenderingContext2D,
  groups: PreparedGroup[],
  sec: number,
  width: number,
  height: number,
  captionStyle: CaptionStyle | undefined,
  graceSec: number,
): Promise<void> {
  for (const group of groups) {
    const { spec, canvas, context: childContext } = group;
    if (!editorSpanShowsAt(spec.startSec, spec.durationSec, sec, graceSec)) {
      await releaseGroup(group);
      continue;
    }
    if (canvas.width === 0) {
      canvas.width = spec.width;
      canvas.height = spec.height;
    }
    const local = Math.max(0, sec - spec.startSec);
    const childSec = nestedChildTimeSec(
      {
        timelineStartSec: spec.startSec,
        sourceInSec: spec.sourceInSec,
        playbackRate: spec.playbackRate,
      },
      spec.childDurationSec,
      Math.max(sec, spec.startSec),
    );
    const childGraceSec = graceSec * spec.playbackRate;
    childContext.clearRect(0, 0, spec.width, spec.height);
    await drawPreparedOverlays(
      childContext,
      group.overlays,
      childSec,
      spec.width,
      spec.height,
      childGraceSec,
    );
    for (const cue of findActiveCues(spec.captionCues, childSec, childGraceSec))
      drawActiveCaption(childContext, cue, childSec, spec.width, spec.height, captionStyle);
    await drawEffectFrame(
      context,
      canvas,
      spec.width,
      spec.height,
      width,
      height,
      spec.effects,
      local / spec.durationSec,
      1,
      local,
    );
  }
}

export async function composeTimeline(options: ComposeTimelineOptions): Promise<SpliceResult> {
  if (options.items.length < 1) {
    throw new Error('Timeline requires at least one item');
  }
  return renderTimeline(await loadMediabunny(), options);
}

/** Authored placements when the items carry start times, or undefined to pack them. */
function authoredPlacements(items: TimelineRenderItem[]) {
  const placed = items.filter((item) => item.startSec !== undefined).length;
  if (placed === 0) return undefined;
  if (placed !== items.length)
    throw new Error('Either every timeline item has a start time or none does.');
  return absolutePlacements(
    items.map((item, index) => ({
      itemId: item.itemId,
      startSec: item.startSec ?? 0,
      durationSec: item.durationSec ?? 0,
      overlapInSec: index === 0 ? 0 : overlapInSecFor(item.transition),
    })),
  );
}

/** `composeTimeline` on a given Mediabunny. */
export async function renderTimeline(
  mb: MediabunnyModule,
  options: ComposeTimelineOptions,
): Promise<SpliceResult> {
  const { items } = options;
  // The picture and the sound are made side by side: when one fails, this stops the other.
  const stop = new AbortController();
  const signal = options.signal ? AbortSignal.any([options.signal, stop.signal]) : stop.signal;
  throwIfAborted(signal);
  // Anything this render cannot do is refused before a single source is opened.
  const authored = authoredPlacements(items);
  await assertGpuLayersCanRender(layersNeedingWebGpu(options));

  // Auto-caption cues (words are already output-time; group into rolling lines).
  const captionCues: CaptionCue[] | undefined = options.captionCues?.length
    ? options.captionCues
    : options.captionWords?.length
      ? groupWordsIntoCues([...options.captionWords].sort((a, b) => a.startSec - b.startSec))
      : undefined;
  const captionStyle = options.captionStyle;

  const media = mediaLeases(mb);
  const prepared: PreparedItem[] = [];
  const preparedOverlays: PreparedOverlay[] = [];
  const preparedGroups: PreparedGroup[] = [];
  const preparedAudio: PreparedTimelineAudio[] = [];
  let targetWidth = 0;
  let targetHeight = 0;
  let cancelOutput: (() => Promise<void>) | undefined;
  let outputFinalized = false;
  let video: TimelineVideoTrack | undefined;
  let sound: Promise<void> | undefined;
  let soundFailure: { error: unknown } | undefined;

  try {
    for (let i = 0; i < items.length; i += 1) {
      throwIfAborted(signal);
      const item = items[i];
      // Color-ramp transitions (fade / dip to white) are single-clip: this clip's
      // head fade comes from its own transition, its tail from the next clip's.
      const headFade = headFadeFor(item.transition, i === 0);
      const tailFade = tailFadeFor(items[i + 1]?.transition);

      if (options.frameTimeSec !== undefined && isAbsentSource(item.blob)) {
        prepared.push({
          kind: 'image',
          still: absentStill(item.itemId),
          durationSec: item.durationSec ?? 0,
          effects: item.effects,
          headFade,
          tailFade,
        });
        continue;
      }

      if (item.kind === 'image') {
        const still = media.still(item.blob);
        const size = await measureStill(still);
        const durationSec =
          item.durationSec && item.durationSec > 0 ? item.durationSec : DEFAULT_STILL_DURATION_SEC;
        if (targetWidth === 0) {
          targetWidth = size.width;
          targetHeight = size.height;
        }
        prepared.push({
          kind: 'image',
          still,
          durationSec,
          effects: item.effects,
          headFade,
          tailFade,
        });
        continue;
      }

      const source = media.source(item.blob);
      const input = source.open();
      const videoTrack = await input.getPrimaryVideoTrack();
      if (!videoTrack) {
        throw new Error(`Item ${i + 1}: no video track found`);
      }
      const width = await videoTrack.getCodedWidth();
      const height = await videoTrack.getCodedHeight();
      if (targetWidth === 0) {
        targetWidth = width;
        targetHeight = height;
      }
      const fullDuration = await input.computeDuration();
      const trimStart = Math.max(0, item.trimStartSec ?? 0);
      const trimEnd =
        item.trimEndSec !== undefined ? Math.min(item.trimEndSec, fullDuration) : fullDuration;
      const retimed = isRetimed(item);
      const speed = speedFor(item.effects);
      // An authored clip keeps its length and rate whatever the file holds, so a short file
      // never moves the clips after it.
      const authoredEnd =
        authored && !retimed
          ? trimStart + (item.durationSec ?? 0) * speed
          : authored
            ? (item.trimEndSec ?? trimEnd)
            : trimEnd;
      const missingSec = (authoredEnd - trimEnd) / (retimed ? 1 : speed);
      if (missingSec > SOURCE_SHORTFALL_TOLERANCE_SEC) {
        throw new Error(
          `Clip "${item.itemId}" needs its source up to ${authoredEnd.toFixed(3)}s, but the file ends at ${fullDuration.toFixed(3)}s.`,
        );
      }
      // A frozen clip reaches one source second: its span is empty but it still has a length.
      if (retimed ? trimEnd < trimStart : trimEnd <= trimStart) {
        throw new Error(`Item ${i + 1}: trim range produces zero duration`);
      }
      const outputDurationSec =
        (retimed || authored) && item.durationSec && item.durationSec > 0
          ? item.durationSec
          : (trimEnd - trimStart) / speed;
      const clock = retimedClock(item, { startSec: trimStart }, outputDurationSec, speed);
      if (retimed && !(outputDurationSec > 0)) {
        throw new Error(`Item ${i + 1}: a retimed clip needs a positive durationSec`);
      }
      prepared.push({
        kind: 'video',
        source,
        sound: media.source(item.blob),
        range: {
          startSec: trimStart,
          endSec: authoredEnd,
          durationSec: authoredEnd - trimStart,
          ...(authored ? { decodableEndSec: trimEnd } : {}),
        },
        outputDurationSec,
        muteAudio: Boolean(item.muteAudio),
        effects: item.effects,
        ...(clock ? { clock } : {}),
        headFade,
        tailFade,
      });
    }

    // An export preset overrides the source-derived size (aspect conversion via the
    // existing letterbox); otherwise the first clip's dimensions are used.
    if (options.targetWidth && options.targetHeight) {
      targetWidth = options.targetWidth;
      targetHeight = options.targetHeight;
    }
    if (targetWidth <= 0 || targetHeight <= 0) {
      throw new Error('Unable to determine target dimensions from the first item');
    }
    // avc requires even dimensions; image stills can be odd-sized.
    targetWidth -= targetWidth % 2;
    targetHeight -= targetHeight % 2;

    const offscreen = new OffscreenCanvas(targetWidth, targetHeight);
    const ctx = offscreen.getContext('2d');
    if (!ctx) {
      throw new Error('OffscreenCanvas 2D context unavailable');
    }

    const output = new mb.Output({
      format: options.container === 'webm' ? new mb.WebMOutputFormat() : new mb.Mp4OutputFormat(),
      target: new mb.BufferTarget(),
    });
    cancelOutput = () => output.cancel();
    // Limited-range BT.709 4:2:0: the browser's own RGB conversion is full range.
    video = timelineVideoTrack(
      mb,
      {
        codec: options.videoCodec ?? 'avc',
        bitrate: options.videoBitrate ?? DEFAULT_VIDEO_BITRATE,
      },
      offscreen,
    );
    const videoSource = video.frames;
    output.addVideoTrack(video.track, {
      ...(options.frameRate !== undefined ? { frameRate: options.frameRate } : {}),
    });
    const audioBitrate = options.audioBitrate ?? DEFAULT_AUDIO_BITRATE;
    const audioConfig =
      options.container === 'webm'
        ? {
            codec: 'opus' as const,
            bitrate: audioBitrate,
            transform: { numberOfChannels: TARGET_CHANNEL_COUNT, sampleRate: TARGET_SAMPLE_RATE },
          }
        : await calibratedAacConfig(mb, audioBitrate);
    throwIfAborted(signal);
    const audioSource = new mb.AudioSampleSource(audioConfig);
    output.addAudioTrack(audioSource);

    await output.start();
    throwIfAborted(signal);

    // Overlay layers: opened once, then drawn over each base frame at the right
    // source time via a per-frame callback threaded into the append helpers.
    if (options.overlays && options.overlays.length > 0) {
      preparedOverlays.push(
        ...(await prepareOverlays(
          mb,
          media,
          options.overlays,
          options.frameTimeSec !== undefined,
          signal,
        )),
      );
    }
    for (const group of options.groups ?? [])
      preparedGroups.push(
        await prepareGroup(mb, media, group, options.frameTimeSec !== undefined, signal),
      );
    for (const bed of options.frameTimeSec === undefined ? (options.audioTracks ?? []) : []) {
      throwIfAborted(signal);
      const source = media.source(bed.blob);
      const input = source.open();
      const track = await input.getPrimaryAudioTrack();
      if (!track) throw new Error(`Audio item ${bed.itemId}: no audio track found`);
      const fullDuration = await input.computeDuration();
      const sourceStartSec = Math.max(0, bed.trimStartSec ?? 0);
      const sourceEndSec = Math.min(fullDuration, bed.trimEndSec ?? fullDuration);
      if (sourceEndSec <= sourceStartSec)
        throw new Error(`Audio item ${bed.itemId}: trim range produces zero duration`);
      preparedAudio.push({
        input: source,
        sourceStartSec,
        sourceEndSec,
        speed: typeof bed.speed === 'number' && bed.speed > 0 ? bed.speed : 1,
        outputStartSec: Math.max(0, bed.startSec),
        gain: typeof bed.volume === 'number' && bed.volume >= 0 ? bed.volume : 1,
        audioFadeClock: bed.audioFadeClock,
        fadeInSec: Math.max(0, bed.fadeInSec ?? 0),
        fadeOutSec: Math.max(0, bed.fadeOutSec ?? 0),
        groupVolumeKeyframes: bed.groupVolumeKeyframes,
        groupKeyframeOffsetSec: bed.groupKeyframeOffsetSec,
        ...(bed.volumeKeyframes?.length
          ? { volumeKeyframes: bed.volumeKeyframes, keyframeOffsetSec: bed.keyframeOffsetSec }
          : {}),
      });
    }
    const graceSec = options.frameRate === undefined ? 0 : tickGraceSec(options.frameRate);
    const compositeOverlays: CompositeOverlays | undefined =
      preparedOverlays.length === 0 && preparedGroups.length === 0
        ? undefined
        : async (overlayCtx, outputTimestampSec) => {
            await drawPreparedOverlays(
              overlayCtx,
              preparedOverlays,
              outputTimestampSec,
              targetWidth,
              targetHeight,
              graceSec,
            );
            await drawPreparedGroups(
              overlayCtx,
              preparedGroups,
              outputTimestampSec,
              targetWidth,
              targetHeight,
              captionStyle,
              graceSec,
            );
          };

    // Authored start times win. Without them clips pack end to end, pulled left by their
    // cross-dissolves, through the placement math the older editor layout also uses.
    const { placements, totalSec: totalDuration } =
      authored ??
      computeOutputPlacements(
        prepared.map((item, index) => ({
          outputDurationSec: item.kind === 'image' ? item.durationSec : item.outputDurationSec,
          crossDissolveInSec: overlapInSecFor(items[index].transition),
        })),
      );

    const toCrossClip = async (item: PreparedItem): Promise<CrossDissolveClip> =>
      item.kind === 'image'
        ? {
            kind: 'image',
            bitmap: await item.still.open(),
            durationSec: item.durationSec,
            effects: item.effects,
          }
        : {
            kind: 'video',
            input: item.source.open(),
            range: item.range,
            speed: item.range.durationSec / item.outputDurationSec,
            outputDurationSec: item.outputDurationSec,
            muteAudio: item.muteAudio,
            effects: item.effects,
            ...(item.clock ? { clock: item.clock } : {}),
          };

    if (
      options.frameTimeSec !== undefined &&
      (!Number.isFinite(options.frameTimeSec) ||
        options.frameTimeSec < 0 ||
        options.frameTimeSec >= totalDuration)
    ) {
      throw new Error('Snapshot time must be within the composed timeline.');
    }
    const runs = scheduleTimeline(placements, options.frameRate);
    const snapshot =
      options.frameTimeSec !== undefined && options.frameRate !== undefined
        ? snapshotRun(runs, options.frameTimeSec)
        : undefined;
    const drawn = snapshot ? [snapshot] : runs;
    if (options.frameTimeSec !== undefined && options.frameRate !== undefined && !snapshot)
      throw new Error('The composed timeline is shorter than one frame.');
    const reportProgress = (outputSec: number, processedClips: number, cap = 1) => {
      const progress = totalDuration > 0 ? outputSec / totalDuration : 0;
      options.onProgress?.({
        progress: Math.min(cap, progress),
        processedClips,
        totalClips: prepared.length,
      });
    };

    // Audio: one PCM mix for the whole timeline, a window at a time, made while the picture is
    // drawn. Base video clips build the plan here; overlay and bed tracks add themselves below.
    // Cross-dissolve overlaps sum via complementary fade envelopes (= a crossfade); color-ramp
    // transitions (fade/dip) fade audio to silence over the same window. Always fed (a silent
    // master when nothing has audio) so the audio track spans the video.
    const audioPlan: AudioPlanItem[] = [];
    for (let i = 0; i < prepared.length; i += 1) {
      const item = prepared[i];
      if (item.kind !== 'video' || item.muteAudio) continue;
      const src = items[i];
      const place = placements[i];
      const envelope = resolveTimelineAudioEnvelope({
        gain: src.volume,
        audioFadeClock: src.audioFadeClock,
        manualFadeInSec: src.audioFadeInSec,
        manualFadeOutSec: src.audioFadeOutSec,
        transitionFadeInSec: Math.max(place.inOverlapSec, item.headFade?.durationSec ?? 0),
        transitionFadeOutSec: Math.max(place.outOverlapSec, item.tailFade?.durationSec ?? 0),
      });
      audioPlan.push({
        input: item.sound,
        sourceStartSec: item.range.startSec,
        sourceEndSec: item.range.endSec,
        speed: item.range.durationSec / item.outputDurationSec,
        ...(item.clock ? { clock: item.clock } : {}),
        outputStartSec: place.outputStartSec,
        volumeKeyframes: src.volumeKeyframes,
        keyframeOffsetSec: src.keyframeOffsetSec,
        ...envelope,
      });
    }
    // Overlay-track audio floats on top at each overlay's absolute startSec.
    for (const overlay of preparedOverlays) {
      if (!overlay.audioSource || overlay.muteAudio) continue;
      audioPlan.push({
        input: overlay.audioSource,
        sourceStartSec: overlay.sourceStartSec,
        sourceEndSec: overlay.sourceEndSec,
        speed: overlay.speed,
        outputStartSec: overlay.startSec,
        gain: overlay.volume,
        fadeInSec: overlay.audioFadeInSec,
        fadeOutSec: overlay.audioFadeOutSec,
      });
    }
    audioPlan.push(...buildAudioBedPlanItems(preparedAudio));
    if (options.frameTimeSec === undefined) {
      sound = feedTimelineAudio(mb, audioSource, audioPlan, totalDuration, signal);
      sound.catch((error) => {
        soundFailure ??= { error };
        stop.abort();
      });
    }

    let releasedItems = 0;
    /** Let go of the main-track media before item `index`: runs only move forward. */
    const releaseItemsBefore = (index: number) => {
      for (; releasedItems < index; releasedItems += 1) {
        const item = prepared[releasedItems];
        (item.kind === 'image' ? item.still : item.source).release();
      }
    };
    for (const [runIndex, run] of drawn.entries()) {
      const { index, ticks } = run;
      const item = prepared[index];
      const place = placements[index];
      const shared = {
        mb,
        ctx,
        videoSource,
        targetWidth,
        targetHeight,
        backgroundColor: options.backgroundColor,
        ticks,
        frameTimeSec: options.frameTimeSec,
        compositeOverlays,
        cues: captionCues,
        captionStyle,
        signal,
      };
      if (run.kind === 'overlap') {
        await appendOverlapTransition({
          ...shared,
          // The overlap between two clips is driven by the incoming one's transition.
          type: items[index + 1]?.transition?.type ?? 'crossDissolve',
          outgoing: await toCrossClip(item),
          incoming: await toCrossClip(prepared[index + 1]),
          overlapOutputSec: place.outOverlapSec,
          outputStart: run.startSec,
        });
      } else {
        // The part of this clip that plays alone.
        const solo = {
          ...shared,
          audioSource,
          clipDurationSec: place.outputDurationSec,
          cumulativeOffset: run.startSec,
          effects: item.effects,
          headFade: item.headFade,
          tailFade: item.tailFade,
          skipAudio: true,
          onRangeProgress: (processedSec: number) =>
            reportProgress(run.startSec + processedSec, index, 0.99),
        };
        const durationSec = run.endSec - run.startSec;
        if (item.kind === 'image') {
          await appendStill({ ...solo, bitmap: await item.still.open(), durationSec });
        } else {
          const speed = item.range.durationSec / item.outputDurationSec;
          const startSec = item.range.startSec + place.inOverlapSec * speed;
          const endSec = item.range.endSec - place.outOverlapSec * speed;
          await appendRange({
            ...solo,
            input: item.source.open(),
            muteAudio: item.muteAudio,
            // On the grid, or with its own source clock, the clip keeps its whole source range:
            // the ticks or the clock pick the frames. Otherwise the range is the solo part.
            range:
              ticks || item.clock
                ? item.range
                : { startSec, endSec, durationSec: endSec - startSec },
            ...(item.clock
              ? {
                  retime: { clock: item.clock, localStartSec: place.inOverlapSec, durationSec },
                }
              : {}),
          });
        }
      }
      releaseItemsBefore(drawn[runIndex + 1]?.index ?? prepared.length);
      const clipDone = drawn[runIndex + 1]?.index !== index;
      reportProgress(run.endSec, clipDone ? index + 1 : index);
    }

    await releaseOverlays(preparedOverlays);
    for (const group of preparedGroups) await releaseGroup(group);
    if (options.frameTimeSec !== undefined) {
      const blob = await offscreen.convertToBlob({ type: 'image/png' });
      return {
        blob,
        objectUrl: URL.createObjectURL(blob),
        durationSec: totalDuration,
        width: targetWidth,
        height: targetHeight,
      };
    }

    await videoSource.flush();
    await sound;
    throwIfAborted(signal);

    await output.finalize();
    outputFinalized = true;

    const buffer = output.target.buffer;
    if (!buffer) {
      throw new Error('Output buffer was not produced');
    }

    const mimeType = await output.getMimeType().catch(() => 'video/mp4');
    const encoded =
      options.container === 'webm'
        ? buffer
        : await trimAacPadding(mb, buffer, totalDuration, signal);
    const blob = new Blob([encoded], { type: mimeType });
    const objectUrl = URL.createObjectURL(blob);

    options.onProgress?.({
      progress: 1,
      processedClips: prepared.length,
      totalClips: prepared.length,
    });

    return {
      blob,
      objectUrl,
      durationSec: totalDuration,
      width: targetWidth,
      height: targetHeight,
      color: {
        path: video.path,
        ...(video.reason ? { reason: video.reason } : {}),
      },
    };
  } catch (error) {
    // Stopping the picture for a failed sound throws an AbortError; the sound's own error says why.
    throw soundFailure ? soundFailure.error : error;
  } finally {
    // The sound ends before the output it writes to and the sources it reads are closed.
    stop.abort();
    await sound?.catch(() => undefined);
    if (cancelOutput && !outputFinalized) {
      await cancelOutput().catch(() => undefined);
    }
    video?.dispose();
    // Decoders close before the sources they read.
    for (const overlay of preparedOverlays) await releaseOverlays([overlay]).catch(() => undefined);
    for (const group of preparedGroups) await releaseGroup(group).catch(() => undefined);
    media.releaseAll();
  }
}
