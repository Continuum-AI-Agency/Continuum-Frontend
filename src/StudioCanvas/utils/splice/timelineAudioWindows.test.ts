import { describe, expect, it } from 'bun:test';
import { AUDIO_SAMPLE_RATE, type AudioPlanItem, mixdownTimelineAudio } from './audioMix';
import { fakeMediabunny } from './fakeMediabunny.testkit';
import { feedTimelineAudio, mixTimelineAudioWindows } from './timelineAudioWindows';

const setup = () => {
  const fake = fakeMediabunny();
  const input = (
    name: string,
    durationSec: number,
    audio?: { sampleRate: number; channels: number; chunkFrames?: number },
  ) =>
    new fake.mb.Input({
      source: new fake.mb.BlobSource(fake.addSource({ name, durationSec, audio })),
      formats: [],
    });
  return { ...fake, input };
};

const item = (input: AudioPlanItem['input'], over: Partial<AudioPlanItem>): AudioPlanItem => ({
  input,
  sourceStartSec: 0,
  sourceEndSec: 1,
  speed: 1,
  outputStartSec: 0,
  gain: 1,
  fadeInSec: 0,
  fadeOutSec: 0,
  ...over,
});

const linear = (...stops: [timeSec: number, value: number][]) =>
  stops.map(([timeSec, value]) => ({ timeSec, value, interpolation: 'linear' as const }));

async function windowed(
  mb: typeof import('mediabunny'),
  plan: AudioPlanItem[],
  totalSec: number,
  windowSec: number,
) {
  const left = new Float32Array(Math.round(totalSec * AUDIO_SAMPLE_RATE));
  const right = new Float32Array(left.length);
  for await (const { startFrame, pcm } of mixTimelineAudioWindows(
    mb,
    plan,
    totalSec,
    undefined,
    windowSec,
  )) {
    left.set(pcm.left, startFrame);
    right.set(pcm.right, startFrame);
  }
  return { left, right };
}

describe('mixTimelineAudioWindows', () => {
  const stereo = { sampleRate: 48_000, channels: 2 };
  const cases: [string, (t: ReturnType<typeof setup>) => AudioPlanItem[]][] = [
    ['one clip', (t) => [item(t.input('a', 3, stereo), { sourceEndSec: 3 })]],
    [
      'overlapping clips with fades, a trim and a mono 44.1 kHz source',
      (t) => [
        item(t.input('a', 4, stereo), { sourceStartSec: 0.7, sourceEndSec: 2.9, fadeOutSec: 0.4 }),
        item(t.input('b', 4, { sampleRate: 44_100, channels: 1, chunkFrames: 1001 }), {
          sourceStartSec: 1.013,
          sourceEndSec: 3.2,
          outputStartSec: 1.8,
          fadeInSec: 0.4,
          gain: 2.5,
        }),
      ],
    ],
    [
      'fast and slow clips',
      (t) => [
        item(t.input('a', 6, stereo), { sourceEndSec: 5.5, speed: 2.3 }),
        item(t.input('b', 2, { sampleRate: 22_050, channels: 2 }), {
          sourceEndSec: 1.4,
          speed: 0.6,
          outputStartSec: 0.333333,
        }),
      ],
    ],
    [
      'keyed, group-keyed and retained-fade envelopes',
      (t) => [
        item(t.input('a', 4, stereo), {
          sourceEndSec: 3.6,
          outputStartSec: 0.21,
          volumeKeyframes: linear([0, 0.2], [1.5, 1], [3, 0.1]),
          keyframeOffsetSec: 0.25,
          groupVolumeKeyframes: linear([0, 1], [2, 0.5]),
          groupKeyframeOffsetSec: 0.1,
          fadeInSec: 2,
          fadeOutSec: 1,
          audioFadeClock: { offsetSec: 0.5, durationSec: 5 },
          transitionFadeInSec: 0.3,
          transitionFadeOutSec: 0.7,
        }),
      ],
    ],
    [
      'a reversed clip and a ramp with a freeze',
      (t) => [
        item(t.input('a', 3, stereo), {
          sourceEndSec: 2,
          clock: { durationSec: 2, sourceInSec: 0, playbackRate: 1, reverse: true },
          fadeInSec: 0.2,
        }),
        item(t.input('b', 3, stereo), {
          sourceEndSec: 2,
          outputStartSec: 0.9,
          clock: {
            durationSec: 3,
            timeRemap: linear([0, 0], [1, 1], [2, 1], [3, 2]).map(({ timeSec, value }) => ({
              timeSec,
              sourceSec: value,
              interpolation: 'linear' as const,
            })),
          },
        }),
      ],
    ],
    [
      'a source shorter than its clip, and one with no audio',
      (t) => [
        item(t.input('a', 1.95, stereo), { sourceEndSec: 2, fadeOutSec: 0.5 }),
        item(t.input('silent', 3), { sourceEndSec: 3 }),
        item(t.input('b', 3, stereo), { sourceEndSec: 1, outputStartSec: 2 }),
      ],
    ],
  ];

  for (const [name, plan] of cases)
    for (const windowSec of [0.1107, 1.5])
      it(`equals the whole-buffer mix sample for sample: ${name}, ${windowSec} s windows`, async () => {
        const reference = setup();
        const whole = await mixdownTimelineAudio(reference.mb, plan(reference), 4.2);
        const t = setup();
        const mixed = await windowed(t.mb, plan(t), 4.2, windowSec);
        expect(whole.left.some((value) => value !== 0)).toBe(true);
        expect(mixed.left.findIndex((value, i) => value !== whole.left[i])).toBe(-1);
        expect(mixed.right.findIndex((value, i) => value !== whole.right[i])).toBe(-1);
        expect(t.log.readers.closed).toBe(t.log.readers.opened);
      });

  it('reads a long bed as it plays instead of all at once', async () => {
    const t = setup();
    const bed = item(t.input('bed', 60, stereo), { sourceEndSec: 60 });
    const seen: number[] = [];
    for await (const { startFrame, pcm } of mixTimelineAudioWindows(t.mb, [bed], 60))
      seen.push((t.log.audioRead.get('bed') ?? 0) - startFrame - pcm.left.length);
    expect(seen).toHaveLength(12);
    // Never more than two decoder chunks past the window being mixed.
    expect(Math.max(...seen)).toBeLessThanOrEqual(2048);
    expect(t.log.readers).toEqual({ opened: 1, closed: 1 });
  });

  it('opens a clip only when its first window comes', async () => {
    const t = setup();
    const late = item(t.input('late', 5, stereo), { sourceEndSec: 1, outputStartSec: 12 });
    const opened: number[] = [];
    for await (const _ of mixTimelineAudioWindows(t.mb, [late], 15))
      opened.push(t.log.readers.opened);
    expect(opened).toEqual([0, 0, 1]);
  });

  it('closes every decoder when the render is cancelled between windows', async () => {
    const t = setup();
    const controller = new AbortController();
    const plan = [
      item(t.input('a', 20, stereo), { sourceEndSec: 20 }),
      item(t.input('b', 20, stereo), { sourceEndSec: 20 }),
    ];
    const run = async () => {
      for await (const _ of mixTimelineAudioWindows(t.mb, plan, 20, controller.signal))
        controller.abort();
    };
    await expect(run()).rejects.toMatchObject({ name: 'AbortError' });
    expect(t.log.readers).toEqual({ opened: 2, closed: 2 });
  });
});

describe('audio held while mixing', () => {
  const stereo = { sampleRate: 48_000, channels: 2 };

  it('decodes a long reversed clip a window at a time', async () => {
    const t = setup();
    const clip = item(t.input('reversed', 60, stereo), {
      sourceEndSec: 60,
      clock: { durationSec: 60, sourceInSec: 0, playbackRate: 1, reverse: true },
    });
    const copied: number[] = [];
    let before = 0;
    for await (const _ of mixTimelineAudioWindows(t.mb, [clip], 60)) {
      copied.push(t.log.audioCopied - before);
      before = t.log.audioCopied;
    }
    expect(copied).toHaveLength(12);
    // The 5 s on screen, widened to whole seconds on both sides.
    expect(Math.max(...copied)).toBeLessThanOrEqual(7 * AUDIO_SAMPLE_RATE);
    expect(t.media.decoders.held).toBe(0);
  });

  it('keeps no decoder sample open between reads, however many tracks play', async () => {
    const t = setup();
    const plan = Array.from({ length: 8 }, (_, n) =>
      item(t.input(`bed-${n}`, 12, stereo), { sourceEndSec: 12 }),
    );
    for await (const _ of mixTimelineAudioWindows(t.mb, plan, 12))
      expect(t.media.decodedSamples.held).toBe(0);
    expect(t.media.decodedSamples.peak).toBe(1);
  });
});

describe('feedTimelineAudio', () => {
  it('hands WebKit one Opus packet per timestamp including a short tail', async () => {
    const t = setup();
    const source = new t.mb.AudioSampleSource({ codec: 'opus', bitrate: 1 });
    await feedTimelineAudio(t.mb, source, [], 0.05, undefined, 'opus');
    expect(t.log.audio.map(({ timestamp, left }) => [timestamp, left.length])).toEqual([
      [0, 960],
      [0.02, 960],
      [0.04, 480],
    ]);
  });

  it('hands the encoder one unbroken track, silent where nothing plays', async () => {
    const t = setup();
    const source = new t.mb.AudioSampleSource({ codec: 'opus', bitrate: 1 });
    await feedTimelineAudio(t.mb, source, [], 11.25);
    let next = 0;
    for (const { timestamp, left } of t.log.audio) {
      expect(Math.round(timestamp * AUDIO_SAMPLE_RATE)).toBe(next);
      expect(left.every((value) => value === 0)).toBe(true);
      next += left.length;
    }
    expect(next).toBe(11.25 * AUDIO_SAMPLE_RATE);
  });
});
