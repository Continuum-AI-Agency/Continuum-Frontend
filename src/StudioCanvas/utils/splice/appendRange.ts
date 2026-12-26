import type { EditorClipTiming } from '@continuum/contracts';
import type { CaptionStyle } from '@/lib/clips/clipCaptionStyle';
import {
  type ClipEffectSpec,
  drawTextOverlays,
  resolveTextOverlays,
  speedFor,
} from '../render/effectSpec';
import { hasShaderStack } from '../render/shaderStack';
import { type FadeOverlay, transitionOverlayAt } from '../render/transitions';
import { type CaptionCue, findActiveCues } from './captionCues';
import { drawActiveCaption } from './drawCaptions';
import { drawFrameComposition } from './frameComposition';
import { drawClipFrame, drawFadeOverlay } from './frameDraw';
import { localSecAt, stepSec, type TickRun, tickGraceSec, tickSec, ticksWithin } from './frameGrid';
import {
  atDecodableTime,
  framesAtSourceTimes,
  missingFrameMessage,
  RETIME_FALLBACK_FPS,
  sourceSecAt,
} from './sourceClock';

// Shared per-range concat mechanics for the mediabunny splice engines. Both
// spliceClips (multi-input) and spliceSingleSource (one input, N ranges) append
// each trim range through here so the timestamp-offset + silence-fill logic lives
// in exactly one place. No-op letterbox at native dims keeps source aspect.

type MediabunnyModule = typeof import('mediabunny');
type MbInput = InstanceType<MediabunnyModule['Input']>;
type MbCanvasSource = InstanceType<MediabunnyModule['CanvasSource']>;
type MbAudioSampleSource = InstanceType<MediabunnyModule['AudioSampleSource']>;

const TARGET_SAMPLE_RATE = 48_000;
const TARGET_CHANNEL_COUNT = 2;
const SILENCE_CHUNK_SECONDS = 0.5;

export { loadMediabunny } from './webcodecsSupport';

export function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new DOMException('Splice aborted', 'AbortError');
  }
}

export type AppendRangeParams = {
  mb: MediabunnyModule;
  input: MbInput;
  // With `ticks` this is the clip's WHOLE authored source range, and `decodableEndSec` where
  // its file really ends: a request past it holds the last frame.
  range: { startSec: number; endSec: number; durationSec: number; decodableEndSec?: number };
  ctx: OffscreenCanvasRenderingContext2D;
  videoSource: MbCanvasSource;
  audioSource: MbAudioSampleSource;
  targetWidth: number;
  targetHeight: number;
  backgroundColor?: string;
  cumulativeOffset: number;
  muteAudio: boolean;
  // When set, draw exactly these output ticks, sampling the source at each. Effects run on the
  // clip's own clock (`clipDurationSec` long), so a clip cut into solo and overlap runs keeps
  // one continuous motion. Without it the range follows the source's own cadence.
  ticks?: TickRun;
  clipDurationSec?: number;
  // Draw the one frame at this output time (or the one tick of `ticks`) and encode nothing.
  frameTimeSec?: number;
  // Word-synced caption cues on the OUTPUT timeline (already re-mapped past removed
  // dead space). Omitted/null disables caption burn-in entirely (zero cost).
  cues?: CaptionCue[] | null;
  // Brand-derived caption colors/font. Falls back to the renderer default.
  captionStyle?: CaptionStyle;
  // Per-clip effects (color, opacity, transform, Ken Burns, speed, text).
  effects?: ClipEffectSpec;
  // Fade/dip transition ramps at the clip's head (from its own transition) and
  // tail (from the next clip's transition).
  headFade?: FadeOverlay;
  tailFade?: FadeOverlay;
  // Draws overlay-track layers onto the frame at the given output timestamp.
  compositeOverlays?: (
    ctx: OffscreenCanvasRenderingContext2D,
    outputTimestampSec: number,
  ) => Promise<void>;
  // A reversed or speed-ramped clip: its source clock replaces range-and-speed. `range` is then
  // the source SPAN the clock stays inside, `localStartSec` where this solo segment begins in
  // the clip's own output time (past a head overlap) and `durationSec` how long it runs.
  retime?: { clock: EditorClipTiming; localStartSec: number; durationSec: number };
  // When true, this range emits NO audio (no inline samples, no silence fill): the
  // Video Editor render handles all audio in a single PCM mixdown pass (audioMix).
  // Other compositor callers leave this false and keep inline per-range audio.
  skipAudio?: boolean;
  signal?: AbortSignal;
  // Reports processed seconds WITHIN this range after each video frame, so the
  // caller can compute a global progress fraction across all ranges.
  onRangeProgress?: (processedSecInRange: number) => void;
};

type SourceRange = AppendRangeParams['range'];
type PlannedFrame = { sourceSec: number; localSec: number; outputSec: number; durationSec: number };

/** One frame per output tick, on the clip's own clock. */
function tickFrames(
  run: TickRun,
  range: SourceRange,
  speed: number,
  clock: EditorClipTiming | undefined,
): PlannedFrame[] {
  const endSec = range.decodableEndSec ?? range.endSec;
  const lastSec = Math.max(range.startSec, endSec - 0.001);
  return Array.from({ length: run.to - run.from }, (_, index) => {
    const tick = run.from + index;
    const localSec = localSecAt(run, tick);
    return {
      sourceSec: clock
        ? sourceSecAt(clock, localSec, { startSec: range.startSec, endSec })
        : Math.min(
            range.startSec + run.localStartSec * speed + stepSec(run, tick) * speed,
            lastSec,
          ),
      localSec,
      outputSec: tickSec(tick, run.fps),
      durationSec: 1 / run.fps,
    };
  });
}

/**
 * The frames of a range with no output grid, or undefined to follow the source's own cadence.
 * A retimed clip is always sampled at a cadence: its source time is not a ramp from the clip
 * start, so there is no sequential decode to fall back on.
 */
function plannedFrames(
  range: SourceRange,
  speed: number,
  retime: AppendRangeParams['retime'],
  outputDurationSec: number,
  offsetSec: number,
  snapshotLocalSec: number | undefined,
): PlannedFrame[] | undefined {
  const sourceAt = (localSec: number) =>
    retime
      ? sourceSecAt(retime.clock, retime.localStartSec + localSec, range)
      : range.startSec + localSec * speed;
  const frameAt = (localSec: number, durationSec: number): PlannedFrame => ({
    sourceSec: sourceAt(localSec),
    localSec,
    outputSec: offsetSec + localSec,
    durationSec,
  });
  if (snapshotLocalSec !== undefined) return [frameAt(snapshotLocalSec, 0)];
  if (!retime) return undefined;
  const run = ticksWithin(0, outputDurationSec, RETIME_FALLBACK_FPS);
  return Array.from({ length: run.to }, (_, tick) => {
    const localSec = stepSec(run, tick);
    return frameAt(localSec, Math.min(1 / run.fps, outputDurationSec - localSec));
  });
}

export async function appendRange(params: AppendRangeParams): Promise<void> {
  const {
    mb,
    input,
    range,
    ctx,
    videoSource,
    audioSource,
    targetWidth,
    targetHeight,
    cumulativeOffset,
    muteAudio,
    ticks,
    cues,
    captionStyle,
    effects,
    headFade,
    tailFade,
    compositeOverlays,
    retime,
    skipAudio,
    signal,
  } = params;

  const videoTrack = await input.getPrimaryVideoTrack();
  if (!videoTrack) {
    throw new Error('Range has no video track');
  }
  const sourceWidth = await videoTrack.getCodedWidth();
  const sourceHeight = await videoTrack.getCodedHeight();

  // Speed compresses source time into output time; a 2x clip emits each source
  // frame with half the output duration at half the output timestamp spacing.
  const speed = speedFor(effects);
  const sourceSpan = range.endSec - range.startSec;
  const outputDurationSec = retime ? retime.durationSec : sourceSpan / speed;
  const overlays = resolveTextOverlays(effects);
  const firstFrameSec = await videoTrack.getFirstTimestamp();
  const snapshotLocal =
    params.frameTimeSec === undefined || ticks ? undefined : params.frameTimeSec - cumulativeOffset;
  if (snapshotLocal !== undefined && (snapshotLocal < 0 || snapshotLocal >= outputDurationSec))
    return;
  const clipDurationSec = ticks ? (params.clipDurationSec ?? outputDurationSec) : outputDurationSec;
  const planned = ticks
    ? tickFrames(ticks, range, speed, retime?.clock)
    : plannedFrames(range, speed, retime, outputDurationSec, cumulativeOffset, snapshotLocal);
  const requested = planned?.map((frame) => atDecodableTime(frame.sourceSec, firstFrameSec));
  // Forward playback needs one canvas for the whole range; a reverse buffers several frames.
  const forward = !requested || requested.every((sec, i) => i === 0 || sec >= requested[i - 1]);
  const canvasSink = new mb.CanvasSink(videoTrack, forward ? { poolSize: 1 } : {});
  const frames = !requested
    ? canvasSink.canvases(range.startSec, range.endSec)
    : retime
      ? framesAtSourceTimes(canvasSink, requested)
      : canvasSink.canvasesAtTimestamps(requested);
  const graceSec = ticks ? tickGraceSec(ticks.fps) : 0;
  let index = 0;
  for await (const wrapped of frames) {
    const plan = planned?.[index];
    if (!wrapped)
      throw new Error(
        missingFrameMessage(requested?.[index], plan?.outputSec ?? cumulativeOffset, firstFrameSec),
      );
    throwIfAborted(signal);
    const localOut = plan?.localSec ?? (wrapped.timestamp - range.startSec) / speed;
    if (!plan && (localOut < 0 || localOut >= outputDurationSec - 1e-9)) continue;
    const outputDuration = plan?.durationSec ?? Math.max(wrapped.duration / speed, 1 / 240);
    const outputTimestamp = plan?.outputSec ?? cumulativeOffset + localOut;
    const clipT = clipDurationSec > 0 ? Math.min(1, localOut / clipDurationSec) : 0;
    const fade = transitionOverlayAt(localOut, clipDurationSec, headFade, tailFade);
    const activeCues = cues?.length ? findActiveCues(cues, outputTimestamp, graceSec) : [];
    await drawFrameComposition({
      drawBase: async () => {
        await drawClipFrame(
          ctx,
          wrapped.canvas,
          sourceWidth,
          sourceHeight,
          targetWidth,
          targetHeight,
          effects,
          clipT,
          localOut,
          params.backgroundColor,
        );
        if (overlays.length > 0) drawTextOverlays(ctx, overlays, targetWidth, targetHeight);
      },
      ...(compositeOverlays ? { drawOverlays: () => compositeOverlays(ctx, outputTimestamp) } : {}),
      ...(fade
        ? {
            drawColorTransition: () =>
              drawFadeOverlay(ctx, fade.color, fade.alpha, targetWidth, targetHeight),
          }
        : {}),
      ...(activeCues.length
        ? {
            drawCaption: () => {
              for (const cue of activeCues) {
                drawActiveCaption(
                  ctx,
                  cue,
                  outputTimestamp,
                  targetWidth,
                  targetHeight,
                  captionStyle,
                );
              }
            },
          }
        : {}),
    });
    if (params.frameTimeSec !== undefined) return;
    await videoSource.add(outputTimestamp, outputDuration);
    params.onRangeProgress?.(
      ticks ? stepSec(ticks, ticks.from + index + 1) : localOut + outputDuration,
    );
    index += 1;
  }
  // The Video Editor mixdown owns all audio; skip inline audio entirely here.
  if (skipAudio) return;
  // Pitch-preserving speed for audio needs a resampler; until then, sped/slowed
  // clips play silent rather than glitchy. Native-speed clips keep their audio.
  const audioTrack = muteAudio || speed !== 1 ? null : await input.getPrimaryAudioTrack();
  if (audioTrack) {
    const sampleSink = new mb.AudioSampleSink(audioTrack);
    for await (const sample of sampleSink.samples(range.startSec, range.endSec)) {
      throwIfAborted(signal);
      const localTimestamp = Math.max(0, sample.timestamp - range.startSec);
      sample.setTimestamp(cumulativeOffset + localTimestamp);
      await audioSource.add(sample);
      sample.close();
    }
  } else {
    await fillSilence(mb, audioSource, outputDurationSec, cumulativeOffset, signal);
  }
}

// Emit `durationSec` of silent stereo audio starting at `cumulativeOffset`. Used
// for muted video ranges and for image stills (which have no native audio).
export async function fillSilence(
  mb: MediabunnyModule,
  audioSource: MbAudioSampleSource,
  durationSec: number,
  cumulativeOffset: number,
  signal?: AbortSignal,
): Promise<void> {
  let silenceOffset = 0;
  while (silenceOffset < durationSec) {
    throwIfAborted(signal);
    const chunkDuration = Math.min(SILENCE_CHUNK_SECONDS, durationSec - silenceOffset);
    const frames = Math.max(1, Math.round(chunkDuration * TARGET_SAMPLE_RATE));
    const silenceSample = new mb.AudioSample({
      data: new Float32Array(frames * TARGET_CHANNEL_COUNT),
      format: 'f32-planar',
      sampleRate: TARGET_SAMPLE_RATE,
      numberOfChannels: TARGET_CHANNEL_COUNT,
      timestamp: cumulativeOffset + silenceOffset,
    });
    await audioSource.add(silenceSample);
    silenceSample.close();
    silenceOffset += chunkDuration;
  }
}

const STILL_FPS = 30;

export type AppendStillParams = {
  mb: MediabunnyModule;
  bitmap: ImageBitmap;
  durationSec: number;
  // Exactly these output ticks, on the still's own clock; see AppendRangeParams.ticks.
  ticks?: TickRun;
  clipDurationSec?: number;
  frameTimeSec?: number;
  ctx: OffscreenCanvasRenderingContext2D;
  videoSource: MbCanvasSource;
  audioSource: MbAudioSampleSource;
  targetWidth: number;
  targetHeight: number;
  backgroundColor?: string;
  cumulativeOffset: number;
  effects?: ClipEffectSpec;
  headFade?: FadeOverlay;
  tailFade?: FadeOverlay;
  compositeOverlays?: (
    ctx: OffscreenCanvasRenderingContext2D,
    outputTimestampSec: number,
  ) => Promise<void>;
  // Auto-caption cues burned in over the still at the current output time.
  cues?: CaptionCue[] | null;
  captionStyle?: CaptionStyle;
  // See AppendRangeParams.skipAudio — the Video Editor mixdown owns all audio.
  skipAudio?: boolean;
  signal?: AbortSignal;
  onRangeProgress?: (processedSecInRange: number) => void;
};

// Hold a still image for `durationSec`, on the given ticks or else at STILL_FPS. With
// no animated effect the frame is drawn once (avc encodes the repeats cheaply as
// P-frames); a Ken Burns effect redraws each frame with the interpolated
// transform. Audio is padded with matching silence so video/audio stay aligned.
export async function appendStill(params: AppendStillParams): Promise<void> {
  const {
    mb,
    bitmap,
    durationSec,
    ctx,
    videoSource,
    audioSource,
    targetWidth,
    targetHeight,
    cumulativeOffset,
    effects,
    headFade,
    tailFade,
    compositeOverlays,
    cues,
    captionStyle,
    skipAudio,
    signal,
  } = params;

  const snapshotLocal =
    params.frameTimeSec === undefined || params.ticks
      ? undefined
      : params.frameTimeSec - cumulativeOffset;
  if (snapshotLocal !== undefined && (snapshotLocal < 0 || snapshotLocal >= durationSec)) return;
  const hasCaptions = Boolean(cues && cues.length > 0);
  const overlays = resolveTextOverlays(effects);
  // A Ken Burns effect, fade ramp, or overlay layer changes the frame over time,
  // so the still must be redrawn each frame; otherwise draw it once (cheap avc
  // P-frames). Base frame + text first, then overlays, then the fade wash.
  const perFrame =
    Boolean(effects?.kenBurns) ||
    Boolean(effects?.keyframes && effects.keyframes.length >= 2) ||
    hasShaderStack(effects) ||
    Boolean(headFade) ||
    Boolean(tailFade) ||
    Boolean(compositeOverlays) ||
    hasCaptions;
  const drawBase = async (t: number, timeSec: number) => {
    await drawClipFrame(
      ctx,
      bitmap,
      bitmap.width,
      bitmap.height,
      targetWidth,
      targetHeight,
      effects,
      t,
      timeSec,
      params.backgroundColor,
    );
    if (overlays.length > 0) drawTextOverlays(ctx, overlays, targetWidth, targetHeight);
  };
  if (!perFrame) await drawBase(0, 0);

  // Counted, not summed: adding 1/30 over and over drifts and emits a frame too many.
  const run = params.ticks ?? ticksWithin(0, durationSec, STILL_FPS);
  const clipDurationSec = params.ticks ? (params.clipDurationSec ?? durationSec) : durationSec;
  const graceSec = params.ticks ? tickGraceSec(run.fps) : 0;
  const lastTick = snapshotLocal === undefined ? run.to : run.from + 1;
  for (let tick = run.from; tick < lastTick; tick += 1) {
    throwIfAborted(signal);
    const elapsed = snapshotLocal ?? localSecAt(run, tick);
    const duration = params.ticks ? 1 / run.fps : Math.min(1 / run.fps, durationSec - elapsed);
    const outputTimestamp = params.ticks ? tickSec(tick, run.fps) : cumulativeOffset + elapsed;
    const fade = transitionOverlayAt(elapsed, clipDurationSec, headFade, tailFade);
    const activeCues = hasCaptions && cues ? findActiveCues(cues, outputTimestamp, graceSec) : [];
    await drawFrameComposition({
      drawBase: async () => {
        if (perFrame) {
          const t = clipDurationSec > 0 ? Math.min(1, elapsed / clipDurationSec) : 0;
          await drawBase(t, elapsed);
        }
      },
      ...(compositeOverlays ? { drawOverlays: () => compositeOverlays(ctx, outputTimestamp) } : {}),
      ...(fade
        ? {
            drawColorTransition: () =>
              drawFadeOverlay(ctx, fade.color, fade.alpha, targetWidth, targetHeight),
          }
        : {}),
      ...(activeCues.length
        ? {
            drawCaption: () => {
              for (const cue of activeCues) {
                drawActiveCaption(
                  ctx,
                  cue,
                  outputTimestamp,
                  targetWidth,
                  targetHeight,
                  captionStyle,
                );
              }
            },
          }
        : {}),
    });
    if (params.frameTimeSec !== undefined) return;
    await videoSource.add(outputTimestamp, duration);
    params.onRangeProgress?.(stepSec(run, tick + 1));
  }

  if (!skipAudio) await fillSilence(mb, audioSource, durationSec, cumulativeOffset, signal);
}
