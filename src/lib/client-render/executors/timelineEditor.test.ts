import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import {
  createEditorProjectV2,
  editorProjectV2Schema,
  editorTextClipSchema,
  numericKeysForProperty,
  parentPositionDelta,
  retainParentMotionForEdit,
  sampleNumericTrack,
} from '@continuum/contracts';
import {
  clipEffectsToCss,
  effectsAt,
  opacityFor,
  resolveTransformAt,
} from '@/StudioCanvas/utils/render/effectSpec';
import { findActiveCues } from '@/StudioCanvas/utils/splice/captionCues';
import {
  assertSupportedTimelineEditorExport,
  buildTimelineEditorRenderPlan,
  clipEffectSpecFromEditorClip,
  textCueFor,
} from './timelineEditor';

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe('clipEffectSpecFromEditorClip', () => {
  it('keeps signed nonuniform geometry and tilt when only opacity animates', () => {
    const spec = clipEffectSpecFromEditorClip({
      timelineStartSec: 0,
      durationSec: 2,
      transform: {
        position: { x: 0.6, y: 0.4 },
        scaleX: -1.5,
        scaleY: 0.75,
        rotationDeg: 10,
        rotateXDeg: 20,
        rotateYDeg: -5,
        perspective: 2,
        opacity: 0.8,
      },
      keyframes: [0, 2].map((timeSec) => ({
        property: 'transform.opacity',
        timeSec,
        value: timeSec / 2,
        interpolation: 'linear' as const,
      })),
    });
    expect(spec.keyframes).toBeUndefined();
    expect(resolveTransformAt(spec, 0.5)).toMatchObject({
      scaleX: -1.5,
      scaleY: 0.75,
      rotate: 10,
      rotateX: 20,
      rotateY: -5,
      perspective: 2,
    });
    expect(clipEffectsToCss(spec, 0.5).transform).toContain('scale(-1.5, 0.75)');
  });

  it('does not flip signed animated scale a second time', () => {
    const spec = clipEffectSpecFromEditorClip({
      timelineStartSec: 0,
      durationSec: 2,
      transform: {
        position: { x: 0.5, y: 0.5 },
        scaleX: -1,
        scaleY: 0.5,
        rotationDeg: 0,
        opacity: 1,
      },
      keyframes: [0, 2].map((timeSec) => ({
        property: 'transform.scaleX',
        timeSec,
        value: -1 - timeSec / 2,
        interpolation: 'linear' as const,
      })),
    });
    expect(clipEffectsToCss(spec, 0.5).transform).toContain('scale(-1.5, 0.5)');
  });

  it('maps transform.opacity keys onto sampled opacityStops', () => {
    const spec = clipEffectSpecFromEditorClip({
      timelineStartSec: 0,
      durationSec: 2,
      transform: {
        position: { x: 0.5, y: 0.5 },
        scaleX: 1,
        scaleY: 1,
        rotationDeg: 0,
        opacity: 1,
      },
      keyframes: [
        {
          property: 'transform.opacity',
          timeSec: 0,
          value: 0,
          interpolation: 'linear',
        },
        {
          property: 'transform.opacity',
          timeSec: 2,
          value: 1,
          interpolation: 'linear',
        },
      ],
    });
    expect(spec.opacityStops).toEqual([
      { t: 0, value: 0, interpolation: 'linear' },
      { t: 1, value: 1, interpolation: 'linear' },
    ]);
    expect(opacityFor(spec, 0.5)).toBe(0.5);
  });

  it('keeps scaleX and scaleY on independent motion channels', () => {
    const spec = clipEffectSpecFromEditorClip({
      timelineStartSec: 0,
      durationSec: 1,
      transform: {
        position: { x: 0.5, y: 0.5 },
        scaleX: 1,
        scaleY: 1,
        rotationDeg: 0,
        opacity: 1,
      },
      keyframes: [
        { property: 'transform.scaleX', timeSec: 0, value: 1, interpolation: 'linear' },
        { property: 'transform.scaleX', timeSec: 1, value: 2, interpolation: 'linear' },
        { property: 'transform.scaleY', timeSec: 0, value: 1, interpolation: 'linear' },
        { property: 'transform.scaleY', timeSec: 1, value: 1, interpolation: 'linear' },
      ],
    });
    expect(spec.motionChannels?.scaleX?.map((stop) => stop.value)).toEqual([1, 2]);
    expect(spec.motionChannels?.scaleY?.map((stop) => stop.value)).toEqual([1, 1]);
  });

  it('maps rotateX/rotateY keys onto independent 3D channels', () => {
    const spec = clipEffectSpecFromEditorClip({
      timelineStartSec: 0,
      durationSec: 1,
      transform: {
        position: { x: 0.5, y: 0.5 },
        scaleX: 1,
        scaleY: 1,
        rotationDeg: 0,
        rotateXDeg: 0,
        rotateYDeg: 0,
        perspective: 1,
        opacity: 1,
      },
      keyframes: [
        { property: 'transform.rotateXDeg', timeSec: 0, value: 0, interpolation: 'linear' },
        { property: 'transform.rotateXDeg', timeSec: 1, value: 30, interpolation: 'linear' },
        { property: 'transform.rotateYDeg', timeSec: 0, value: 0, interpolation: 'linear' },
        { property: 'transform.rotateYDeg', timeSec: 1, value: -20, interpolation: 'linear' },
      ],
    });
    expect(spec.transform?.rotateX).toBe(0);
    expect(spec.transform?.perspective).toBe(1);
    expect(spec.motionChannels?.rotateX?.map((stop) => stop.value)).toEqual([0, 30]);
    expect(spec.motionChannels?.rotateY?.map((stop) => stop.value)).toEqual([0, -20]);
  });

  const looks = [
    {
      id: 'fx-tint',
      enabled: true,
      effectType: 'video_filter',
      effectId: 'tint',
      parameters: { amount: 0, color: '#ff7a00' },
    },
    {
      id: 'fx-vignette',
      enabled: true,
      effectType: 'video_filter',
      effectId: 'vignette',
      parameters: { amount: 0.2 },
    },
  ];
  const amountKeys = (effectInstanceId?: string, parameterName = 'amount') =>
    [0, 2].map((timeSec) => ({
      property: 'effect.parameter',
      parameterName,
      ...(effectInstanceId ? { effectInstanceId } : {}),
      timeSec,
      value: timeSec / 2,
      interpolation: 'linear' as const,
    }));
  const lookSpec = (keyframes: ReturnType<typeof amountKeys>) =>
    clipEffectSpecFromEditorClip({
      timelineStartSec: 0,
      durationSec: 2,
      effects: looks,
      keyframes,
    });

  it('drives only the effect an effect.parameter key names, sampled per frame', () => {
    const spec = lookSpec(amountKeys('fx-vignette'));
    expect(Object.keys(spec.effectStops ?? {})).toEqual(['vignette']);
    expect(effectsAt(spec, 0.5).vignette).toEqual({ amount: 0.5 });
    expect(effectsAt(spec, 0.5).tint).toBeUndefined();
  });

  it('drives the first enabled effect with the parameter when the key names none', () => {
    const spec = lookSpec(amountKeys());
    expect(Object.keys(spec.effectStops ?? {})).toEqual(['tint']);
    // Keyed at a static amount of 0, the tint keeps its colour for the keys to fade in.
    expect(effectsAt(spec, 0.25).tint).toEqual({ color: '#ff7a00', amount: 0.25 });
    expect(effectsAt(spec, 0.25).vignette).toEqual({ amount: 0.2 });
  });

  it('leaves a clip without effect keys exactly as it was', () => {
    const spec = lookSpec([]);
    expect(spec.effectStops).toBeUndefined();
    expect(spec.tint).toBeUndefined();
    expect(effectsAt(spec, 0.5)).toBe(spec);
  });

  it('gives no channel to a parameter the look does not animate', () => {
    expect(lookSpec(amountKeys('fx-tint', 'color')).effectStops).toBeUndefined();
  });
});

describe('textCueFor', () => {
  const title = (keyframes: unknown[], trackingEm = 0) =>
    editorTextClipSchema.parse({
      id: 'title',
      kind: 'text',
      timelineStartSec: 1,
      durationSec: 2,
      text: 'GROW',
      style: { fontFamily: 'Arial', fontSizePx: 48, fontWeight: 900, color: '#ffffff', trackingEm },
      keyframes,
    });
  const key = (property: string, timeSec: number, value: number) => ({
    id: `${property}-${timeSec}`,
    property,
    timeSec,
    value,
    interpolation: 'linear',
  });

  it('carries font size keys as canvas fractions and tracking keys as ems', () => {
    const cue = textCueFor(
      title([
        key('text.fontSize', 0, 48),
        key('text.fontSize', 2, 96),
        key('text.tracking', 0, 0),
        key('text.tracking', 2, 0.5),
      ]),
      1920,
    );
    expect(cue.motion?.motionChannels?.fontSizeFrac?.map((stop) => stop.value)).toEqual([
      48 / 1920,
      96 / 1920,
    ]);
    expect(cue.motion?.motionChannels?.trackingEm?.map((stop) => stop.value)).toEqual([0, 0.5]);
    expect(cue.motion?.motionDurationSec).toBe(2);
  });

  it('carries static tracking on the style, and none when it is 0', () => {
    expect(textCueFor(title([], 0.3), 1920).style?.trackingEm).toBe(0.3);
    expect(textCueFor(title([]), 1920).style).not.toHaveProperty('trackingEm');
    expect(textCueFor(title([]), 1920).motion).not.toHaveProperty('motionChannels');
  });
});

describe('timeline editor client render executor', () => {
  it('projects the immutable V2 snapshot into Mediabunny worker inputs', async () => {
    globalThis.fetch = (async () =>
      new Response(new Blob(['video-bytes'], { type: 'video/mp4' }), {
        status: 200,
      })) as typeof fetch;
    const created = createEditorProjectV2({
      projectId: '00000000-0000-4000-8000-000000000111',
      title: 'Master',
      width: 1080,
      height: 1920,
      now: '2026-08-01T12:00:00.000Z',
    });
    const project = editorProjectV2Schema.parse({
      ...created,
      canvas: { ...created.canvas, backgroundColor: '#17384d' },
      durationSec: 8,
      tracks: [
        {
          id: 'production-masters',
          name: 'Approved masters',
          order: 0,
          kind: 'video',
          clips: [
            {
              id: 'master:hook',
              name: 'Hook',
              timelineStartSec: 0,
              durationSec: 8,
              kind: 'video',
              source: {
                sourceType: 'library_asset',
                assetId: 'asset-1',
                renditionId: 'version-1',
              },
              sourceInSec: 0,
              playbackRate: 1,
            },
          ],
        },
      ],
    });
    const plan = await buildTimelineEditorRenderPlan({
      project,
      jobInputs: [
        {
          sourceId: 'master:hook',
          sourceAssetId: 'asset-1',
          sourceRevision: 'version-1',
          storage: { bucket: 'media-library', path: 'brand/master.mp4' },
        },
      ],
      signedUrls: new Map([
        ['media-library\nbrand/master.mp4', 'https://signed.example/master.mp4'],
      ]),
      signal: new AbortController().signal,
    });
    expect(plan.backgroundColor).toBe('#17384d');
    expect(plan.items).toHaveLength(1);
    expect(plan.items[0]).toMatchObject({
      itemId: 'master:hook',
      kind: 'video',
      durationSec: 8,
      trimStartSec: 0,
      trimEndSec: 8,
      muteAudio: false,
    });
    expect(plan.items[0]?.blob.type).toBe('video/mp4');
    expect(plan.overlays).toEqual([]);
    expect(plan.audioTracks).toEqual([]);
    expect(plan.captionCues).toEqual([]);
    await expect(
      buildTimelineEditorRenderPlan({
        project,
        jobInputs: [
          {
            sourceId: 'master:hook',
            sourceAssetId: 'asset-1',
            sourceRevision: 'head-version',
            storage: { bucket: 'media-library', path: 'brand/master.mp4' },
          },
        ],
        signedUrls: new Map([
          ['media-library\nbrand/master.mp4', 'https://signed.example/master.mp4'],
        ]),
        signal: new AbortController().signal,
      }),
    ).rejects.toThrow('does not match its pinned version');
  });

  it('downloads one source once for twelve clips cut from it, and every clip shares that Blob', async () => {
    const fetched: string[] = [];
    globalThis.fetch = (async (url: string | URL | Request) => {
      fetched.push(String(url));
      return new Response(new Blob(['video-bytes'], { type: 'video/mp4' }), { status: 200 });
    }) as typeof fetch;
    const created = createEditorProjectV2({
      projectId: '00000000-0000-4000-8000-000000000112',
      title: 'Twelve segments of one interview',
      width: 1080,
      height: 1920,
      now: '2026-09-30T12:00:00.000Z',
    });
    const clips = Array.from({ length: 12 }, (_, index) => ({
      id: `seg-${index + 1}`,
      timelineStartSec: index * 5,
      durationSec: 5,
      kind: 'video' as const,
      source: {
        sourceType: 'library_asset' as const,
        assetId: 'asset-1',
        renditionId: 'version-1',
      },
      sourceInSec: index * 30,
      playbackRate: 1,
    }));
    const project = editorProjectV2Schema.parse({
      ...created,
      durationSec: 60,
      tracks: [{ id: 'video-main', name: 'Main video', order: 0, kind: 'video', clips }],
    });
    const plan = await buildTimelineEditorRenderPlan({
      project,
      jobInputs: clips.map((clip) => ({
        sourceId: clip.id,
        sourceAssetId: 'asset-1',
        sourceRevision: 'version-1',
        storage: { bucket: 'media-library', path: 'brand/interview.mp4' },
      })),
      signedUrls: new Map([
        ['media-library\nbrand/interview.mp4', 'https://signed.example/interview.mp4'],
      ]),
      signal: new AbortController().signal,
    });
    expect(plan.items).toHaveLength(12);
    expect(fetched).toEqual(['https://signed.example/interview.mp4']);
    expect(new Set(plan.items.map((item) => item.blob)).size).toBe(1);
  });

  it('draws caption words at clip start + word time and keeps a muted track in picture', async () => {
    globalThis.fetch = (async () =>
      new Response(new Blob(['media-bytes'], { type: 'video/mp4' }), {
        status: 200,
      })) as typeof fetch;
    const created = createEditorProjectV2({
      projectId: '00000000-0000-4000-8000-000000000333',
      title: 'Clip-relative words',
      width: 1080,
      height: 1920,
      now: '2026-09-29T12:00:00.000Z',
    });
    const project = editorProjectV2Schema.parse({
      ...created,
      durationSec: 4,
      exportSettings: { ...created.exportSettings, captionMode: 'burn_in' },
      tracks: [
        {
          id: 'v1',
          name: 'V1',
          order: 0,
          kind: 'video',
          muted: true,
          clips: [
            {
              id: 'shot',
              timelineStartSec: 0,
              durationSec: 4,
              kind: 'video',
              source: {
                sourceType: 'library_asset',
                assetId: 'asset-shot',
                renditionId: 'version-shot',
              },
              keyframes: [
                {
                  id: 'parent-a',
                  property: 'transform.position',
                  timeSec: 0,
                  value: { x: 0.5, y: 0.5 },
                  interpolation: 'linear',
                },
                {
                  id: 'parent-b',
                  property: 'transform.position',
                  timeSec: 4,
                  value: { x: 0.7, y: 0.5 },
                  interpolation: 'linear',
                },
              ],
            },
          ],
        },
        {
          id: 'captions',
          name: 'Captions',
          order: 1,
          kind: 'caption',
          clips: [
            {
              id: 'caption:late',
              timelineStartSec: 2,
              durationSec: 1.5,
              kind: 'caption',
              parentClipId: 'shot',
              text: 'Late words',
              language: 'en',
              words: [
                { text: 'Late', startSec: 0.25, endSec: 0.6, emphasis: true },
                { text: 'words', startSec: 0.7, endSec: 1.2 },
              ],
              style: { fontFamily: 'Inter', fontSizePx: 64, fontWeight: 700, color: '#ffffff' },
              transform: { opacity: 0.5 },
            },
          ],
        },
      ],
    });
    const plan = await buildTimelineEditorRenderPlan({
      project,
      jobInputs: [
        {
          sourceId: 'shot',
          sourceAssetId: 'asset-shot',
          sourceRevision: 'version-shot',
          storage: { bucket: 'media-library', path: 'brand/shot.bin' },
        },
      ],
      signedUrls: new Map([['media-library\nbrand/shot.bin', 'https://signed.example/shot']]),
      signal: new AbortController().signal,
    });
    expect(plan.items.map((item) => [item.itemId, item.muteAudio])).toEqual([['shot', true]]);
    expect(plan.captionCues[0]?.words.map((word) => [word.startSec, word.endSec])).toEqual([
      [2.25, 2.6],
      [2.7, 3.2],
    ]);
    expect(plan.captionCues[0]?.words[0]?.emphasis).toBe(true);
    expect(plan.captionCues[0]?.motion).toBeDefined();
    expect(resolveTransformAt(plan.captionCues[0]?.motion, 0.5).offsetX).toBeCloseTo(0.1375, 8);
    expect(opacityFor(plan.captionCues[0]?.motion, 0.5)).toBeCloseTo(0.5, 8);
  });

  it('preserves V2 transitions, layers, audio, captions, text, looks, and keyframes', async () => {
    globalThis.fetch = (async () =>
      new Response(new Blob(['media-bytes'], { type: 'video/mp4' }), {
        status: 200,
      })) as typeof fetch;
    const created = createEditorProjectV2({
      projectId: '00000000-0000-4000-8000-000000000222',
      title: 'Layered master',
      width: 1080,
      height: 1920,
      now: '2026-08-02T12:00:00.000Z',
    });
    const source = (assetId: string, renditionId: string) => ({
      sourceType: 'library_asset' as const,
      assetId,
      renditionId,
    });
    const project = editorProjectV2Schema.parse({
      ...created,
      durationSec: 7.5,
      exportSettings: { ...created.exportSettings, captionMode: 'burn_in' },
      tracks: [
        {
          id: 'masters',
          name: 'Masters',
          order: 0,
          kind: 'video',
          clips: [
            {
              id: 'master:hook',
              timelineStartSec: 0,
              durationSec: 4,
              kind: 'video',
              source: source('asset-hook', 'version-hook'),
              sourceInSec: 0,
              playbackRate: 1,
              effects: [
                {
                  id: 'look-hook',
                  effectType: 'color_adjustment',
                  effectId: 'vivid',
                  parameters: { filterPreset: 'vivid', saturation: 1.25 },
                },
                {
                  id: 'vignette-hook',
                  effectType: 'custom',
                  effectId: 'vignette',
                  parameters: { amount: 0.4 },
                },
                {
                  id: 'grain-hook',
                  effectType: 'custom',
                  effectId: 'film_grain',
                  parameters: { amount: 0.3 },
                },
                {
                  id: 'pixelate-hook',
                  effectType: 'custom',
                  effectId: 'pixelate',
                  parameters: { blockPx: 12 },
                },
                {
                  id: 'aberration-hook',
                  effectType: 'custom',
                  effectId: 'chromatic_aberration',
                  parameters: { amount: 0.5 },
                },
                {
                  id: 'vhs-hook',
                  effectType: 'custom',
                  effectId: 'vhs',
                  parameters: { amount: 0.6 },
                },
              ],
              keyframes: [
                {
                  id: 'hook-start-position',
                  property: 'transform.position',
                  timeSec: 0,
                  value: { x: 0.5, y: 0.5 },
                  interpolation: 'linear',
                },
                {
                  id: 'hook-start-scale',
                  property: 'transform.scaleX',
                  timeSec: 0,
                  value: 1,
                  interpolation: 'linear',
                },
                {
                  id: 'hook-end-position',
                  property: 'transform.position',
                  timeSec: 4,
                  value: { x: 0.55, y: 0.45 },
                  interpolation: 'linear',
                },
                {
                  id: 'hook-end-scale',
                  property: 'transform.scaleX',
                  timeSec: 4,
                  value: 1.12,
                  interpolation: 'linear',
                },
              ],
            },
            {
              id: 'master:proof',
              timelineStartSec: 3.5,
              durationSec: 4,
              kind: 'video',
              source: source('asset-proof', 'version-proof'),
              sourceInSec: 1,
              playbackRate: 1,
              keyframes: [
                {
                  id: 'proof-start',
                  property: 'transform.scaleX',
                  timeSec: 0,
                  value: 1,
                  interpolation: 'linear',
                },
                {
                  id: 'proof-end',
                  property: 'transform.scaleX',
                  timeSec: 4,
                  value: 1.2,
                  interpolation: 'linear',
                },
              ],
            },
          ],
        },
        {
          id: 'broll-track',
          name: 'B-roll',
          order: 1,
          kind: 'video',
          clips: [
            {
              id: 'broll',
              timelineStartSec: 1,
              durationSec: 2,
              kind: 'video',
              source: source('asset-broll', 'version-broll'),
              sourceInSec: 0,
            },
          ],
        },
        {
          id: 'overlay-track',
          name: 'Graphics',
          order: 2,
          kind: 'overlay',
          clips: [
            {
              id: 'logo',
              timelineStartSec: 0.5,
              durationSec: 3,
              kind: 'overlay',
              source: source('asset-logo', 'version-logo'),
              mediaKind: 'image',
            },
          ],
        },
        {
          id: 'audio-track',
          name: 'Score',
          order: 3,
          kind: 'audio',
          clips: [
            {
              id: 'score',
              timelineStartSec: 0,
              durationSec: 7.5,
              kind: 'audio',
              source: source('asset-score', 'version-score'),
              sourceInSec: 0,
              playbackRate: 1.25,
              volume: 0.6,
              fadeInSec: 0.25,
              fadeOutSec: 0.5,
              keyframes: [
                {
                  id: 'duck-0',
                  property: 'audio.volume',
                  timeSec: 1,
                  value: 0.6,
                  interpolation: 'linear',
                },
                {
                  id: 'duck-1',
                  property: 'audio.volume',
                  timeSec: 1.15,
                  value: 0.15,
                  interpolation: 'linear',
                },
                {
                  id: 'pan',
                  property: 'audio.pan',
                  timeSec: 0,
                  value: 0.5,
                  interpolation: 'linear',
                },
              ],
            },
          ],
        },
        {
          id: 'captions',
          name: 'Captions',
          order: 4,
          kind: 'caption',
          clips: [
            {
              id: 'caption:hook',
              timelineStartSec: 0,
              durationSec: 2,
              kind: 'caption',
              text: 'Meet the future',
              language: 'en',
              words: [
                { text: 'Meet', startSec: 0, endSec: 0.5 },
                { text: 'the', startSec: 0.5, endSec: 1 },
                { text: 'future', startSec: 1, endSec: 2 },
              ],
              style: {
                fontFamily: 'Inter',
                fontSizePx: 72,
                fontWeight: 700,
                color: '#ffffff',
                outlineColor: '#000000',
                outlineWidthPx: 8,
              },
              highlightMode: 'word',
            },
          ],
        },
        {
          id: 'text',
          name: 'Text',
          order: 5,
          kind: 'text',
          clips: [
            {
              id: 'text:cta',
              timelineStartSec: 5,
              durationSec: 2,
              kind: 'text',
              text: 'Start today',
              animationIn: 'pop',
              animationOut: 'float-in',
              style: {
                fontFamily: 'Inter',
                fontSizePx: 64,
                fontWeight: 800,
                color: '#ffcc00',
                backgroundColor: '#000000',
                outlineWidthPx: 0,
              },
            },
          ],
        },
      ],
      transitions: [
        {
          id: 'transition:proof',
          trackId: 'masters',
          fromClipId: 'master:hook',
          toClipId: 'master:proof',
          transitionType: 'crossfade',
          durationSec: 0.5,
        },
      ],
    });
    const ids = ['master:hook', 'master:proof', 'broll', 'logo', 'score'];
    const plan = await buildTimelineEditorRenderPlan({
      project,
      jobInputs: ids.map((sourceId) => ({
        sourceId,
        sourceAssetId: `asset-${sourceId.replace('master:', '')}`,
        sourceRevision: `version-${sourceId.replace('master:', '')}`,
        storage: { bucket: 'media-library', path: `brand/${sourceId}.bin` },
      })),
      signedUrls: new Map(
        ids.map((sourceId) => [
          `media-library\nbrand/${sourceId}.bin`,
          `https://signed.example/${sourceId}`,
        ]),
      ),
      signal: new AbortController().signal,
    });

    expect(plan.items).toHaveLength(2);
    expect(plan.items[0]?.effects).toMatchObject({
      filterPreset: 'vivid',
      adjustments: { saturation: 1.25 },
      vignette: { amount: 0.4 },
      filmGrain: { amount: 0.3 },
      pixelate: { blockPx: 12 },
      chromaticAberration: { amount: 0.5 },
      vhs: { amount: 0.6 },
    });
    expect(plan.items[0]?.effects?.keyframes).toHaveLength(2);
    expect(plan.items[1]?.effects?.keyframes?.map((keyframe) => keyframe.t)).toEqual([0, 1]);
    expect(plan.items[1]?.transition).toEqual({ type: 'crossDissolve', durationSec: 0.5 });
    expect(plan.overlays.map((overlay) => overlay.itemId).sort()).toEqual(['broll', 'logo']);
    expect(plan.audioTracks[0]).toMatchObject({
      itemId: 'score',
      speed: 1.25,
      volume: 0.6,
      fadeInSec: 0.25,
      fadeOutSec: 0.5,
      // Ducking rides as the clip's audio.volume keys, clip-local; other audio keys do not.
      volumeKeyframes: [
        { timeSec: 1, value: 0.6, interpolation: 'linear' },
        { timeSec: 1.15, value: 0.15, interpolation: 'linear' },
      ],
    });
    expect(plan.captionCues.map((cue) => cue.id)).toEqual(['caption:hook', 'text:cta']);
    expect(plan.captionCues[1]?.style).toMatchObject({
      textColor: '#ffcc00',
      backgroundColor: '#000000',
      animation: { kind: 'pop', anchor: 'cue', reveal: 'cue' },
      exitAnimation: { kind: 'floatIn', anchor: 'cue', reveal: 'cue' },
    });
  });

  it('holds the authored background after the primary sequence ends under longer lanes', async () => {
    globalThis.fetch = (async () =>
      new Response(new Blob(['media'], { type: 'video/mp4' }), { status: 200 })) as typeof fetch;
    // The browser's OffscreenCanvas paints the 1×1 background swatch; this runtime has none.
    const painted: string[] = [];
    const hadCanvas = 'OffscreenCanvas' in globalThis;
    Object.assign(globalThis, {
      OffscreenCanvas: class {
        getContext() {
          return {
            set fillStyle(value: string) {
              painted.push(value);
            },
            fillRect() {},
          };
        }
        async convertToBlob() {
          return new Blob(['png'], { type: 'image/png' });
        }
      },
    });
    const created = createEditorProjectV2({
      projectId: '00000000-0000-4000-8000-000000000445',
      title: 'Longer lanes',
      width: 1080,
      height: 1080,
      now: '2026-10-05T12:00:00.000Z',
    });
    const source = (assetId: string) => ({
      sourceType: 'library_asset' as const,
      assetId,
      renditionId: `${assetId}-v1`,
    });
    const project = editorProjectV2Schema.parse({
      ...created,
      durationSec: 6,
      tracks: [
        {
          id: 'main',
          name: 'Main',
          order: 0,
          kind: 'video',
          clips: [
            {
              id: 'interview',
              kind: 'video',
              timelineStartSec: 0,
              durationSec: 4,
              source: source('a'),
            },
          ],
        },
        {
          id: 'pip',
          name: 'Inset',
          order: 1,
          kind: 'overlay',
          clips: [
            {
              id: 'photo',
              kind: 'overlay',
              mediaKind: 'image',
              timelineStartSec: 0,
              durationSec: 6,
              source: source('b'),
            },
          ],
        },
        {
          id: 'bed',
          name: 'Bed',
          order: 2,
          kind: 'audio',
          clips: [
            {
              id: 'drums',
              kind: 'audio',
              timelineStartSec: 0,
              durationSec: 6,
              source: source('c'),
            },
          ],
        },
      ],
    });
    const input = (id: string, assetId: string) => ({
      sourceId: id,
      sourceAssetId: assetId,
      sourceRevision: `${assetId}-v1`,
      storage: { bucket: 'media-library', path: `brand/${assetId}` },
    });
    const plan = await buildTimelineEditorRenderPlan({
      project,
      jobInputs: [input('interview', 'a'), input('photo', 'b'), input('drums', 'c')],
      signedUrls: new Map(
        ['a', 'b', 'c'].map((id) => [`media-library\nbrand/${id}`, `https://signed.example/${id}`]),
      ),
      signal: new AbortController().signal,
    });
    // The 4 s primary plays, then the background holds for the 2 s the longer lanes still run.
    expect(plan.items.map((item) => [item.itemId, item.kind, item.durationSec])).toEqual([
      ['interview', 'video', 4],
      ['canvas-background', 'image', 2],
    ]);
    expect(plan.items[1]?.muteAudio).toBe(true);
    expect(plan.overlays.map((overlay) => [overlay.itemId, overlay.startSec])).toEqual([
      ['photo', 0],
    ]);
    expect(plan.audioTracks.map((track) => [track.itemId, track.startSec])).toEqual([['drums', 0]]);
    // A primary sequence longer than the project is still an authoring error.
    await expect(
      buildTimelineEditorRenderPlan({
        project: { ...project, durationSec: 3 },
        jobInputs: [input('interview', 'a'), input('photo', 'b'), input('drums', 'c')],
        signedUrls: new Map(),
        signal: new AbortController().signal,
      }),
    ).rejects.toThrow('does not match the canonical sequence duration 4s');
    expect(painted).toEqual([project.canvas.backgroundColor]);
    if (!hadCanvas) Reflect.deleteProperty(globalThis, 'OffscreenCanvas');
  });

  it('fails visibly instead of rendering timeline geometry that disagrees with its transition', async () => {
    const created = createEditorProjectV2({
      projectId: '00000000-0000-4000-8000-000000000444',
      title: 'Inconsistent transition',
      width: 1080,
      height: 1920,
      now: '2026-08-02T12:00:00.000Z',
    });
    const project = editorProjectV2Schema.parse({
      ...created,
      durationSec: 8,
      tracks: [
        {
          id: 'masters',
          name: 'Masters',
          order: 0,
          kind: 'video',
          clips: [
            {
              id: 'first',
              timelineStartSec: 0,
              durationSec: 4,
              kind: 'video',
              source: { sourceType: 'library_asset', assetId: 'asset-1', renditionId: 'v1' },
            },
            {
              id: 'second',
              timelineStartSec: 4,
              durationSec: 4,
              kind: 'video',
              source: { sourceType: 'library_asset', assetId: 'asset-2', renditionId: 'v2' },
            },
          ],
        },
      ],
      transitions: [
        {
          id: 'transition',
          trackId: 'masters',
          fromClipId: 'first',
          toClipId: 'second',
          transitionType: 'crossfade',
          durationSec: 0.5,
        },
      ],
    });

    await expect(
      buildTimelineEditorRenderPlan({
        project,
        jobInputs: [],
        signedUrls: new Map(),
        signal: new AbortController().signal,
      }),
    ).rejects.toThrow('canonical sequence requires 3.5s');
  });

  it('keeps nested child media, parent motion and text on their own clock under one instance', async () => {
    globalThis.fetch = (async () => new Response(new Blob(['recorded-media']))) as typeof fetch;
    const created = createEditorProjectV2({
      projectId: 'nested-render',
      title: 'Nested clocks',
      width: 360,
      height: 640,
    });
    const project = editorProjectV2Schema.parse({
      ...created,
      durationSec: 4,
      tracks: [
        {
          id: 'main',
          name: 'Main',
          kind: 'video',
          order: 0,
          clips: [
            {
              id: 'base',
              kind: 'video',
              timelineStartSec: 0,
              durationSec: 4,
              source: { sourceType: 'library_asset', assetId: 'asset', renditionId: 'version' },
            },
          ],
        },
        {
          id: 'nests',
          name: 'Nests',
          kind: 'nested_sequence',
          order: 1,
          muted: true,
          clips: [
            {
              id: 'instance',
              kind: 'nested_sequence',
              sequenceId: 'child',
              timelineStartSec: 1,
              durationSec: 2,
              sourceInSec: 0.5,
              playbackRate: 2,
              transform: { opacity: 0.5, scaleX: 0.8, rotationDeg: 15 },
            },
          ],
        },
      ],
      nestedSequences: [
        {
          id: 'child',
          name: 'Child',
          durationSec: 5,
          canvas: { width: 640, height: 360 },
          tracks: [
            {
              id: 'child-picture',
              name: 'Child picture',
              kind: 'overlay',
              order: 0,
              clips: [
                {
                  id: 'child-overlay',
                  kind: 'overlay',
                  mediaKind: 'video',
                  timelineStartSec: 0.2,
                  durationSec: 1,
                  sourceInSec: 2,
                  source: { sourceType: 'library_asset', assetId: 'asset', renditionId: 'version' },
                  parentClipId: 'child-driver',
                  transform: { position: { x: 0.4, y: 0.5, unit: 'normalized' } },
                },
              ],
            },
            {
              id: 'child-text',
              name: 'Child text',
              kind: 'text',
              order: 1,
              clips: [
                {
                  id: 'child-title',
                  kind: 'text',
                  timelineStartSec: 0,
                  durationSec: 5,
                  text: 'CHILD CLOCK',
                  style: { fontFamily: 'Arial', fontSizePx: 48, fontWeight: 700, color: '#ffffff' },
                  parentClipId: 'child-driver',
                },
              ],
            },
            {
              id: 'child-driver-track',
              name: 'Driver',
              kind: 'text',
              order: 2,
              enabled: false,
              clips: [
                {
                  id: 'child-driver',
                  kind: 'text',
                  timelineStartSec: 0,
                  durationSec: 5,
                  text: 'DRIVER',
                  style: { fontFamily: 'Arial', fontSizePx: 48, fontWeight: 700, color: '#ffffff' },
                  keyframes: [
                    {
                      id: 'a',
                      property: 'transform.position',
                      timeSec: 0,
                      value: { x: 0.5, y: 0.5 },
                      interpolation: 'linear',
                    },
                    {
                      id: 'b',
                      property: 'transform.position',
                      timeSec: 2,
                      value: { x: 0.7, y: 0.6 },
                      interpolation: 'linear',
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    });
    const plan = await buildTimelineEditorRenderPlan({
      project,
      jobInputs: ['base', 'child-overlay'].map((sourceId) => ({
        sourceId,
        sourceAssetId: 'asset',
        sourceRevision: 'version',
        storage: { bucket: 'media-library', path: 'recorded.mp4' },
      })),
      signedUrls: new Map([['media-library\nrecorded.mp4', 'https://signed.example/recorded.mp4']]),
      signal: new AbortController().signal,
    });
    expect(plan.overlays).toHaveLength(0);
    expect(plan.groups).toHaveLength(1);
    const group = plan.groups[0]!;
    expect(group).toMatchObject({
      startSec: 1,
      durationSec: 2,
      sourceInSec: 0.5,
      playbackRate: 2,
      childDurationSec: 5,
      width: 640,
      height: 360,
    });
    expect(group.overlays[0]).toMatchObject({
      startSec: 0.2,
      durationSec: 1,
      trimStartSec: 2,
      trimEndSec: 3,
    });
    expect(resolveTransformAt(group.overlays[0]?.effects, 0.5).offsetX).toBeCloseTo(-0.03, 8);
    expect(group.captionCues.map((cue) => cue.id)).toEqual(['child-title']);
    expect(group.captionCues[0]?.style?.fontSizeFrac).toBeCloseTo(48 / 360, 8);
    expect(resolveTransformAt(group.captionCues[0]?.motion, 0.2).offsetX).toBeCloseTo(0.1, 8);
    expect(opacityFor(group.effects, 0.5)).toBe(0.5);
  });

  it('fails closed when a requested export contract cannot be honored', () => {
    const created = createEditorProjectV2({
      projectId: '00000000-0000-4000-8000-000000000555',
      title: 'Unsupported master',
      width: 1080,
      height: 1920,
      now: '2026-08-02T12:00:00.000Z',
    });
    const project = editorProjectV2Schema.parse({
      ...created,
      exportSettings: {
        ...created.exportSettings,
        frameRate: { numerator: 24, denominator: 1 },
        format: 'webm',
        videoCodec: 'vp9',
        audioCodec: 'opus',
        sampleRateHz: 44_100,
        colorSpace: 'rec2020',
        alpha: true,
        captionMode: 'sidecar',
      },
    });

    expect(() => assertSupportedTimelineEditorExport(project)).toThrow(
      'frameRate must be 30 fps; project and export frameRate must match; format must be mp4; videoCodec must be h264; audioCodec must be aac; sampleRateHz must be 48000; project and export sampleRateHz must match; colorSpace must be rec709; alpha must be false; sidecar captions are not supported',
    );
  });
});

it('retained curve projection keeps source-clock easing, endpoints and expressions', () => {
  for (const interpolation of ['hold', 'linear', 'bezier', 'spring'] as const) {
    for (const expression of [undefined, 'loop', 'wiggle(0.7, 0.1)']) {
      const keys = [
        {
          id: 'a',
          property: 'transform.opacity' as const,
          timeSec: 1,
          value: 0.2,
          interpolation,
          ...(interpolation === 'bezier'
            ? { easing: { x1: 0.42, y1: -0.2, x2: 0.58, y2: 1.2 } }
            : {}),
          ...(interpolation === 'spring' ? { spring: { bounce: 0.7 } } : {}),
          ...(expression ? { expression } : {}),
        },
        {
          id: 'b',
          property: 'transform.opacity' as const,
          timeSec: 8,
          value: 0.8,
          interpolation: 'linear' as const,
        },
      ];
      const clip = { timelineStartSec: 0, durationSec: 2, keyframeOffsetSec: 3, keyframes: keys };
      const spec = clipEffectSpecFromEditorClip(clip);
      expect(spec.opacityStops?.map((stop) => stop.t)).toEqual([0.5, 4]);
      for (const localSec of [0, 0.1, 0.75, 1.9]) {
        const expected = sampleNumericTrack(
          numericKeysForProperty(keys, 'transform.opacity'),
          localSec + 3,
          1,
        );
        expect(opacityFor(spec, localSec / 2)).toBeCloseTo(Math.max(0, Math.min(1, expected)), 10);
      }
    }
  }
});

it('serializes separate parent curves into the same transform used by preview and worker', () => {
  for (const interpolation of ['hold', 'linear', 'bezier', 'spring'] as const) {
    const key = (id: string, timeSec: number, x: number, y: number) => ({
      id,
      property: 'transform.position',
      timeSec,
      value: { x, y },
      interpolation,
      ...(interpolation === 'bezier'
        ? { easing: { x1: 0.42, y1: 0, x2: 0.58, y2: 1 }, expression: 'wiggle(0.7, 0.02)' }
        : {}),
      ...(interpolation === 'spring' ? { spring: { bounce: 0.7 }, expression: 'loop' } : {}),
    });
    const text = {
      kind: 'text',
      text: 'Clock',
      durationSec: 4,
      style: { fontFamily: 'Arial', fontSizePx: 64, fontWeight: 700, color: '#fff' },
    };
    const project = editorProjectV2Schema.parse({
      ...createEditorProjectV2({ projectId: 'p', title: 'Parents', width: 360, height: 640 }),
      durationSec: 6,
      tracks: [
        {
          id: 't',
          name: 'T',
          kind: 'text',
          order: 0,
          clips: [
            {
              ...text,
              id: 'grandparent',
              timelineStartSec: 0.5,
              durationSec: 1,
              keyframeOffsetSec: 0.3,
              keyframes: [key('g0', 0, 0.5, 0.5), key('g3', 3, 0.5, 0.65)],
            },
            {
              ...text,
              id: 'parent',
              timelineStartSec: 1,
              parentClipId: 'grandparent',
              keyframes: [key('p0', 0, 0.5, 0.5), key('p3', 3, 0.7, 0.5)],
            },
            {
              ...text,
              id: 'child',
              timelineStartSec: 2,
              parentClipId: 'parent',
              transform: { position: { x: 0.4, y: 0.3, unit: 'normalized' } },
            },
          ],
        },
      ],
    });
    const child = project.tracks[0]!.clips[2]!;
    const compiled = clipEffectSpecFromEditorClip(child, project);
    const spec: typeof compiled = JSON.parse(JSON.stringify(compiled));
    expect(spec.parentPositionTracks).toHaveLength(2);
    const removedParents = retainParentMotionForEdit(
      project,
      {
        ...project,
        tracks: project.tracks.map((track) => ({
          ...track,
          clips: track.clips.filter((clip) => clip.id === child.id),
        })),
      },
      new Map([[child.id, { clipId: child.id, offsetSec: 0 }]]),
    );
    const retainedChild = removedParents.tracks[0]!.clips[0]!;
    expect(retainedChild.parentClipId).toBeUndefined();
    const fallbackSpec = clipEffectSpecFromEditorClip(retainedChild, removedParents);
    expect(fallbackSpec.parentPositionTracks).toHaveLength(2);
    for (const localSec of [0, 0.2, 1.3, 2.7]) {
      const got = resolveTransformAt(spec, localSec / child.durationSec);
      const delta = parentPositionDelta(project, child.id, child.timelineStartSec + localSec);
      expect(got.offsetX).toBeCloseTo(-0.1 + delta.x, 12);
      expect(got.offsetY).toBeCloseTo(-0.2 + delta.y, 12);
      expect(resolveTransformAt(fallbackSpec, localSec / child.durationSec)).toEqual(got);
    }
  }
});

describe('retimed clips and the new transitions in the render plan', () => {
  const ramp = [
    { timeSec: 0, sourceSec: 10, interpolation: 'linear' as const },
    { timeSec: 1, sourceSec: 11, interpolation: 'linear' as const },
    { timeSec: 3, sourceSec: 11.4, interpolation: 'linear' as const },
    { timeSec: 4, sourceSec: 12.4, interpolation: 'linear' as const },
  ];
  const planFor = async (
    clips: Record<string, unknown>[],
    transitions: Record<string, unknown>[] = [],
    overlayClips: Record<string, unknown>[] = [],
  ) => {
    globalThis.fetch = (async () =>
      new Response(new Blob(['video-bytes'], { type: 'video/mp4' }), {
        status: 200,
      })) as typeof fetch;
    const created = createEditorProjectV2({
      projectId: '00000000-0000-4000-8000-000000000777',
      title: 'Retime',
      width: 1080,
      height: 1920,
      now: '2026-10-22T12:00:00.000Z',
    });
    const end = Math.max(
      ...clips.map((clip) => (clip.timelineStartSec as number) + (clip.durationSec as number)),
    );
    const project = editorProjectV2Schema.parse({
      ...created,
      durationSec: end,
      tracks: [
        {
          id: 'main',
          name: 'Main',
          order: 0,
          kind: 'video',
          clips: clips.map((clip, index) => ({
            kind: 'video',
            source: {
              sourceType: 'library_asset',
              assetId: `asset-${index}`,
              renditionId: `v${index}`,
            },
            ...clip,
          })),
        },
        ...(overlayClips.length
          ? [{ id: 'above', name: 'Above', order: 1, kind: 'video', clips: overlayClips }]
          : []),
      ],
      transitions,
    });
    return buildTimelineEditorRenderPlan({
      project,
      jobInputs: clips.map((_, index) => ({
        sourceId: clips[index].id as string,
        sourceAssetId: `asset-${index}`,
        sourceRevision: `v${index}`,
        storage: { bucket: 'media-library', path: `brand/${index}.mp4` },
      })),
      signedUrls: new Map(
        clips.map((_, index) => [
          `media-library\nbrand/${index}.mp4`,
          `https://signed.example/${index}.mp4`,
        ]),
      ),
      signal: new AbortController().signal,
    });
  };

  it('hands a speed-ramped clip to the renderer as its curve, span and timeline length', async () => {
    const plan = await planFor([
      { id: 'ramped', timelineStartSec: 0, durationSec: 4, sourceInSec: 10, timeRemap: ramp },
    ]);
    expect(plan.items[0]).toMatchObject({
      itemId: 'ramped',
      durationSec: 4,
      trimStartSec: 10,
      trimEndSec: 12.4,
      timeRemap: ramp,
    });
    expect(plan.items[0]).not.toHaveProperty('reverse');
    expect(plan.items[0]?.effects?.speed).toBeUndefined();
  });

  it('hands a reversed clip over with its span and rate, and a plain clip with nothing extra', async () => {
    const plan = await planFor([
      {
        id: 'back',
        timelineStartSec: 0,
        durationSec: 2,
        sourceInSec: 5,
        playbackRate: 2,
        reverse: true,
      },
      { id: 'plain', timelineStartSec: 2, durationSec: 3, sourceInSec: 1 },
    ]);
    expect(plan.items[0]).toMatchObject({
      reverse: true,
      trimStartSec: 5,
      trimEndSec: 9,
      durationSec: 2,
    });
    expect(plan.items[0]?.effects?.speed).toBe(2);
    expect(plan.items[0]).not.toHaveProperty('timeRemap');
    expect(plan.items[1]).toMatchObject({ trimStartSec: 1, trimEndSec: 4 });
    expect(plan.items[1]).not.toHaveProperty('reverse');
    expect(plan.items[1]).not.toHaveProperty('timeRemap');
  });

  it('refuses a retimed clip on a lane above the main track instead of exporting it at plain speed', async () => {
    await expect(
      planFor(
        [{ id: 'base', timelineStartSec: 0, durationSec: 4, sourceInSec: 0 }],
        [],
        [
          {
            id: 'inset',
            kind: 'video',
            timelineStartSec: 0,
            durationSec: 2,
            reverse: true,
            source: { sourceType: 'library_asset', assetId: 'asset-0', renditionId: 'v0' },
          },
        ],
      ),
    ).rejects.toThrow('only the main track can render that');
  });

  it.each([
    ['blur', {}, 'blur', 0.5],
    ['whip', {}, 'whipLeft', 0.5],
    ['whip', { direction: 'right' }, 'whipRight', 0.5],
    ['whip', { direction: 'up' }, 'whipUp', 0.5],
    ['whip', { direction: 'down' }, 'whipDown', 0.5],
    ['zoom_blur', {}, 'zoomBlur', 0.5],
    ['glitch', {}, 'glitch', 0.5],
  ] as const)('maps a %s transition %j to %s and overlaps the clips by its length', async (transitionType, parameters, expected, durationSec) => {
    const plan = await planFor(
      [
        { id: 'a', timelineStartSec: 0, durationSec: 4 },
        { id: 'b', timelineStartSec: 4 - durationSec, durationSec: 4 },
      ],
      [
        {
          id: 't',
          trackId: 'main',
          fromClipId: 'a',
          toClipId: 'b',
          transitionType,
          durationSec,
          parameters,
        },
      ],
    );
    expect(plan.items[1]?.transition).toEqual({ type: expected, durationSec });
  });

  it('maps flash to a colour ramp on the cut, which keeps the clips butted', async () => {
    const plan = await planFor(
      [
        { id: 'a', timelineStartSec: 0, durationSec: 4 },
        { id: 'b', timelineStartSec: 4, durationSec: 4 },
      ],
      [
        {
          id: 't',
          trackId: 'main',
          fromClipId: 'a',
          toClipId: 'b',
          transitionType: 'flash',
          durationSec: 0.4,
        },
      ],
    );
    expect(plan.items[1]?.transition).toEqual({ type: 'flash', durationSec: 0.4 });
  });
});

// TH #25: a two-line hook_title exported with only its first line. The Backend's add_text now
// writes one text clip per template layer (primary at y 0.30, the second line 0.25 s later at
// y 0.37, on one text track; Backend editorOps/motion.test.ts). This pins the export side: both
// clips become burn-in cues that are live together, each at its own height, so the frame loop in
// appendRange draws both.
describe('a two-line hook_title in the export plan', () => {
  it('turns both template layers into concurrent cues at their own heights', async () => {
    globalThis.fetch = (async () =>
      new Response(new Blob(['media-bytes'], { type: 'video/mp4' }), {
        status: 200,
      })) as typeof fetch;
    const created = createEditorProjectV2({
      projectId: '00000000-0000-4000-8000-000000000325',
      title: 'Hook title',
      width: 1080,
      height: 1920,
      now: '2026-11-23T12:00:00.000Z',
    });
    const layer = (id: string, text: string, startSec: number, y: number) => ({
      id,
      kind: 'text',
      name: id === 'hook' ? 'Hook title' : 'Hook title (second line)',
      tags: ['template:hook_title'],
      timelineStartSec: startSec,
      durationSec: 3 - startSec,
      text,
      style: { fontFamily: 'Inter', fontSizePx: 96, fontWeight: 800, color: '#ffffff' },
      transform: { position: { x: 0.5, y, unit: 'normalized' } },
    });
    const project = editorProjectV2Schema.parse({
      ...created,
      durationSec: 3,
      tracks: [
        {
          id: 'v1',
          name: 'V1',
          order: 0,
          kind: 'video',
          clips: [
            {
              id: 'shot',
              timelineStartSec: 0,
              durationSec: 3,
              kind: 'video',
              source: { sourceType: 'library_asset', assetId: 'asset-shot', renditionId: 'v' },
            },
          ],
        },
        {
          id: 'titles',
          name: 'Titles',
          order: 1,
          kind: 'text',
          clips: [
            layer('hook', 'STOP SCROLLING', 0, 0.3),
            layer('hook:second', 'the second line', 0.25, 0.37),
          ],
        },
      ],
    });
    const plan = await buildTimelineEditorRenderPlan({
      project,
      jobInputs: [
        {
          sourceId: 'shot',
          sourceAssetId: 'asset-shot',
          sourceRevision: 'v',
          storage: { bucket: 'media-library', path: 'brand/shot.bin' },
        },
      ],
      signedUrls: new Map([['media-library\nbrand/shot.bin', 'https://signed.example/shot']]),
      signal: new AbortController().signal,
    });
    const live = findActiveCues(plan.captionCues, 1);
    expect(live.map((cue) => cue.words.map((word) => word.text).join(' '))).toEqual([
      'STOP SCROLLING',
      'the second line',
    ]);
    const heights = live.map((cue) => resolveTransformAt(cue.motion, 1 - cue.startSec).offsetY);
    expect(heights[0]).not.toBeCloseTo(heights[1] ?? 0, 3);
    // Before the second line's delay only the first is live.
    expect(findActiveCues(plan.captionCues, 0.1).map((cue) => cue.id)).toEqual(['hook']);
  });
});

describe('gaps, tails and refusals in the render plan', () => {
  const painted: string[] = [];
  const hadCanvas = 'OffscreenCanvas' in globalThis;
  let fetched: string[] = [];
  beforeEach(() => {
    painted.length = 0;
    fetched = [];
    globalThis.fetch = (async (url: string | URL | Request) => {
      fetched.push(String(url));
      return new Response(new Blob(['media'], { type: 'video/mp4' }), { status: 200 });
    }) as typeof fetch;
    if (hadCanvas) return;
    Object.assign(globalThis, {
      OffscreenCanvas: class {
        getContext() {
          return {
            set fillStyle(value: string) {
              painted.push(value);
            },
            fillRect() {},
          };
        }
        async convertToBlob() {
          return new Blob(['png'], { type: 'image/png' });
        }
      },
    });
  });
  afterEach(() => {
    if (!hadCanvas) Reflect.deleteProperty(globalThis, 'OffscreenCanvas');
  });

  type Shot = { id: string; timelineStartSec: number; durationSec: number } & Record<
    string,
    unknown
  >;
  const shot = (
    id: string,
    timelineStartSec: number,
    durationSec: number,
    over: Record<string, unknown> = {},
  ): Shot => ({
    id,
    kind: 'video',
    timelineStartSec,
    durationSec,
    source: { sourceType: 'library_asset', assetId: 'asset', renditionId: 'v1' },
    ...over,
  });
  const join = (fromClipId: string, toClipId: string, over: Record<string, unknown> = {}) => ({
    id: `${fromClipId}-${toClipId}`,
    trackId: 'main',
    fromClipId,
    toClipId,
    transitionType: 'crossfade',
    durationSec: 0.5,
    ...over,
  });
  const lane = (id: string, order: number, clips: unknown[], kind = 'video') => ({
    id,
    name: id,
    order,
    kind,
    clips,
  });
  const planOf = (input: {
    main: Shot[];
    durationSec: number;
    transitions?: unknown[];
    lanes?: unknown[];
  }) => {
    const created = createEditorProjectV2({
      projectId: '00000000-0000-4000-8000-000000000888',
      title: 'Gaps',
      width: 1080,
      height: 1920,
      now: '2026-12-23T12:00:00.000Z',
    });
    const project = editorProjectV2Schema.parse({
      ...created,
      durationSec: input.durationSec,
      tracks: [lane('main', 0, input.main), ...(input.lanes ?? [])],
      transitions: input.transitions ?? [],
    });
    return buildTimelineEditorRenderPlan({
      project,
      jobInputs: project.tracks.flatMap((track) =>
        track.clips.map((clip) => ({
          sourceId: clip.id,
          sourceAssetId: 'asset',
          sourceRevision: 'v1',
          storage: { bucket: 'media-library', path: 'brand/interview.mp4' },
        })),
      ),
      signedUrls: new Map([
        ['media-library\nbrand/interview.mp4', 'https://signed.example/interview.mp4'],
      ]),
      signal: new AbortController().signal,
    });
  };
  const layout = (plan: Awaited<ReturnType<typeof planOf>>) =>
    plan.items.map((item) => [item.itemId, item.kind, item.startSec, item.durationSec]);
  const refuses = async (input: Parameters<typeof planOf>[0], message: string) => {
    await expect(planOf(input)).rejects.toThrow(message);
    expect(fetched).toEqual([]);
  };

  it('keeps every clip at its authored start with the canvas in the gaps', async () => {
    const plan = await planOf({
      main: [shot('a', 1, 2), shot('b', 3, 1), shot('c', 5.5, 2)],
      durationSec: 9,
    });
    expect(layout(plan)).toEqual([
      ['canvas-background:a', 'image', 0, 1],
      ['a', 'video', 1, 2],
      ['b', 'video', 3, 1],
      ['canvas-background:c', 'image', 4, 1.5],
      ['c', 'video', 5.5, 2],
      ['canvas-background', 'image', 7.5, 1.5],
    ]);
    // One swatch serves every gap.
    expect(painted).toHaveLength(1);
  });

  it('renders the canvas for the whole of an edit with nothing on the main track', async () => {
    const plan = await planOf({ main: [], durationSec: 3 });
    expect(layout(plan)).toEqual([['canvas-background', 'image', 0, 3]]);
  });

  it('leaves the hole a disabled clip makes', async () => {
    const plan = await planOf({
      main: [shot('a', 0, 2), shot('off', 2, 2, { enabled: false }), shot('c', 4, 1)],
      durationSec: 5,
    });
    expect(layout(plan)).toEqual([
      ['a', 'video', 0, 2],
      ['canvas-background:c', 'image', 2, 2],
      ['c', 'video', 4, 1],
    ]);
  });

  it('keeps a crossfade beside a gap elsewhere', async () => {
    const plan = await planOf({
      main: [shot('a', 0, 2), shot('b', 1.5, 2), shot('c', 5, 1)],
      durationSec: 6,
      transitions: [join('a', 'b')],
    });
    expect(layout(plan)).toEqual([
      ['a', 'video', 0, 2],
      ['b', 'video', 1.5, 2],
      ['canvas-background:c', 'image', 3.5, 1.5],
      ['c', 'video', 5, 1],
    ]);
    expect(plan.items[1].transition).toEqual({ type: 'crossDissolve', durationSec: 0.5 });
    expect(plan.items[3].transition).toBeUndefined();
  });

  it('refuses an overlap no transition explains', async () => {
    await refuses(
      { main: [shot('a', 0, 2), shot('b', 1.5, 2)], durationSec: 3.5 },
      'Primary clip "b" starts at 1.5s; the canonical sequence requires 2s.',
    );
  });

  it('refuses a transition stretched over a gap', async () => {
    await refuses(
      {
        main: [shot('a', 0, 2), shot('b', 3, 2)],
        durationSec: 5,
        transitions: [join('a', 'b')],
      },
      'the canonical sequence requires 1.5s',
    );
  });

  it('refuses a transition between clips that are not neighbours', async () => {
    await refuses(
      {
        main: [shot('a', 0, 2), shot('b', 2, 2), shot('c', 4, 2)],
        durationSec: 6,
        transitions: [join('a', 'c')],
      },
      'Transition "a-c" joins "a" and "c", which are not neighbours on the main track.',
    );
  });

  it('refuses a clip shorter than its two transitions', async () => {
    await refuses(
      {
        main: [shot('a', 0, 2), shot('b', 1.5, 0.8), shot('c', 1.8, 2)],
        durationSec: 3.8,
        transitions: [join('a', 'b'), join('b', 'c')],
      },
      'Clip "b" is 0.8s long, shorter than its transitions (0.5s in, 0.5s out).',
    );
  });

  it('refuses a transition above the main track', async () => {
    await refuses(
      {
        main: [shot('a', 0, 4)],
        lanes: [lane('above', 1, [shot('x', 0, 2), shot('y', 1.5, 2)])],
        durationSec: 4,
        transitions: [join('x', 'y', { trackId: 'above' })],
      },
      'Transition "x-y" is on a track above the main video track',
    );
  });

  const effect = (effectType: string, effectId: string, enabled = true) => ({
    id: `fx-${effectId}`,
    effectType,
    effectId,
    enabled,
  });

  it('names an effect the export would silently leave out', async () => {
    for (const unsupported of [
      effect('stabilize', 'steady'),
      effect('beauty', 'smooth-skin'),
      effect('custom', 'hologram'),
    ])
      await refuses(
        { main: [shot('a', 0, 2, { effects: [unsupported] })], durationSec: 2 },
        `Clip "a" has effects this export cannot render: ${unsupported.effectId}.`,
      );
  });

  it('still exports disabled effects and every look the renderer draws', async () => {
    const plan = await planOf({
      main: [
        shot('a', 0, 2, {
          effects: [
            effect('stabilize', 'steady', false),
            effect('custom', 'vignette'),
            effect('color_adjustment', 'manual'),
            effect('background_removal', 'green'),
          ],
        }),
      ],
      durationSec: 2,
    });
    expect(plan.items).toHaveLength(1);
  });

  it('refuses an effect track instead of exporting without it', async () => {
    await refuses(
      {
        main: [shot('a', 0, 2)],
        lanes: [
          lane(
            'fx',
            1,
            [
              {
                id: 'glow',
                kind: 'effect',
                timelineStartSec: 0,
                durationSec: 1,
                effect: effect('video_filter', 'vivid'),
              },
            ],
            'effect',
          ),
        ],
        durationSec: 2,
      },
      'Effect track "fx": effect tracks are not supported yet.',
    );
  });
});
