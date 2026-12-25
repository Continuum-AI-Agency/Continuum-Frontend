import {
  type EditorAudioFadeClock,
  type EditorClipTiming,
  editorAudioFadeGainAt,
  editorClipRateAt,
  editorClipSourceAt,
  type NumericKeyframe,
} from '@continuum/contracts';
import { throwIfAborted } from './appendRange';
import { audioGainAt } from './timelineAudioEnvelope';

// PCM mixdown for the Video Editor (timelineEditor) render. The old audio path
// appended each clip's samples inline into one AudioSampleSource, so overlapping
// audio (a cross-dissolve, an overlay's audio, a music bed) could not sum. This
// module decodes every audio-bearing element to a 48 kHz stereo buffer, applies
// per-clip gain + fade envelopes, and SUMS them into one master buffer that is fed
// to the encoder once — the single change that unlocks volume, beds, overlay audio
// and audio crossfades. The pure math (resample/envelope/mix) is unit-tested; the
// decode + drive functions need real WebCodecs and are exercised by the bench.

export const AUDIO_SAMPLE_RATE = 48_000;
export const AUDIO_CHANNELS = 2;

// 48 kHz stereo PCM as separate channel planes (what the mixer sums into).
export interface StereoPcm {
  left: Float32Array;
  right: Float32Array;
}

export function silentStereo(frames: number): StereoPcm {
  const n = Math.max(0, Math.floor(frames));
  return { left: new Float32Array(n), right: new Float32Array(n) };
}

function sampleAt(data: Float32Array, index0: number, index1: number, frac: number): number {
  const a = data[index0] ?? 0;
  const b = data[index1] ?? 0;
  return a + (b - a) * frac;
}

/** Output frames `from`..`to` of a clip, resampled from the part of its source held in memory. */
export interface ResampleWindow {
  from: number;
  to: number;
  /** Length of the clip's whole source span, in source frames. */
  sourceFrames: number;
  /** Source frame that index 0 of the given channels holds. */
  sourceOffset: number;
}

/** 48 kHz frames a span of `sourceFrames` fills at `speed`. */
export function resampledFrameCount(sourceFrames: number, srcRate: number, speed = 1): number {
  const safeRate = srcRate > 0 ? srcRate : AUDIO_SAMPLE_RATE;
  const safeSpeed = speed > 0 ? speed : 1;
  return Math.max(0, Math.round((sourceFrames / safeRate / safeSpeed) * AUDIO_SAMPLE_RATE));
}

/** Source position (fractional frames) of 48 kHz output frame `frame`. */
export function resampledSourcePos(frame: number, srcRate: number, speed = 1): number {
  const safeRate = srcRate > 0 ? srcRate : AUDIO_SAMPLE_RATE;
  return (frame / AUDIO_SAMPLE_RATE) * (speed > 0 ? speed : 1) * safeRate;
}

/**
 * Linear-resample decoded planar channels to 48 kHz stereo, compressing time by
 * `speed` (a 2× clip yields half the output frames — pitch shifts, since this is a
 * plain resample; pitch-preserving time-stretch is a follow-up). Mono duplicates to
 * both channels; >2 channels keep the first two. A `window` yields those same samples for one
 * stretch of the clip.
 */
export function resampleToStereo48k(
  channels: Float32Array[],
  srcRate: number,
  speed = 1,
  window?: ResampleWindow,
): StereoPcm {
  const srcL = channels[0] ?? new Float32Array(0);
  const srcR = channels[1] ?? srcL;
  const srcFrames = window?.sourceFrames ?? srcL.length;
  const srcOffset = window?.sourceOffset ?? 0;
  const firstFrame = window?.from ?? 0;
  const outFrames = window
    ? Math.max(0, window.to - window.from)
    : resampledFrameCount(srcFrames, srcRate, speed);
  const left = new Float32Array(outFrames);
  const right = new Float32Array(outFrames);
  for (let i = 0; i < outFrames; i += 1) {
    // Output frame i → source time (seconds) → source frame index.
    const srcPos = resampledSourcePos(firstFrame + i, srcRate, speed);
    const i0 = Math.floor(srcPos);
    const frac = srcPos - i0;
    const i1 = Math.min(i0 + 1, srcFrames - 1);
    left[i] = sampleAt(srcL, i0 - srcOffset, i1 - srcOffset, frac);
    right[i] = sampleAt(srcR, i0 - srcOffset, i1 - srcOffset, frac);
  }
  return { left, right };
}

/** Below this source rate (source seconds per output second) a retimed clip is held still. */
export const FROZEN_RATE = 0.02;
/** A freeze opens and closes its silence over this long, so the gate never clicks. */
const FROZEN_GATE_RAMP_SEC = 0.005;

/**
 * Resample decoded audio along a retimed clip's source clock: varispeed, so the pitch follows
 * the speed (a slow-motion ramp drops like a tape slowing), a reversed clip plays backwards,
 * and a freeze — where the clock stands still — is silent rather than a held-sample buzz.
 * `decodedStartSec` is the source second the first decoded frame sits at. The result is the
 * clip's whole output length (`clock.durationSec`).
 */
export function resampleRetimed(
  channels: Float32Array[],
  srcRate: number,
  decodedStartSec: number,
  clock: EditorClipTiming,
): StereoPcm {
  const resampler = retimedResampler(clock, decodedStartSec);
  return resampler.render(channels, srcRate, {
    from: 0,
    to: resampler.clipFrames,
    sourceFrames: channels[0]?.length ?? 0,
    sourceOffset: 0,
  });
}

/**
 * `resampleRetimed` a stretch at a time. Stretches must be rendered in order and without gaps:
 * the freeze gate carries over from one to the next. `spanStartSec` is the source second the
 * clip's span starts at.
 */
export function retimedResampler(clock: EditorClipTiming, spanStartSec: number) {
  const slew = 1 / (FROZEN_GATE_RAMP_SEC * AUDIO_SAMPLE_RATE);
  const audibleAt = (sec: number) => (Math.abs(editorClipRateAt(clock, sec)) < FROZEN_RATE ? 0 : 1);
  const sourceSecAt = (frame: number) =>
    editorClipSourceAt(clock, frame / AUDIO_SAMPLE_RATE) - spanStartSec;
  let gate = audibleAt(0);
  return {
    clipFrames: Math.max(0, Math.round(clock.durationSec * AUDIO_SAMPLE_RATE)),
    /** Seconds into the source span that each output frame `from`..`to` plays. */
    sourceSecs: (from: number, to: number): Float64Array =>
      Float64Array.from({ length: Math.max(0, to - from) }, (_, at) => sourceSecAt(from + at)),
    /** `sourceSecs` for the same stretch saves working the clock out twice. */
    render(
      channels: Float32Array[],
      srcRate: number,
      window: ResampleWindow,
      sourceSecs?: Float64Array,
    ): StereoPcm {
      const { from, to, sourceFrames, sourceOffset } = window;
      const srcL = channels[0] ?? new Float32Array(0);
      const srcR = channels[1] ?? srcL;
      const safeRate = srcRate > 0 ? srcRate : AUDIO_SAMPLE_RATE;
      const pcm = silentStereo(to - from);
      for (let at = 0; at < pcm.left.length; at += 1) {
        const target = audibleAt((from + at) / AUDIO_SAMPLE_RATE);
        gate += Math.max(-slew, Math.min(slew, target - gate));
        if (gate <= 0) continue;
        const srcPos = (sourceSecs?.[at] ?? sourceSecAt(from + at)) * safeRate;
        // One frame of slack: a reverse starts exactly on the end of the decoded span.
        if (srcPos < 0 || srcPos > sourceFrames) continue;
        const i0 = Math.min(Math.floor(srcPos), sourceFrames - 1);
        const frac = Math.min(1, srcPos - i0);
        const i1 = Math.min(i0 + 1, sourceFrames - 1);
        pcm.left[at] = sampleAt(srcL, i0 - sourceOffset, i1 - sourceOffset, frac) * gate;
        pcm.right[at] = sampleAt(srcR, i0 - sourceOffset, i1 - sourceOffset, frac) * gate;
      }
      return pcm;
    },
  };
}

export interface EnvelopeOptions {
  gain?: number;
  audioFadeClock?: EditorAudioFadeClock;
  transitionFadeInSec?: number;
  transitionFadeOutSec?: number;
  fadeInSec?: number;
  fadeOutSec?: number;
  /** `audio.volume` keyframes, clip-local seconds; when present they ARE the gain
   *  (the clip's volume outside them), sampled like every other keyed property. */
  volumeKeyframes?: readonly NumericKeyframe[];
  keyframeOffsetSec?: number;
  groupVolumeKeyframes?: readonly NumericKeyframe[];
  groupKeyframeOffsetSec?: number;
}

/** Frames between two samples of a keyed gain curve; the gain is linear in between. */
const GAIN_CONTROL_FRAMES = 128;

// Apply the gain (constant, or its keyframed curve) plus linear fade-in/out envelopes in
// place. Overlapping clips fade complementarily over a cross-dissolve window, so
// summation produces a constant-power-ish crossfade. `window` says `pcm` is only the stretch
// of the clip that starts at `fromFrame`; the envelope still runs over the whole clip.
export function applyEnvelope(
  pcm: StereoPcm,
  opts: EnvelopeOptions,
  window?: { fromFrame: number; clipFrames: number },
): void {
  const gain = opts.gain ?? 1;
  const firstFrame = window?.fromFrame ?? 0;
  const n = window?.clipFrames ?? pcm.left.length;
  if (pcm.left.length === 0) return;
  const fadeIn = Math.min(n, Math.round(Math.max(0, opts.fadeInSec ?? 0) * AUDIO_SAMPLE_RATE));
  const fadeOut = Math.min(n, Math.round(Math.max(0, opts.fadeOutSec ?? 0) * AUDIO_SAMPLE_RATE));
  const hasKeys = Boolean(opts.volumeKeyframes?.length || opts.groupVolumeKeyframes?.length);
  const keyedGain = (frame: number) => audioGainAt(opts, frame / AUDIO_SAMPLE_RATE);
  const clip = { ...opts, durationSec: n / AUDIO_SAMPLE_RATE };
  let fromGain = gain;
  let toGain = gain;
  for (let at = 0; at < pcm.left.length; at += 1) {
    const i = firstFrame + at;
    let g = gain;
    if (hasKeys) {
      const step = i % GAIN_CONTROL_FRAMES;
      if (step === 0 || at === 0) {
        fromGain = keyedGain(i - step);
        toGain = keyedGain(i - step + GAIN_CONTROL_FRAMES);
      }
      g = fromGain + ((toGain - fromGain) * step) / GAIN_CONTROL_FRAMES;
    }
    if (opts.audioFadeClock) {
      const localSec = i / AUDIO_SAMPLE_RATE;
      const transitionIn =
        (opts.transitionFadeInSec ?? 0) > 0 ? Math.min(1, localSec / opts.transitionFadeInSec!) : 1;
      const transitionOut =
        (opts.transitionFadeOutSec ?? 0) > 0
          ? Math.max(0, Math.min(1, (n - 1 - i) / AUDIO_SAMPLE_RATE / opts.transitionFadeOutSec!))
          : 1;
      g *= Math.min(editorAudioFadeGainAt(clip, localSec, 'in'), transitionIn);
      // Retain the mixer's last-sample-at-zero convention on the authored clock.
      g *= Math.min(
        editorAudioFadeGainAt(clip, localSec + 1 / AUDIO_SAMPLE_RATE, 'out'),
        transitionOut,
      );
    } else {
      if (fadeIn > 0 && i < fadeIn) g *= i / fadeIn;
      if (fadeOut > 0 && i >= n - fadeOut) g *= Math.max(0, n - 1 - i) / fadeOut;
    }
    pcm.left[at] *= g;
    pcm.right[at] *= g;
  }
}

// Sum `src` into `master` starting at `offsetFrames`, clamped to the master bounds.
export function mixInto(master: StereoPcm, src: StereoPcm, offsetFrames: number): void {
  const n = src.left.length;
  const cap = master.left.length;
  const start = Math.round(offsetFrames);
  for (let i = 0; i < n; i += 1) {
    const j = start + i;
    if (j < 0) continue;
    if (j >= cap) break;
    master.left[j] += src.left[i];
    master.right[j] += src.right[i];
  }
}

// Hard-clamp to [-1, 1] so summed peaks don't wrap when re-encoded.
export function clampStereo(pcm: StereoPcm): void {
  const n = pcm.left.length;
  for (let i = 0; i < n; i += 1) {
    const l = pcm.left[i];
    const r = pcm.right[i];
    pcm.left[i] = l > 1 ? 1 : l < -1 ? -1 : l;
    pcm.right[i] = r > 1 ? 1 : r < -1 ? -1 : r;
  }
}

// Interleave-free planar layout AudioSample expects for f32-planar: the L block
// followed by the R block.
export function stereoToPlanar(pcm: StereoPcm, start = 0, count = pcm.left.length): Float32Array {
  const n = Math.max(0, Math.min(count, pcm.left.length - start));
  const out = new Float32Array(n * 2);
  out.set(pcm.left.subarray(start, start + n), 0);
  out.set(pcm.right.subarray(start, start + n), n);
  return out;
}

// ---------------------------------------------------------------------------
// Impure: decode + mix + feed (need real WebCodecs; exercised by the bench).
// ---------------------------------------------------------------------------

type MediabunnyModule = typeof import('mediabunny');
type MbInput = InstanceType<MediabunnyModule['Input']>;
type MbAudioSampleSource = InstanceType<MediabunnyModule['AudioSampleSource']>;

/** A source the mixer opens for one clip and releases after it. */
export interface AudioSourceLease {
  open: () => MbInput;
  release: () => void;
}

/** The Input of a plan item: one its caller keeps open, or one leased for the clip. */
export const openAudioInput = (input: MbInput | AudioSourceLease): MbInput =>
  'open' in input ? input.open() : input;

export const releaseAudioInput = (input: MbInput | AudioSourceLease): void => {
  if ('open' in input) input.release();
};

// One audio-bearing element on the output timeline: a base clip, an overlay, or a
// music-bed item. Stills contribute nothing (the master stays silent under them).
export interface AudioPlanItem {
  input: MbInput | AudioSourceLease;
  sourceStartSec: number;
  sourceEndSec: number;
  speed: number;
  /** A reversed or speed-ramped clip: its source clock replaces `speed`. */
  clock?: EditorClipTiming;
  outputStartSec: number;
  gain: number;
  audioFadeClock?: EditorAudioFadeClock;
  transitionFadeInSec?: number;
  transitionFadeOutSec?: number;
  fadeInSec: number;
  fadeOutSec: number;
  volumeKeyframes?: readonly NumericKeyframe[];
  keyframeOffsetSec?: number;
  groupVolumeKeyframes?: readonly NumericKeyframe[];
  groupKeyframeOffsetSec?: number;
}

export type PcmChunk = { offset: number; channels: Float32Array[]; sampleRate: number };

/** The decoded audio of [startSec, endSec) in order, each chunk at its frame offset in it. */
export async function* decodedChunks(
  mb: MediabunnyModule,
  input: MbInput,
  startSec: number,
  endSec: number,
  signal?: AbortSignal,
): AsyncGenerator<PcmChunk, void> {
  const track = await input.getPrimaryAudioTrack();
  if (!track) return;
  const sink = new mb.AudioSampleSink(track);
  let format: { sampleRate: number; channelCount: number } | undefined;
  // Decode history before a seek so AAC/Opus initialization does not silence the selected start.
  // ponytail: 250ms pre-roll covers current codecs; extend for codecs needing longer history.
  for await (const sample of sink.samples(startSec - 0.25, endSec)) {
    let chunk: PcmChunk;
    try {
      throwIfAborted(signal);
      if (
        format &&
        (sample.sampleRate !== format.sampleRate || sample.numberOfChannels !== format.channelCount)
      )
        throw new Error('Audio format changed within the selected source span.');
      const { sampleRate } = sample;
      const channelCount = Math.max(1, sample.numberOfChannels);
      const offset = Math.round((sample.timestamp - startSec) * sampleRate);
      const first = Math.max(0, -offset);
      const last = Math.min(
        sample.numberOfFrames,
        Math.round((endSec - startSec) * sampleRate) - offset,
      );
      const frames = last - first;
      if (frames <= 0) continue;
      const perChannel: Float32Array[] = [];
      for (let c = 0; c < channelCount; c += 1) {
        const dest = new Float32Array(frames);
        sample.copyTo(dest, {
          planeIndex: c,
          format: 'f32-planar',
          frameOffset: first,
          frameCount: frames,
        });
        perChannel.push(dest);
      }
      format = { sampleRate, channelCount };
      chunk = { offset: offset + first, channels: perChannel, sampleRate };
    } finally {
      sample.close();
    }
    // Handed over after the close: a reader can sit on a chunk for a whole mixing window.
    yield chunk;
  }
}

export async function decodeClipPcm(
  mb: MediabunnyModule,
  input: MbInput,
  startSec: number,
  endSec: number,
  signal?: AbortSignal,
): Promise<{ channels: Float32Array[]; sampleRate: number } | null> {
  const chunks: PcmChunk[] = [];
  for await (const chunk of decodedChunks(mb, input, startSec, endSec, signal)) chunks.push(chunk);
  if (chunks.length === 0) return null;
  const { sampleRate } = chunks[0];
  const channelCount = chunks[0].channels.length;
  const total = Math.max(0, Math.round((endSec - startSec) * sampleRate));
  const channels: Float32Array[] = Array.from(
    { length: channelCount },
    () => new Float32Array(total),
  );
  for (const chunk of chunks) {
    for (let c = 0; c < channelCount; c += 1) channels[c].set(chunk.channels[c], chunk.offset);
  }
  return { channels, sampleRate };
}

export const envelopeOf = (item: AudioPlanItem): EnvelopeOptions => ({
  gain: item.gain,
  audioFadeClock: item.audioFadeClock,
  transitionFadeInSec: item.transitionFadeInSec,
  transitionFadeOutSec: item.transitionFadeOutSec,
  fadeInSec: item.fadeInSec,
  fadeOutSec: item.fadeOutSec,
  groupVolumeKeyframes: item.groupVolumeKeyframes,
  groupKeyframeOffsetSec: item.groupKeyframeOffsetSec,
  ...(item.volumeKeyframes
    ? { volumeKeyframes: item.volumeKeyframes, keyframeOffsetSec: item.keyframeOffsetSec }
    : {}),
});

// Decode every planned element, resample + envelope each, and sum into one master
// 48 kHz stereo buffer covering the whole output. It holds everything at once, which suits
// a short composition; the timeline export mixes in windows (timelineAudioWindows.ts).
export async function mixdownTimelineAudio(
  mb: MediabunnyModule,
  plan: AudioPlanItem[],
  totalDurationSec: number,
  signal?: AbortSignal,
): Promise<StereoPcm> {
  const master = silentStereo(Math.round(Math.max(0, totalDurationSec) * AUDIO_SAMPLE_RATE));
  for (const item of plan) {
    const decoded = await decodeClipPcm(
      mb,
      openAudioInput(item.input),
      item.sourceStartSec,
      item.sourceEndSec,
      signal,
    ).finally(() => releaseAudioInput(item.input));
    if (!decoded) continue;
    const pcm = item.clock
      ? resampleRetimed(decoded.channels, decoded.sampleRate, item.sourceStartSec, item.clock)
      : resampleToStereo48k(decoded.channels, decoded.sampleRate, item.speed);
    applyEnvelope(pcm, envelopeOf(item));
    mixInto(master, pcm, item.outputStartSec * AUDIO_SAMPLE_RATE);
  }
  clampStereo(master);
  return master;
}

// Feed a mixed buffer to the encoder from output frame `startFrame`.
export async function feedMixdown(
  mb: MediabunnyModule,
  audioSource: MbAudioSampleSource,
  master: StereoPcm,
  signal?: AbortSignal,
  startFrame = 0,
  codec?: import('mediabunny').AudioCodec,
): Promise<void> {
  // WebKit can stamp every Opus packet with its input block's time. Feed one 20 ms packet per block.
  const chunkFrames = Math.round((codec === 'opus' ? 0.02 : 0.5) * AUDIO_SAMPLE_RATE);
  const total = master.left.length;
  if (total === 0) return;
  let offset = 0;
  while (offset < total) {
    throwIfAborted(signal);
    const frames = Math.min(chunkFrames, total - offset);
    const sample = new mb.AudioSample({
      data: stereoToPlanar(master, offset, frames),
      format: 'f32-planar',
      sampleRate: AUDIO_SAMPLE_RATE,
      numberOfChannels: AUDIO_CHANNELS,
      timestamp: (startFrame + offset) / AUDIO_SAMPLE_RATE,
    });
    try {
      await audioSource.add(sample);
    } finally {
      sample.close();
    }
    offset += frames;
  }
}
