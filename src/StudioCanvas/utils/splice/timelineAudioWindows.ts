import { throwIfAborted } from './appendRange';
import {
  AUDIO_SAMPLE_RATE,
  type AudioPlanItem,
  applyEnvelope,
  clampStereo,
  decodeClipPcm,
  decodedChunks,
  envelopeOf,
  feedMixdown,
  mixInto,
  openAudioInput,
  type PcmChunk,
  releaseAudioInput,
  resampledFrameCount,
  resampledSourcePos,
  resampleToStereo48k,
  retimedResampler,
  type StereoPcm,
  silentStereo,
} from './audioMix';

// The timeline's audio, mixed a few seconds at a time. The whole-buffer mixdown holds the
// master plus every decoded clip, so its memory grows with the edit; here each live clip reads
// one forward decoder and only the current window's samples stay. The samples are the ones
// `mixdownTimelineAudio` computes: same positions, same envelope, same order of addition.

type MediabunnyModule = typeof import('mediabunny');
type MbAudioSampleSource = InstanceType<MediabunnyModule['AudioSampleSource']>;

export const AUDIO_WINDOW_SEC = 5;

type Voice = {
  /** Add this clip's part of the window that starts at output frame `startFrame`. */
  mix: (window: StereoPcm, startFrame: number) => Promise<void>;
  close: () => Promise<void>;
};

/** A clip's source samples read once, front to back, keeping only what is still needed. */
function sourceReader(chunks: AsyncGenerator<PcmChunk, void>) {
  let held: PcmChunk[] = [];
  let first: PcmChunk | undefined;
  let ended = false;
  const pull = async () => {
    const { value, done } = await chunks.next();
    if (done || !value) {
      ended = true;
      return;
    }
    first ??= value;
    held.push(value);
  };
  return {
    /** The first decoded chunk, which names the format; undefined when there is no audio. */
    async format(): Promise<PcmChunk | undefined> {
      if (!first && !ended) await pull();
      return first;
    },
    async read(from: number, to: number): Promise<Float32Array[]> {
      // One chunk past the end: neighbouring chunks can overlap by a rounded sample, and the
      // later one wins, exactly as when the whole clip is assembled at once.
      while (!ended && (held[held.length - 1]?.offset ?? -1) < to) await pull();
      held = held.filter((chunk) => chunk.offset + chunk.channels[0].length > from);
      return Array.from({ length: first?.channels.length ?? 0 }, (_, channel) => {
        const out = new Float32Array(Math.max(0, to - from));
        for (const chunk of held) {
          const skip = Math.max(0, from - chunk.offset);
          const at = chunk.offset + skip - from;
          if (at < out.length)
            out.set(chunk.channels[channel].subarray(skip, skip + out.length - at), at);
        }
        return out;
      });
    },
    close: async () => {
      held = [];
      await chunks.return();
    },
  };
}

function openVoice(mb: MediabunnyModule, item: AudioPlanItem, signal?: AbortSignal): Voice {
  const outputStart = Math.round(item.outputStartSec * AUDIO_SAMPLE_RATE);
  const envelope = envelopeOf(item);
  let reader: ReturnType<typeof sourceReader> | undefined;
  const retimed = item.clock && retimedResampler(item.clock, item.sourceStartSec);
  let finished = false;

  const close = async () => {
    finished = true;
    const active = reader;
    reader = undefined;
    try {
      await active?.close();
    } finally {
      releaseAudioInput(item.input);
    }
  };

  /** A reversed or ramped clip jumps around its source: decode the stretch this window plays. */
  const mixRetimed = async (
    window: StereoPcm,
    startFrame: number,
    resampler: ReturnType<typeof retimedResampler>,
  ) => {
    const { clipFrames } = resampler;
    const from = Math.max(0, startFrame - outputStart);
    const to = Math.min(clipFrames, startFrame + window.left.length - outputStart);
    if (to > from) {
      const spanSec = item.sourceEndSec - item.sourceStartSec;
      const sourceSecs = resampler.sourceSecs(from, to);
      let lowSec = spanSec;
      let highSec = 0;
      for (const sec of sourceSecs) {
        lowSec = Math.min(lowSec, sec);
        highSec = Math.max(highSec, sec);
      }
      // Whole seconds into the span are whole frames at any sample rate, so every stretch lands
      // on the frames the full span would. The margin keeps the last frame's neighbour.
      const firstSec = Math.floor(Math.max(0, lowSec));
      const lastSec = Math.min(spanSec, Math.ceil(highSec + 0.01));
      const decoded = await decodeClipPcm(
        mb,
        openAudioInput(item.input),
        item.sourceStartSec + firstSec,
        item.sourceStartSec + lastSec,
        signal,
      );
      // A stretch with no sound still runs the freeze gate.
      const { channels, sampleRate } = decoded ?? { channels: [], sampleRate: AUDIO_SAMPLE_RATE };
      const pcm = resampler.render(
        channels,
        sampleRate,
        {
          from,
          to,
          sourceFrames: Math.max(0, Math.round(spanSec * sampleRate)),
          sourceOffset: firstSec * sampleRate,
        },
        sourceSecs,
      );
      applyEnvelope(pcm, envelope, { fromFrame: from, clipFrames });
      mixInto(window, pcm, outputStart + from - startFrame);
    }
    if (startFrame + window.left.length - outputStart >= clipFrames) await close();
  };

  const mixForward = async (window: StereoPcm, startFrame: number) => {
    reader ??= sourceReader(
      decodedChunks(mb, openAudioInput(item.input), item.sourceStartSec, item.sourceEndSec, signal),
    );
    const format = await reader.format();
    if (!format) return close();
    const { sampleRate } = format;
    const spanSec = item.sourceEndSec - item.sourceStartSec;
    const sourceFrames = Math.max(0, Math.round(spanSec * sampleRate));
    const clipFrames = resampledFrameCount(sourceFrames, sampleRate, item.speed);
    const from = Math.max(0, startFrame - outputStart);
    const to = Math.min(clipFrames, startFrame + window.left.length - outputStart);
    if (to > from) {
      const sourceOffset = Math.floor(resampledSourcePos(from, sampleRate, item.speed));
      const lastPos = Math.floor(resampledSourcePos(to - 1, sampleRate, item.speed));
      const channels = await reader.read(sourceOffset, Math.min(sourceFrames, lastPos + 2));
      const pcm = resampleToStereo48k(channels, sampleRate, item.speed, {
        from,
        to,
        sourceFrames,
        sourceOffset,
      });
      applyEnvelope(pcm, envelope, { fromFrame: from, clipFrames });
      mixInto(window, pcm, outputStart + from - startFrame);
    }
    if (startFrame + window.left.length - outputStart >= clipFrames) await close();
  };

  return {
    async mix(window, startFrame) {
      if (finished || startFrame + window.left.length <= outputStart) return;
      await (retimed ? mixRetimed(window, startFrame, retimed) : mixForward(window, startFrame));
    },
    close,
  };
}

/** The mixed timeline in order, one window at a time. Closes its decoders however it ends. */
export async function* mixTimelineAudioWindows(
  mb: MediabunnyModule,
  plan: AudioPlanItem[],
  totalDurationSec: number,
  signal?: AbortSignal,
  windowSec = AUDIO_WINDOW_SEC,
): AsyncGenerator<{ startFrame: number; pcm: StereoPcm }, void> {
  const totalFrames = Math.round(Math.max(0, totalDurationSec) * AUDIO_SAMPLE_RATE);
  const windowFrames = Math.max(1, Math.round(windowSec * AUDIO_SAMPLE_RATE));
  const voices = plan.map((item) => openVoice(mb, item, signal));
  try {
    for (let startFrame = 0; startFrame < totalFrames; startFrame += windowFrames) {
      throwIfAborted(signal);
      const pcm = silentStereo(Math.min(windowFrames, totalFrames - startFrame));
      for (const voice of voices) await voice.mix(pcm, startFrame);
      clampStereo(pcm);
      yield { startFrame, pcm };
    }
  } finally {
    // Settled, not all: one decoder that fails to close must not leave the others unawaited, nor
    // hide why the mix stopped.
    await Promise.allSettled(voices.map((voice) => voice.close()));
  }
}

/** Mix the timeline's audio and hand it to the encoder, never holding more than a window. */
export async function feedTimelineAudio(
  mb: MediabunnyModule,
  audioSource: MbAudioSampleSource,
  plan: AudioPlanItem[],
  totalDurationSec: number,
  signal?: AbortSignal,
  codec?: import('mediabunny').AudioCodec,
): Promise<void> {
  for await (const { startFrame, pcm } of mixTimelineAudioWindows(
    mb,
    plan,
    totalDurationSec,
    signal,
  ))
    await feedMixdown(mb, audioSource, pcm, signal, startFrame, codec);
}
