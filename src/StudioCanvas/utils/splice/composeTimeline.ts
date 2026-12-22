import {
  type EditorAudioFadeClock,
  type EditorClipTiming,
  type EditorTimeRemapPoint,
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
import { appendRange, appendStill, loadMediabunny, throwIfAborted } from './appendRange';
import { type AudioPlanItem, feedMixdown, mixdownTimelineAudio } from './audioMix';
import { type CaptionCue, type CaptionWord, groupWordsIntoCues } from './captionCues';
import { appendOverlapTransition, type CrossDissolveClip } from './crossDissolve';
import { drawActiveCaption } from './drawCaptions';
import { drawEffectFrame } from './frameDraw';
import { createOverlayReader } from './overlayFrames';
import { atDecodableTime, isRetimed, retimedClock } from './sourceClock';
import type { SpliceProgress, SpliceResult } from './spliceClips';
import { resolveTimelineAudioEnvelope } from './timelineAudioEnvelope';
import { type TimelineVideoEncoding, timelineVideoEncoding } from './timelineVideoSource';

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

export type TimelineRenderItem = {
  itemId: string;
  kind: 'video' | 'image';
  blob: Blob;
  trimStartSec?: number;
  trimEndSec?: number;
  // Image stills only: how long the frame holds (seconds). Defaults to 3s.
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
  reader?: ReturnType<typeof createOverlayReader>;
  frameAt: (sourceSec: number) => Promise<OverlayFrame | null>;
  startSec: number;
  outputDurationSec: number;
  sourceStartSec: number;
  // Audio decode source (video overlays) + its mix settings; null/silent for images.
  audioInput: MbInput | null;
  sourceEndSec: number;
  muteAudio: boolean;
  volume: number;
  audioFadeInSec: number;
  audioFadeOutSec: number;
  speed: number;
  effects?: ClipEffectSpec;
  dispose: () => void;
};

type PreparedGroup = {
  spec: TimelineNestedRenderGroup;
  canvas: OffscreenCanvas;
  context: OffscreenCanvasRenderingContext2D;
  overlays: PreparedOverlay[];
};

type MediabunnyModule = Awaited<ReturnType<typeof loadMediabunny>>;
type MbInput = InstanceType<MediabunnyModule['Input']>;

export type PreparedTimelineAudio = {
  input: MbInput;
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
      input: MbInput;
      range: { startSec: number; endSec: number; durationSec: number };
      // Output seconds this clip occupies after speed (range.durationSec / speed).
      outputDurationSec: number;
      muteAudio: boolean;
      effects?: ClipEffectSpec;
      // Present only when the clip is reversed or speed-ramped.
      clock?: EditorClipTiming;
    }
  | { kind: 'image'; bitmap: ImageBitmap; durationSec: number; effects?: ClipEffectSpec }
);

type CompositeOverlays = (
  ctx: OffscreenCanvasRenderingContext2D,
  outputTimestampSec: number,
) => Promise<void>;

function disposeInput(input: MbInput): void {
  try {
    (input as unknown as { dispose?: () => void }).dispose?.();
  } catch {
    // noop
  }
}

// Open each overlay's source and expose a frame accessor keyed by source time,
// so the compositor can draw the right overlay frame onto any base frame.
async function prepareOverlays(
  mb: MediabunnyModule,
  overlays: TimelineOverlayRenderItem[],
  snapshot: boolean,
  signal?: AbortSignal,
): Promise<PreparedOverlay[]> {
  const prepared: PreparedOverlay[] = [];
  for (const overlay of overlays) {
    if (overlay.kind === 'image') {
      const bitmap = await createImageBitmap(overlay.blob);
      const durationSec =
        overlay.durationSec && overlay.durationSec > 0
          ? overlay.durationSec
          : DEFAULT_STILL_DURATION_SEC;
      prepared.push({
        kind: 'image',
        frameAt: async () => ({ image: bitmap, width: bitmap.width, height: bitmap.height }),
        startSec: overlay.startSec,
        outputDurationSec: durationSec,
        sourceStartSec: 0,
        audioInput: null,
        sourceEndSec: durationSec,
        muteAudio: true,
        volume: 0,
        audioFadeInSec: 0,
        audioFadeOutSec: 0,
        speed: 1,
        effects: overlay.effects,
        dispose: () => {
          try {
            bitmap.close();
          } catch {
            // noop
          }
        },
      });
      continue;
    }
    const input = new mb.Input({
      source: new mb.BlobSource(overlay.blob),
      formats: mb.ALL_FORMATS,
    });
    const track = await input.getPrimaryVideoTrack();
    if (!track) {
      disposeInput(input);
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
    const reader = snapshot
      ? undefined
      : createOverlayReader(
          (start) => new mb.CanvasSink(track, { alpha: true, poolSize: 2 }).canvases(start),
          signal,
        );
    prepared.push({
      kind: 'video',
      reader,
      frameAt: async (sourceSec) => {
        const time = atDecodableTime(sourceSec, firstFrameSec);
        const wrapped = reader
          ? await reader.frameAt(time)
          : await new mb.CanvasSink(track, { alpha: true }).getCanvas(time);
        return wrapped ? { image: wrapped.canvas, width, height } : null;
      },
      startSec: overlay.startSec,
      outputDurationSec: Math.max(0.1, overlay.durationSec ?? (trimEnd - trimStart) / speed),
      sourceStartSec: trimStart,
      audioInput: input,
      sourceEndSec: trimEnd,
      muteAudio: Boolean(overlay.muteAudio),
      volume: typeof overlay.volume === 'number' && overlay.volume >= 0 ? overlay.volume : 1,
      audioFadeInSec: Math.max(0, overlay.audioFadeInSec ?? 0),
      audioFadeOutSec: Math.max(0, overlay.audioFadeOutSec ?? 0),
      speed,
      effects: overlay.effects,
      dispose: () => disposeInput(input),
    });
  }
  return prepared;
}

async function drawPreparedOverlays(
  context: OffscreenCanvasRenderingContext2D,
  overlays: PreparedOverlay[],
  sec: number,
  width: number,
  height: number,
): Promise<void> {
  for (const overlay of overlays) {
    const local = sec - overlay.startSec;
    if (local < 0 || local >= overlay.outputDurationSec) {
      if (overlay.reader?.active) await overlay.reader.close();
      continue;
    }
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

function disposeGroup(group: PreparedGroup): void {
  for (const overlay of group.overlays) overlay.dispose();
  group.canvas.width = 0;
  group.canvas.height = 0;
}

async function prepareGroup(
  mb: MediabunnyModule,
  spec: TimelineNestedRenderGroup,
  snapshot: boolean,
  signal?: AbortSignal,
): Promise<PreparedGroup> {
  const canvas = new OffscreenCanvas(spec.width, spec.height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error(`Nested group "${spec.itemId}": no 2D canvas.`);
  const group: PreparedGroup = { spec, canvas, context, overlays: [] };
  try {
    group.overlays.push(...(await prepareOverlays(mb, spec.overlays, snapshot, signal)));
    return group;
  } catch (error) {
    disposeGroup(group);
    throw error;
  }
}

async function drawPreparedGroups(
  context: OffscreenCanvasRenderingContext2D,
  groups: PreparedGroup[],
  sec: number,
  width: number,
  height: number,
  captionStyle: CaptionStyle | undefined,
): Promise<void> {
  for (const group of groups) {
    const { spec, canvas, context: childContext } = group;
    const local = sec - spec.startSec;
    if (local < 0 || local >= spec.durationSec) {
      for (const overlay of group.overlays) {
        if (overlay.reader?.active) await overlay.reader.close();
      }
      continue;
    }
    const childSec = nestedChildTimeSec(
      {
        timelineStartSec: spec.startSec,
        sourceInSec: spec.sourceInSec,
        playbackRate: spec.playbackRate,
      },
      spec.childDurationSec,
      sec,
    );
    childContext.clearRect(0, 0, spec.width, spec.height);
    await drawPreparedOverlays(childContext, group.overlays, childSec, spec.width, spec.height);
    for (const cue of spec.captionCues)
      if (childSec >= cue.startSec && childSec < cue.endSec)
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
  const { items, signal } = options;
  if (items.length < 1) {
    throw new Error('Timeline requires at least one item');
  }

  const mb = await loadMediabunny();
  throwIfAborted(signal);

  // Auto-caption cues (words are already output-time; group into rolling lines).
  const captionCues: CaptionCue[] | undefined = options.captionCues?.length
    ? options.captionCues
    : options.captionWords?.length
      ? groupWordsIntoCues([...options.captionWords].sort((a, b) => a.startSec - b.startSec))
      : undefined;
  const captionStyle = options.captionStyle;

  const prepared: PreparedItem[] = [];
  const preparedOverlays: PreparedOverlay[] = [];
  const preparedGroups: PreparedGroup[] = [];
  const preparedAudio: PreparedTimelineAudio[] = [];
  let targetWidth = 0;
  let targetHeight = 0;
  let cancelOutput: (() => Promise<void>) | undefined;
  let outputFinalized = false;
  let videoEncoding: TimelineVideoEncoding | undefined;

  try {
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      // Color-ramp transitions (fade / dip to white) are single-clip: this clip's
      // head fade comes from its own transition, its tail from the next clip's.
      const headFade = headFadeFor(item.transition, i === 0);
      const tailFade = tailFadeFor(items[i + 1]?.transition);

      if (item.kind === 'image') {
        const bitmap = await createImageBitmap(item.blob);
        const durationSec =
          item.durationSec && item.durationSec > 0 ? item.durationSec : DEFAULT_STILL_DURATION_SEC;
        if (targetWidth === 0) {
          targetWidth = bitmap.width;
          targetHeight = bitmap.height;
        }
        prepared.push({
          kind: 'image',
          bitmap,
          durationSec,
          effects: item.effects,
          headFade,
          tailFade,
        });
        continue;
      }

      const input = new mb.Input({ source: new mb.BlobSource(item.blob), formats: mb.ALL_FORMATS });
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
      // A frozen clip reaches one source second: its span is empty but it still has a length.
      if (retimed ? trimEnd < trimStart : trimEnd <= trimStart) {
        throw new Error(`Item ${i + 1}: trim range produces zero duration`);
      }
      const speed = speedFor(item.effects);
      const outputDurationSec =
        retimed && item.durationSec && item.durationSec > 0
          ? item.durationSec
          : (trimEnd - trimStart) / speed;
      const clock = retimedClock(item, { startSec: trimStart }, outputDurationSec, speed);
      if (retimed && !(outputDurationSec > 0)) {
        throw new Error(`Item ${i + 1}: a retimed clip needs a positive durationSec`);
      }
      prepared.push({
        kind: 'video',
        input,
        range: { startSec: trimStart, endSec: trimEnd, durationSec: trimEnd - trimStart },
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
    // Limited-range BT.709 4:2:0, converted on the GPU: the browser's own RGB conversion is full range.
    videoEncoding = timelineVideoEncoding(
      mb,
      {
        codec: options.videoCodec ?? 'avc',
        bitrate: options.videoBitrate ?? DEFAULT_VIDEO_BITRATE,
      },
      targetWidth,
      targetHeight,
    );
    const videoSource = new mb.CanvasSource(offscreen, videoEncoding.config);
    output.addVideoTrack(videoSource, {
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
          options.overlays,
          options.frameTimeSec !== undefined,
          signal,
        )),
      );
    }
    for (const group of options.groups ?? [])
      preparedGroups.push(
        await prepareGroup(mb, group, options.frameTimeSec !== undefined, signal),
      );
    for (const bed of options.frameTimeSec === undefined ? (options.audioTracks ?? []) : []) {
      const input = new mb.Input({
        source: new mb.BlobSource(bed.blob),
        formats: mb.ALL_FORMATS,
      });
      const track = await input.getPrimaryAudioTrack();
      if (!track) {
        disposeInput(input);
        throw new Error(`Audio item ${bed.itemId}: no audio track found`);
      }
      const fullDuration = await input.computeDuration();
      const sourceStartSec = Math.max(0, bed.trimStartSec ?? 0);
      const sourceEndSec = Math.min(fullDuration, bed.trimEndSec ?? fullDuration);
      if (sourceEndSec <= sourceStartSec) {
        disposeInput(input);
        throw new Error(`Audio item ${bed.itemId}: trim range produces zero duration`);
      }
      preparedAudio.push({
        input,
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
            );
            await drawPreparedGroups(
              overlayCtx,
              preparedGroups,
              outputTimestampSec,
              targetWidth,
              targetHeight,
              captionStyle,
            );
          };

    // Cross-dissolves overlap adjacent clips, so output placement (and the total)
    // come from the shared placement math the editor layout also uses.
    const { placements, totalSec: totalDuration } = computeOutputPlacements(
      prepared.map((item, index) => ({
        outputDurationSec: item.kind === 'image' ? item.durationSec : item.outputDurationSec,
        crossDissolveInSec: overlapInSecFor(items[index].transition),
      })),
    );

    const toCrossClip = (item: PreparedItem): CrossDissolveClip =>
      item.kind === 'image'
        ? {
            kind: 'image',
            bitmap: item.bitmap,
            durationSec: item.durationSec,
            effects: item.effects,
          }
        : {
            kind: 'video',
            input: item.input,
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
    let processedDuration = 0;

    for (let i = 0; i < prepared.length; i += 1) {
      const item = prepared[i];
      const place = placements[i];
      const soloDuration = Math.max(0, place.soloEndSec - place.soloStartSec);
      const onRangeProgress = (processedSecInItem: number) => {
        const progress =
          totalDuration > 0 ? (processedDuration + processedSecInItem) / totalDuration : 0;
        options.onProgress?.({
          progress: Math.min(0.99, progress),
          processedClips: i,
          totalClips: prepared.length,
        });
      };

      // Solo segment: the part of this clip not consumed by a cross-dissolve.
      if (soloDuration > 0) {
        if (item.kind === 'image') {
          await appendStill({
            mb,
            bitmap: item.bitmap,
            durationSec: soloDuration,
            ctx,
            videoSource,
            audioSource,
            targetWidth,
            targetHeight,
            backgroundColor: options.backgroundColor,
            cumulativeOffset: place.soloStartSec,
            frameTimeSec: options.frameTimeSec,
            effects: item.effects,
            headFade: item.headFade,
            tailFade: item.tailFade,
            compositeOverlays,
            cues: captionCues,
            captionStyle,
            skipAudio: true,
            signal,
            onRangeProgress,
          });
        } else {
          const speed = item.range.durationSec / item.outputDurationSec;
          const srcStart = item.range.startSec + place.inOverlapSec * speed;
          const srcEnd = item.range.endSec - place.outOverlapSec * speed;
          await appendRange({
            mb,
            input: item.input,
            // A retimed clip keeps its whole source span: the clock, not the range, picks
            // frames, and the overlaps are carved out of its OUTPUT time below.
            range: item.clock
              ? item.range
              : { startSec: srcStart, endSec: srcEnd, durationSec: srcEnd - srcStart },
            ...(item.clock
              ? {
                  retime: {
                    clock: item.clock,
                    localStartSec: place.inOverlapSec,
                    durationSec: soloDuration,
                  },
                }
              : {}),
            ctx,
            videoSource,
            audioSource,
            targetWidth,
            targetHeight,
            backgroundColor: options.backgroundColor,
            cumulativeOffset: place.soloStartSec,
            frameTimeSec: options.frameTimeSec,
            muteAudio: item.muteAudio,
            frameRate: options.frameRate,
            effects: item.effects,
            headFade: item.headFade,
            tailFade: item.tailFade,
            compositeOverlays,
            cues: captionCues,
            captionStyle,
            skipAudio: true,
            signal,
            onRangeProgress,
          });
        }
      }
      processedDuration += soloDuration;

      // Cross-dissolve overlap with the next clip (blends both onto the seam).
      if (place.outOverlapSec > 0 && i + 1 < prepared.length) {
        await appendOverlapTransition({
          mb,
          ctx,
          videoSource,
          targetWidth,
          targetHeight,
          backgroundColor: options.backgroundColor,
          // The overlap between clip i and i+1 is driven by i+1's incoming transition.
          type: items[i + 1]?.transition?.type ?? 'crossDissolve',
          outgoing: toCrossClip(item),
          incoming: toCrossClip(prepared[i + 1]),
          overlapOutputSec: place.outOverlapSec,
          outputStart: place.soloEndSec,
          frameTimeSec: options.frameTimeSec,
          compositeOverlays,
          cues: captionCues,
          captionStyle,
          signal,
        });
        processedDuration += place.outOverlapSec;
      }

      options.onProgress?.({
        progress: totalDuration > 0 ? processedDuration / totalDuration : 0,
        processedClips: i + 1,
        totalClips: prepared.length,
      });
    }

    for (const overlay of [
      ...preparedOverlays,
      ...preparedGroups.flatMap((group) => group.overlays),
    ]) {
      if (overlay.reader?.active) await overlay.reader.close();
    }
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

    // Audio: one PCM mixdown for the whole timeline. Base video clips build the
    // plan here; overlay + bed tracks add themselves in later waves. Cross-dissolve
    // overlaps sum via complementary fade envelopes (= a crossfade); color-ramp
    // transitions (fade/dip) fade audio to silence over the same window. Always fed
    // (a silent master when nothing has audio) so the audio track spans the video.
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
        input: item.input,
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
      if (!overlay.audioInput || overlay.muteAudio) continue;
      audioPlan.push({
        input: overlay.audioInput,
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
    const audioMaster = await mixdownTimelineAudio(mb, audioPlan, totalDuration, signal);
    await feedMixdown(mb, audioSource, audioMaster, signal);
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
    };
  } finally {
    if (cancelOutput && !outputFinalized) {
      await cancelOutput().catch(() => undefined);
    }
    videoEncoding?.dispose();
    for (const item of prepared) {
      if (item.kind === 'video') {
        disposeInput(item.input);
      } else {
        try {
          item.bitmap.close();
        } catch {
          // noop
        }
      }
    }
    for (const overlay of [
      ...preparedOverlays,
      ...preparedGroups.flatMap((group) => group.overlays),
    ]) {
      if (overlay.reader?.active) await overlay.reader.close().catch(() => undefined);
    }
    for (const overlay of preparedOverlays) overlay.dispose();
    for (const group of preparedGroups) disposeGroup(group);
    for (const audio of preparedAudio) {
      disposeInput(audio.input);
    }
  }
}
