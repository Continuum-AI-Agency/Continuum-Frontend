// A frame drawn from only the sources on screen is the frame drawn from all of them. Runs the
// render plan and the compositor against the stand-in Mediabunny; pixels are compared on a real
// browser by Continuum-Render/src/timelineFrame.bench.ts.

import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import {
  createEditorProjectV2,
  type EditorProjectV2,
  editorClipIdsShownAt,
  editorProjectV2Schema,
} from '@continuum/contracts';
import { buildTimelineEditorRenderPlan } from '@/lib/client-render/executors/timelineEditor';
import { withAbsentSources } from './absentSources';
import { renderTimeline } from './composeTimeline';
import { fakeMediabunny } from './fakeMediabunny.testkit';

const FPS = 30;
const source = (id: string) => ({
  sourceType: 'library_asset',
  assetId: `asset-${id}`,
  renditionId: `version-${id}`,
});
const clip = (
  kind: string,
  id: string,
  timelineStartSec: number,
  durationSec: number,
  over = {},
) => ({
  id,
  kind,
  timelineStartSec,
  durationSec,
  ...(kind === 'nested_sequence' ? {} : { source: source(id) }),
  ...over,
});
const track = (kind: string, id: string, order: number, clips: unknown[]) => ({
  id,
  name: id,
  kind,
  order,
  clips,
});
const image = { mediaKind: 'image' };

/** A cut, a crossfade, a dip, a gap, two layers above, a nested card and music. */
const base = createEditorProjectV2({ projectId: 'p', title: 'T', width: 1920, height: 1080 });
const PROJECT: EditorProjectV2 = editorProjectV2Schema.parse({
  ...base,
  exportSettings: { ...base.exportSettings, frameRate: { numerator: FPS, denominator: 1 } },
  durationSec: 6.2,
  tracks: [
    track('video', 'main', 0, [
      clip('video', 'a', 0, 1.017),
      clip('video', 'b', 1.017, 1.5, { sourceInSec: 3 }),
      clip('video', 'c', 2.017, 1),
      clip('video', 'd', 3.017, 0.983),
      clip('video', 'e', 4.5, 1),
    ]),
    track('video', 'angle', 1, [clip('video', 'cam2', 0.7, 0.6)]),
    track('overlay', 'logos', 2, [clip('overlay', 'logo', 2.2, 1.111111, image)]),
    track('nested_sequence', 'cards', 3, [
      clip('nested_sequence', 'card', 4.2, 1.2, { sequenceId: 'inner', playbackRate: 1.5 }),
    ]),
    track('audio', 'music-lane', 4, [clip('audio', 'music', 0, 6)]),
  ],
  transitions: [
    {
      id: 'x1',
      trackId: 'main',
      fromClipId: 'b',
      toClipId: 'c',
      transitionType: 'crossfade',
      durationSec: 0.5,
    },
    {
      id: 'x2',
      trackId: 'main',
      fromClipId: 'c',
      toClipId: 'd',
      transitionType: 'dip_to_black',
      durationSec: 0.4,
    },
  ],
  nestedSequences: [
    {
      id: 'inner',
      name: 'Card',
      durationSec: 1.8,
      canvas: { width: 400, height: 400 },
      tracks: [
        track('overlay', 'inner-lane', 0, [
          clip('overlay', 'inner-1', 0, 0.9, image),
          clip('overlay', 'inner-2', 0.9, 0.9, image),
        ]),
      ],
    },
  ],
});
const LIBRARY_CLIPS = [...PROJECT.tracks, ...PROJECT.nestedSequences.flatMap((s) => s.tracks)]
  .flatMap((lane) => lane.clips)
  .flatMap((entry) => ('source' in entry ? [entry.id] : []));

let fake: ReturnType<typeof fakeMediabunny>;
const originalFetch = globalThis.fetch;
beforeEach(() => {
  fake = fakeMediabunny();
  fake.install();
});
afterEach(() => {
  fake.restore();
  globalThis.fetch = originalFetch;
});

/** The layers a frame request draws at `sec` when Render is sent only the sources in `sent`. */
async function frame(sec: number, sent: Iterable<string>) {
  fake.restore();
  fake = fakeMediabunny();
  fake.install();
  const downloaded: string[] = [];
  globalThis.fetch = (async (url: string) => {
    if (url.startsWith('data:')) return originalFetch(url);
    downloaded.push(url);
    const blob = fake.addSource({ name: url, durationSec: 60 });
    return { ok: true, blob: async () => blob };
  }) as unknown as typeof fetch;
  const ids = [...sent];
  const { inputs, urls } = withAbsentSources(
    PROJECT,
    ids.map((id) => ({
      sourceId: id,
      sourceAssetId: `asset-${id}`,
      sourceRevision: `version-${id}`,
      storage: { bucket: 'library', path: id },
    })),
    Object.fromEntries(ids.map((id) => [`library\n${id}`, id])),
  );
  const { captionFonts: _fonts, ...plan } = await buildTimelineEditorRenderPlan({
    project: PROJECT,
    jobInputs: inputs,
    signedUrls: new Map(Object.entries(urls)),
    signal: new AbortController().signal,
  });
  await renderTimeline(fake.mb, {
    ...plan,
    frameRate: FPS,
    frameTimeSec: sec,
    targetWidth: 1920,
    targetHeight: 1080,
    container: 'webm',
  });
  return { layers: fake.log.snapshots[0], downloaded };
}
const onScreenAt = (sec: number) => {
  const shown = editorClipIdsShownAt(PROJECT, sec);
  return LIBRARY_CLIPS.filter((id) => shown.has(id));
};

describe('a frame from only the sources on screen', () => {
  it('draws the same layers as a frame from every source, at every tick', async () => {
    const seen = new Set<string>();
    for (let tick = 0; tick < 6.2 * FPS; tick += 1) {
      const sec = tick / FPS;
      const sent = onScreenAt(sec);
      const all = await frame(sec, LIBRARY_CLIPS);
      const some = await frame(sec, sent);
      expect(some.layers).toEqual(all.layers);
      expect(some.downloaded.toSorted()).toEqual(sent.toSorted());
      for (const id of sent) seen.add(id);
    }
    // Every picture clip had its turn; the music never did.
    expect([...seen].toSorted()).toEqual(LIBRARY_CLIPS.filter((id) => id !== 'music').toSorted());
  });

  it('sends no source the frame could do without, and names one that is missing', async () => {
    // A cut, inside the crossfade, inside the dip, under the logo, the gap, and the nested card.
    for (const sec of [1.034, 2.2, 3, 2.5, 4.1, 4.3, 5.1]) {
      const sent = onScreenAt(sec);
      for (const missing of sent)
        await expect(
          frame(
            sec,
            sent.filter((id) => id !== missing),
          ),
        ).rejects.toThrow(`Render source for clip "${missing}" is missing.`);
    }
  });

  it('takes both sides of a transition and only the clip coming in at a cut', () => {
    expect(onScreenAt(2.3)).toEqual(['b', 'c', 'logo']);
    expect(onScreenAt(1.034)).toEqual(['b', 'cam2']);
    expect(onScreenAt(4.1)).toEqual([]);
  });

  it('gives an export no stand-in: a source it was not sent is still an error', async () => {
    await expect(
      buildTimelineEditorRenderPlan({
        project: PROJECT,
        jobInputs: [],
        signedUrls: new Map(),
        signal: new AbortController().signal,
      }),
    ).rejects.toThrow('is missing');
  });
});
