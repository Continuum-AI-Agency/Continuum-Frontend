// The whole compositor run against a stand-in Mediabunny: which frames reach the encoder, from
// which source second, under which opacity, and where the sound lands. Pixels, codecs and the
// muxer are not exercised here; that is `videoeditor:motion:render:bench` on a real browser.

import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import type { ClipEffectSpec } from '../render/effectSpec';
import { AUDIO_SAMPLE_RATE } from './audioMix';
import {
  type ComposeTimelineOptions,
  renderTimeline,
  type TimelineNestedRenderGroup,
  type TimelineOverlayRenderItem,
  type TimelineRenderItem,
} from './composeTimeline';
import { type FakeSource, fakeMediabunny, sampleValue } from './fakeMediabunny.testkit';

let fake: ReturnType<typeof fakeMediabunny>;
beforeEach(() => {
  fake = fakeMediabunny();
  fake.install();
});
afterEach(() => fake.restore());

const stereo = { sampleRate: 48_000, channels: 2 };
/** Opacity 0 to 1 over the clip, so a frame's alpha reads off the clip's own clock. */
const ramp: ClipEffectSpec = {
  // Every V2 clip carries its transform.
  transform: { scale: 1, offsetX: 0, offsetY: 0, rotate: 0 },
  opacityStops: [
    { t: 0, value: 0, interpolation: 'linear' },
    { t: 1, value: 1, interpolation: 'linear' },
  ],
};
const dissolve = (durationSec: number) => ({ type: 'crossDissolve' as const, durationSec });

const video = (
  itemId: string,
  startSec: number | undefined,
  durationSec: number,
  over: Partial<TimelineRenderItem> & { fileSec?: number } = {},
): TimelineRenderItem => {
  const { fileSec = 60, ...item } = over;
  const trimStartSec = item.trimStartSec ?? 0;
  return {
    itemId,
    kind: 'video',
    blob: fake.addSource({ name: itemId, durationSec: fileSec, audio: stereo }),
    startSec,
    durationSec,
    trimStartSec,
    trimEndSec: trimStartSec + durationSec * (item.effects?.speed ?? 1),
    ...item,
  };
};
const gap = (startSec: number, durationSec: number): TimelineRenderItem => ({
  itemId: `gap-${startSec}`,
  kind: 'image',
  blob: fake.addSource({ name: 'background', durationSec: 0 }),
  startSec,
  durationSec,
  muteAudio: true,
});

const render = (items: TimelineRenderItem[], over: Partial<ComposeTimelineOptions> = {}) =>
  renderTimeline(fake.mb, { items, frameRate: 30, container: 'webm', ...over });

const frameAt = (sec: number) => {
  const frame = fake.log.frames[Math.round(sec * 30)];
  if (!frame) throw new Error(`no frame at ${sec}s`);
  return frame;
};
const sourcesAt = (sec: number) => frameAt(sec).layers.map((layer) => layer.source);
const expectGrid = (count: number, fps = 30) => {
  expect(fake.log.frames).toHaveLength(count);
  for (const [tick, frame] of fake.log.frames.entries()) {
    expect(frame.timestamp).toBe(tick / fps);
    expect(frame.duration).toBe(1 / fps);
  }
};
const masterAudio = () => {
  const last = fake.log.audio[fake.log.audio.length - 1];
  const out = new Float32Array(Math.round(last.timestamp * AUDIO_SAMPLE_RATE) + last.left.length);
  for (const { timestamp, left } of fake.log.audio)
    out.set(left, Math.round(timestamp * AUDIO_SAMPLE_RATE));
  return out;
};

describe('gaps and absolute placement', () => {
  it('shows the background through a leading gap, a middle gap and a tail', async () => {
    const result = await render([
      gap(0, 1),
      video('a', 1, 2),
      gap(3, 0.5),
      video('b', 3.5, 1, { trimStartSec: 7 }),
      gap(4.5, 1.5),
    ]);
    expect(result.durationSec).toBe(6);
    expectGrid(180);
    const cuts = [0, 1 - 1 / 30, 1, 3 - 1 / 30, 3, 3.5, 4.5 - 1 / 30, 4.5, 6 - 1 / 30];
    expect(cuts.map((sec) => sourcesAt(sec)[0])).toEqual([
      'background',
      'background',
      'a',
      'a',
      'background',
      'b',
      'b',
      'background',
      'background',
    ]);
    expect(frameAt(3.5).layers[0].sourceSec).toBe(7);
    expect(fake.log.readers.closed).toBe(fake.log.readers.opened);
  });

  it('starts each clip on its own absolute sample', async () => {
    await render([
      gap(0, 1.25),
      video('a', 1.25, 1, { trimStartSec: 2 }),
      gap(2.25, 0.4),
      video('b', 2.65, 1),
    ]);
    const master = masterAudio();
    expect(master).toHaveLength(3.65 * AUDIO_SAMPLE_RATE);
    const at = 1.25 * AUDIO_SAMPLE_RATE;
    expect(master.subarray(0, at).every((value) => value === 0)).toBe(true);
    expect(master[at + 5]).toBeCloseTo(sampleValue(2 * AUDIO_SAMPLE_RATE + 5, 0), 6);
    const second = Math.round(2.65 * AUDIO_SAMPLE_RATE);
    expect(master.subarray(second - 0.4 * AUDIO_SAMPLE_RATE, second).every((v) => v === 0)).toBe(
      true,
    );
    expect(master[second + 5]).toBeCloseTo(sampleValue(5, 0), 6);
  });

  it('holds the last frame of a slightly short file and leaves later clips in place', async () => {
    await render([video('short', 0, 2, { fileSec: 1.95 }), video('b', 2, 1)]);
    expectGrid(90);
    expect(frameAt(2 - 1 / 30).layers[0]).toMatchObject({ source: 'short', sourceSec: 1.949 });
    expect(frameAt(2).layers[0]).toMatchObject({ source: 'b', sourceSec: 0 });
    const master = masterAudio();
    expect(master[Math.round(1.96 * AUDIO_SAMPLE_RATE)]).toBe(0);
    expect(master[2 * AUDIO_SAMPLE_RATE + 5]).toBeCloseTo(sampleValue(5, 0), 6);
  });

  it('refuses a file that ends well before its clip, naming the clip', async () => {
    await expect(render([video('stub', 0, 2, { fileSec: 1.5 })])).rejects.toThrow(
      'Clip "stub" needs its source up to 2.000s, but the file ends at 1.500s.',
    );
    expect(fake.log.disposed).toEqual(['stub']);
    expect(fake.log.frames).toEqual([]);
  });

  it('refuses geometry it cannot draw before opening a source', async () => {
    await expect(render([video('a', 0, 2), video('b', 2.5, 1)])).rejects.toThrow('"b" starts at');
    await expect(render([video('a', 0, 2), video('b', 1.5, 1)])).rejects.toThrow('"b" starts at');
    await expect(render([video('a', 0, 2), video('b', undefined, 1)])).rejects.toThrow('or none');
    expect(fake.log.opened).toEqual([]);
  });
});

describe('one frame per tick', () => {
  for (const fps of [24, 25, 30_000 / 1001, 30, 60])
    it(`covers cuts, stills, gaps and a crossfade off the grid at ${fps.toFixed(2)} fps`, async () => {
      const result = await render(
        [
          video('a', 0, 2.517),
          gap(2.517, 0.733),
          video('b', 3.25, 1.23),
          video('c', 4.13, 2, { transition: dissolve(0.35) }),
          gap(6.13, 0.4),
        ],
        { frameRate: fps },
      );
      expect(result.durationSec).toBeCloseTo(6.53, 9);
      expectGrid(Math.ceil(6.53 * fps), fps);
    });

  it('samples each clip at the exact second its tick falls on', async () => {
    await render([video('a', 0, 2.517), video('b', 2.517, 2, { trimStartSec: 5 })]);
    // Tick 76 is the first inside b, 16.3 ms after it starts.
    expect(fake.log.frames[75].layers[0]).toMatchObject({ source: 'a', sourceSec: 2.5 });
    expect(fake.log.frames[76].layers[0].source).toBe('b');
    expect(fake.log.frames[76].layers[0].sourceSec).toBeCloseTo(5 + 76 / 30 - 2.517, 9);
  });

  it('keeps the source times of an on-grid clip exactly as the range loop computed them', async () => {
    await render([video('a', 0, 2, { trimStartSec: 1.37, effects: { speed: 1.5 } })]);
    expect(fake.log.requested[0].times).toEqual(
      Array.from({ length: 60 }, (_, frame) => 1.37 + frame * (1 / 30) * 1.5),
    );
  });

  it('starts a layer whose rounded start is a hair after its tick on that tick', async () => {
    await render([video('a', 0, 8)], {
      overlays: [
        {
          itemId: 'inset',
          kind: 'image',
          blob: fake.addSource({ name: 'inset', durationSec: 0 }),
          startSec: 6.666667,
          durationSec: 0.066667,
          effects: ramp,
        },
      ],
    });
    const shown = fake.log.frames.flatMap((frame, tick) =>
      frame.layers.some((layer) => layer.source === 'inset') ? [tick] : [],
    );
    // Two frames, not three: a layer under 0.1 s keeps its authored length.
    expect(shown).toEqual([200, 201]);
    expect(fake.log.frames[200].layers[1].alpha).toBe(0);
  });
});

describe('short video layers', () => {
  it('keep their authored length under 0.1 s', async () => {
    await render([video('a', 0, 2)], {
      overlays: [
        {
          itemId: 'flash',
          kind: 'video',
          blob: fake.addSource({ name: 'flash', durationSec: 5 }),
          startSec: 1,
          durationSec: 2 / 30,
          trimStartSec: 0,
          trimEndSec: 2 / 30,
          muteAudio: true,
        },
      ],
    });
    const shown = fake.log.frames.flatMap((frame, tick) =>
      frame.layers.some((layer) => layer.source === 'flash') ? [tick] : [],
    );
    expect(shown).toEqual([30, 31]);
  });
});

describe('clip clocks', () => {
  it('runs a keyed clip smoothly across both of its crossfades', async () => {
    await render([
      video('a', 0, 2),
      video('b', 1.5, 4, { effects: ramp, transition: dissolve(0.5) }),
      video('c', 5, 2, { transition: dissolve(0.5) }),
    ]);
    for (const [tick, frame] of fake.log.frames.entries()) {
      const layer = frame.layers.find(({ source }) => source === 'b');
      const local = tick / 30 - 1.5;
      if (local < -1e-9 || local >= 4 - 1e-9) {
        expect(layer).toBeUndefined();
        continue;
      }
      // Coming in, the dissolve multiplies the clip's own opacity.
      const dissolveIn = Math.min(1, local / 0.5);
      expect(layer?.alpha).toBeCloseTo((local / 4) * dissolveIn, 9);
      expect(layer?.sourceSec).toBeCloseTo(local, 9);
    }
  });

  it('keeps a reversed clip on its own clock through a crossfade', async () => {
    await render([
      video('a', 0, 2),
      video('r', 1.5, 2, { trimStartSec: 3, reverse: true, transition: dissolve(0.5) }),
    ]);
    const seen = fake.log.frames.flatMap((frame) =>
      frame.layers.filter(({ source }) => source === 'r').map(({ sourceSec }) => sourceSec),
    );
    expect(seen).toHaveLength(60);
    for (const [index, sourceSec] of seen.entries())
      expect(sourceSec).toBeCloseTo(Math.min(5 - index / 30, 4.999), 9);
  });
});

describe('snapshots', () => {
  it('draws exactly the layers of the exported frame', async () => {
    const items = () => [
      gap(0, 0.517),
      video('a', 0.517, 2, { effects: ramp }),
      video('b', 2.017, 2, { effects: ramp, transition: dissolve(0.5) }),
      gap(4.017, 1),
    ];
    await render(items());
    const exported = fake.log.frames;
    for (const sec of [
      0, 0.5, 0.52, 0.55, 2, 2.0167, 2.034, 2.3, 2.5, 2.52, 2.55, 4, 4.03, 5.016,
    ]) {
      fake.restore();
      fake = fakeMediabunny();
      fake.install();
      await render(items(), { frameTimeSec: sec });
      expect(fake.log.frames).toEqual([]);
      expect(fake.log.snapshots).toEqual([exported[Math.floor(sec * 30 + 1e-6)].layers]);
    }
  });
});

describe('packed callers without start times', () => {
  it('still follow the source cadence and pack clips end to end', async () => {
    const result = await render([video('a', undefined, 1), video('b', undefined, 0.5)], {
      frameRate: undefined,
    });
    expect(result.durationSec).toBe(1.5);
    expect(fake.log.frames).toHaveLength(45);
    expect(fake.log.frames[30]).toMatchObject({ timestamp: 1, layers: [{ source: 'b' }] });
    expect(fake.log.requested).toEqual([]);
  });

  it('no longer add a frame to a still', async () => {
    await render([{ ...gap(0, 4), startSec: undefined }], { frameRate: undefined });
    expect(fake.log.frames).toHaveLength(120);
  });
});

describe('failures and cancellation', () => {
  it('names the clip that needs WebGPU before opening any source', async () => {
    const effects = ['vhs', 'vignette'].map((effectId) => ({
      effectId: effectId as 'vhs',
      enabled: true,
      parameters: { amount: 0.5 },
      keyframes: [],
    }));
    await expect(
      render([
        video('a', 0, 1),
        video('stacked', 1, 1, { effects: { shaderStack: { version: 1, effects } } }),
      ]),
    ).rejects.toThrow('"stacked" (vhs, vignette)');
    expect(fake.log.opened).toEqual([]);
  });

  it('stops inside a gap, cancels the output and closes every source', async () => {
    const controller = new AbortController();
    await expect(
      render([video('a', 0, 1), gap(1, 5), video('b', 6, 1)], {
        signal: controller.signal,
        onProgress: ({ progress }) => {
          if (progress > 0.4) controller.abort();
        },
      }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(fake.log.frames.length).toBeGreaterThan(30);
    expect(fake.log.frames.length).toBeLessThan(180);
    expect(fake.log).toMatchObject({ canceled: 1, finalized: 0 });
    // Each file is open twice: for the picture and for the sound.
    expect(fake.log.disposed.sort()).toEqual(['a', 'a', 'b', 'b']);
    expect(fake.log.readers.closed).toBe(fake.log.readers.opened);
  });

  it('reports how its frames reached the encoder', async () => {
    const result = await render([video('a', 0, 0.5)]);
    expect(result.color).toEqual({ path: 'rgb', reason: 'WebGL2 is unavailable' });
  });
});

describe('media held through a long render', () => {
  const idle = { held: 0 };
  const nothingHeld = {
    inputs: idle,
    decodedInputs: idle,
    stills: idle,
    decoders: idle,
    decodedSamples: idle,
    encoderSamples: idle,
  };
  const still = (name: string, broken?: 'still') =>
    fake.addSource({ name, durationSec: 0, ...(broken ? { broken } : {}) });
  const layer = (
    itemId: string,
    startSec: number,
    kind: 'video' | 'image',
    broken?: FakeSource['broken'],
  ): TimelineOverlayRenderItem => ({
    itemId,
    kind,
    blob: fake.addSource({ name: itemId, durationSec: 5, audio: stereo, broken }),
    startSec,
    durationSec: 1,
    trimStartSec: 0,
    trimEndSec: 1,
  });
  const nested = (
    itemId: string,
    startSec: number,
    overlays: TimelineOverlayRenderItem[],
  ): TimelineNestedRenderGroup => ({
    itemId,
    startSec,
    durationSec: 1,
    sourceInSec: 0,
    playbackRate: 1,
    childDurationSec: 1,
    width: 32,
    height: 18,
    overlays,
    captionCues: [],
  });
  const bed = (itemId: string, broken?: FakeSource['broken']) => ({
    itemId,
    blob: fake.addSource({ name: itemId, durationSec: 5, audio: stereo, broken }),
    startSec: 0,
  });
  const seconds = (count: number) => Array.from({ length: count }, (_, sec) => sec);

  it('decodes a slideshow one still at a time', async () => {
    await render(
      seconds(24).map((sec) => gap(sec, 1)),
      { frameRate: 5 },
    );
    expect(fake.media.stills).toMatchObject({ held: 0, peak: 1 });
  });

  it('holds packets for only the sources on screen and the one being heard', async () => {
    await render(
      seconds(24).map((n) =>
        video(`clip-${n}`, n * 0.6, 1, n ? { transition: dissolve(0.4) } : {}),
      ),
      { frameRate: 5 },
    );
    // Two clips of a dissolve, and the clip the sound is reading.
    expect(fake.media.decodedInputs).toMatchObject({ held: 0, peak: 3 });
    expect(fake.media.inputs.held).toBe(0);
    expect(fake.media.inputs.peak).toBeLessThanOrEqual(25);
  });

  it('lets go of overlay and nested media once they leave the screen', async () => {
    await render([gap(0, 24)], {
      frameRate: 5,
      overlays: seconds(24).map((sec) => layer(`over-${sec}`, sec, sec % 2 ? 'video' : 'image')),
      groups: seconds(24).map((sec) =>
        nested(`group-${sec}`, sec, [
          layer(`child-still-${sec}`, 0, 'image'),
          layer(`child-video-${sec}`, 0, 'video'),
        ]),
      ),
    });
    expect(fake.media).toMatchObject(nothingHeld);
    // Pictures: the background, one overlay and one nested child. Videos: one overlay, one child
    // and the overlay the sound is reading.
    expect(fake.media.stills.peak).toBe(3);
    expect(fake.media.decodedInputs.peak).toBe(3);
    // The output frame, the colour converter's canvas and the one nested group on screen.
    expect(fake.media.surfaces.peak).toBe(3);
  });

  it('ends every scrubbed frame with nothing held, cancelled or not', async () => {
    const controller = () => {
      const scrub = new AbortController();
      let opens = 0;
      fake.hooks.onOpen = () => {
        opens += 1;
        if (opens === 4) scrub.abort();
      };
      return scrub.signal;
    };
    for (const n of seconds(30)) {
      const cancelled = n % 3 === 2;
      const signal = cancelled ? controller() : undefined;
      const frame = render([video('a', 0, 2), gap(2, 1)], {
        frameTimeSec: (n % 6) * 0.5,
        overlays: [layer('over', 0, 'video'), layer('later', 1, 'image')],
        groups: [nested('group', 0, [layer('child', 0, 'video'), layer('art', 0, 'image')])],
        signal,
      });
      if (cancelled) await expect(frame).rejects.toMatchObject({ name: 'AbortError' });
      else await frame;
      fake.hooks.onOpen = undefined;
      expect(fake.media).toMatchObject(nothingHeld);
    }
    expect(fake.log.snapshots).toHaveLength(20);
    expect(fake.log.canceled).toBe(30);
  });

  const broken: [string, () => Promise<unknown>][] = [
    [
      'a clip with no picture',
      () =>
        render([
          video('a', 0, 1),
          {
            ...video('b', 1, 1),
            blob: fake.addSource({ name: 'b', durationSec: 9, broken: 'track' }),
          },
        ]),
    ],
    [
      'a clip whose size cannot be read',
      () =>
        render([
          {
            ...video('a', 0, 1),
            blob: fake.addSource({ name: 'a', durationSec: 9, broken: 'dimensions' }),
          },
        ]),
    ],
    ['a clip trimmed to nothing', () => render([video('a', undefined, 0)])],
    [
      'an undecodable still',
      () => render([gap(0, 1), { ...gap(1, 1), blob: still('bad', 'still') }]),
    ],
    [
      'the third overlay',
      () =>
        render([video('a', 0, 1)], {
          overlays: [
            layer('one', 0, 'image'),
            layer('two', 0, 'video'),
            layer('three', 0, 'video', 'duration'),
          ],
        }),
    ],
    [
      'a layer of the second nested group',
      () =>
        render([video('a', 0, 1)], {
          groups: [
            nested('g1', 0, [layer('g1-video', 0, 'video')]),
            nested('g2', 0, [layer('g2-video', 0, 'video'), layer('g2-bad', 0, 'image', 'still')]),
          ],
        }),
    ],
    [
      'a music bed',
      () => render([video('a', 0, 1)], { audioTracks: [bed('ok'), bed('bad', 'duration')] }),
    ],
  ];
  for (const [name, run] of broken)
    it(`releases everything already open when ${name} fails to open`, async () => {
      await expect(run()).rejects.toThrow();
      expect(fake.media).toMatchObject(nothingHeld);
    });

  it('stops opening sources once cancelled', async () => {
    const controller = new AbortController();
    fake.hooks.onOpen = (name) => {
      if (name === 'clip-2') controller.abort();
    };
    await expect(
      render(
        seconds(10).map((n) => video(`clip-${n}`, n, 1)),
        { signal: controller.signal },
      ),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(fake.log.opened).toEqual(['clip-0', 'clip-1', 'clip-2']);
    expect(fake.media).toMatchObject(nothingHeld);
  });

  it('closes overlay and nested decoders when cancelled between frames', async () => {
    const controller = new AbortController();
    let open = 0;
    await expect(
      render([video('a', 0, 4)], {
        frameRate: 5,
        overlays: [layer('over', 0, 'video')],
        groups: [nested('group', 0, [layer('child', 0, 'video'), layer('art', 0, 'image')])],
        signal: controller.signal,
        onProgress: () => {
          open = fake.media.decoders.held;
          controller.abort();
        },
      }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    // The clip, the overlay, the nested child and the sound were all mid-decode.
    expect(open).toBe(4);
    expect(fake.media).toMatchObject(nothingHeld);
  });

  it('releases every source and sample when the audio encoder fails mid-mix', async () => {
    fake.hooks.failAudioEncodeAt = 3;
    await expect(
      render([video('a', 0, 60)], { frameRate: 30, audioTracks: [bed('music')] }),
    ).rejects.toThrow('Audio encoder failed');
    // The picture stops too, instead of drawing all 1800 frames of a video nobody will get.
    expect(fake.log.frames.length).toBeLessThan(1800);
    expect(fake.media).toMatchObject(nothingHeld);
    expect(fake.log).toMatchObject({ canceled: 1, finalized: 0 });
  });

  it('mixes the sound while the picture is drawn', async () => {
    let drawnWhenSoundOpened = -1;
    fake.hooks.onOpen = () => {
      drawnWhenSoundOpened = fake.log.frames.length;
    };
    await render([video('a', 0, 12)], { frameRate: 5 });
    // The last file opened is the sound's own; it does not wait for the 60 frames.
    expect(fake.log.opened).toEqual(['a', 'a']);
    expect(drawnWhenSoundOpened).toBeLessThan(60);
  });
});