// history/visual.tsx through the real History panel: the compare's stills, a still it lacks asked
// for once per version, a refused still's reason, a deployment without stills, and the bounded wait
// on a still being drawn. Lives beside the driver because the shell that wrote it was fenced to this
// directory; its home is src/components/forge/history/visual.test.tsx.
import { afterEach, expect, mock, test } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ForgeVisual, StillState, VisualDiff } from '@/components/forge/history/visual';
import { forgeQueryKeys } from '@/components/forge/queryKeys';
import type { ForgeGraphVersion } from '@/components/forge/TemplateHistoryPanel';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@/components/library/__tests__/renderWithCreativeI18n';

mock.module('@/lib/supabase/client', () => ({
  createSupabaseBrowserClient: () => ({
    auth: { getSession: async () => ({ data: { session: { access_token: 'test' } } }) },
  }),
}));
const { followStills, STILL_BACKOFF_MS, STILL_WAIT_FOR_MS, stillPending } = await import(
  '@/components/forge/history/visual'
);
const { TemplateHistoryPanel } = await import('@/components/forge/TemplateHistoryPanel');

/** Every History section starts closed (history/fold.tsx); these tests read each one open. */
const openSections = () => {
  for (const heading of document.querySelectorAll('section > h3 > button[aria-expanded="false"]'))
    fireEvent.click(heading);
};

const realFetch = globalThis.fetch;
afterEach(() => {
  cleanup();
  globalThis.fetch = realFetch;
});
const brandId = '22222222-2222-4222-8222-222222222222';
const assetId = '33333333-3333-4333-8333-333333333333';
const [v1, v2] = ['aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002'];
const key = (action: string, ...rest: string[]) =>
  forgeQueryKeys.forgeHistory(brandId, assetId, action, ...rest);
const versions: ForgeGraphVersion[] = [
  { id: v2, parent: v1, merge: null, by: 'ana', at: '2026-12-08T10:00:00Z', refs: ['published'] },
  { id: v1, parent: null, merge: null, by: 'ana', at: '2026-12-07T10:00:00Z', refs: [] },
];
const trees = { from: { id: v1, tree: 'a'.repeat(64) }, to: { id: v2, tree: 'b'.repeat(64) } };
const change = {
  comp: 'Main',
  layer: 'Cargo empresa',
  property: 'Source Text',
  before: 'Founder',
  after: 'S1 one',
};
const compared: ForgeVisual = {
  from: { blob: 'c'.repeat(64), url: 'https://stills.example/from.png' },
  to: { blob: 'd'.repeat(64), url: 'https://stills.example/to.png' },
  width: 32,
  height: 32,
  changed: 12,
  ratio: 12 / 1024,
  boxes: [[5, 6, 4, 3]],
};
const ready = (side: 'from' | 'to'): StillState => ({
  tree: trees[side].tree,
  state: 'ready',
  url: compared[side].url,
  width: 32,
  height: 32,
  blob: compared[side].blob,
});
const refused = (side: 'from' | 'to', font: string): StillState => ({
  tree: trees[side].tree,
  state: 'refused',
  refused: `text:font:missing:${font}`,
  comp: 'Main',
});
const state = (side: 'from' | 'to', s: 'pending' | 'missing'): StillState => ({
  tree: trees[side].tree,
  state: s,
});
/** A compare answer as forge-store gives it: the parts by name, the visual part, each side's still. */
const answer = (visual: ForgeVisual | null, stills: { from: StillState; to: StillState }) => ({
  ...trees,
  files: [],
  changes: [change],
  visual,
  stills,
});
const both = answer(compared, { from: ready('from'), to: ready('to') });

type Reply = { status: number; body: unknown };
/**
 * A stub Backend: the n-th read of the picked pair's compare answers `diffs[n]` (the last one again
 * past the end), a still request answers `still(versionId)`, and the events long-poll holds until
 * the panel closes. Returns the compare's reads and the versions whose still was asked for.
 */
function backend(diffs: unknown[], still: (versionId: string) => Reply = () => ({ status: 200, body: {} })) {
  const seen = { reads: 0, asked: [] as string[] };
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost');
    if (url.pathname.endsWith('/forge/events'))
      return new Promise<Response>((_, reject) => {
        init?.signal?.addEventListener('abort', () =>
          reject(new DOMException('aborted', 'AbortError')),
        );
      });
    const action = decodeURIComponent(url.pathname.split('/vcs/')[1] ?? '');
    const asked = /^versions\/([^/]+)\/still$/.exec(action)?.[1];
    if (asked && init?.method === 'POST') {
      seen.asked.push(asked);
      const reply = still(asked);
      return Response.json(reply.body, { status: reply.status });
    }
    const pair = url.searchParams.get('from') === v1 && url.searchParams.get('to') === v2;
    if (action === 'diff' && pair) {
      seen.reads += 1;
      return Response.json({ data: diffs[Math.min(seen.reads, diffs.length) - 1] });
    }
    return Response.json({ data: action === 'diff' ? { files: [], changes: [] } : {} });
  }) as typeof fetch;
  return seen;
}

/** The panel with both versions picked; `first` seeds the compare's answer, else it is read. */
async function compare(first?: VisualDiff & Record<string, unknown>) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(key('graph'), { versions });
  client.setQueryData(key('proposals'), { proposals: [] });
  client.setQueryData(key('upstream'), { state: 'none' });
  if (first) client.setQueryData(key('diff', v1, v2), { files: [], semantic: null, ...first });
  render(
    <QueryClientProvider client={client}>
      <TemplateHistoryPanel brandId={brandId} assetId={assetId} />
    </QueryClientProvider>,
  );
  openSections();
  expect(screen.queryByRole('region', { name: 'Visual compare' })).toBeNull();
  fireEvent.click(screen.getByRole('checkbox', { name: v2 }));
  fireEvent.click(screen.getByRole('checkbox', { name: v1 }));
}
const visualCompare = () => waitFor(() => screen.getByRole('region', { name: 'Visual compare' }));
const settle = (ms = 50) => new Promise((resolve) => setTimeout(resolve, ms));

test('a compare with stills shows both, the changed areas outlined, and how much changed', async () => {
  backend([]);
  await compare({ ...trees, visual: compared });
  const section = await visualCompare();
  expect(section.textContent).toContain('12 pixels changed (1.17% of the frame) in 1 area.');
  const images = [...section.querySelectorAll('img')];
  expect(images.map((img) => [img.alt, img.getAttribute('src')])).toEqual([
    ['Before', 'https://stills.example/from.png'],
    ['After', 'https://stills.example/to.png'],
  ]);
  const rects = [...section.querySelectorAll('rect')];
  expect(rects.length).toBe(2);
  expect(['x', 'y', 'width', 'height'].map((a) => rects[0]?.getAttribute(a))).toEqual([
    '5',
    '6',
    '4',
    '3',
  ]);
});

test('a missing still is asked for once, then the compare is read again and shows both', async () => {
  const seen = backend(
    [answer(null, { from: ready('from'), to: state('to', 'missing') }), both],
    () => ({ status: 200, body: { data: { tree: trees.to.tree, still: {}, rendered: true } } }),
  );
  await compare();
  const section = await visualCompare();
  await waitFor(() =>
    expect(section.textContent).toContain('12 pixels changed (1.17% of the frame) in 1 area.'),
  );
  expect(seen.asked).toEqual([v2]);
  expect(section.querySelectorAll('img').length).toBe(2);
  // The changed parts stay listed by name beside the stills.
  expect(screen.getByRole('region', { name: 'Compare' }).textContent).toContain(
    'Cargo empresa › Source Text: Founder → S1 one',
  );
  await settle();
  expect(seen.asked).toEqual([v2]);
});

test('a still refused for a font says which font the brand lacks, and Retry asks again', async () => {
  const stillRefused = answer(null, { from: ready('from'), to: refused('to', 'Inter-Light') });
  const seen = backend([stillRefused], () => ({
    status: 422,
    body: { error: 'STILL_REFUSED', detail: 'micro-render refused the still' },
  }));
  await compare();
  const section = await visualCompare();
  await waitFor(() =>
    expect(section.textContent).toContain(
      "Can't draw a preview: the font Inter-Light isn't in this brand's font library.",
    ),
  );
  expect(seen.asked).toEqual([v2]);
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  await waitFor(() => expect(seen.asked).toEqual([v2, v2]));
  await waitFor(() => expect(section.textContent).toContain('the font Inter-Light'));
});

test('a refusal that is not a font is shown as micro-render said it', async () => {
  backend([
    answer(null, {
      from: { tree: trees.from.tree, state: 'refused', refused: 'layer:effect:unsupported:Glow' },
      to: ready('to'),
    }),
  ], () => ({ status: 422, body: { error: 'STILL_REFUSED' } }));
  await compare();
  const section = await visualCompare();
  await waitFor(() =>
    expect(section.textContent).toContain("Can't draw a preview: layer:effect:unsupported:Glow"),
  );
});

test('a deployment without stills (STILLS_UNAVAILABLE) hides the visual part quietly; the parts stay listed', async () => {
  const seen = backend(
    [answer(null, { from: state('from', 'missing'), to: state('to', 'missing') })],
    () => ({ status: 502, body: { error: 'STILLS_UNAVAILABLE', detail: 'stills are not served here' } }),
  );
  await compare();
  await waitFor(() => expect(seen.asked.length).toBe(2));
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Visual compare' })).toBeNull());
  expect(screen.getByRole('region', { name: 'Compare' }).textContent).toContain(
    'Cargo empresa › Source Text: Founder → S1 one',
  );
  expect(screen.queryByRole('alert')).toBeNull();
});

test('a still being drawn is read again until it is in', async () => {
  const seen = backend([
    answer(null, { from: ready('from'), to: state('to', 'pending') }),
    both,
  ]);
  await compare();
  const section = await visualCompare();
  expect(section.textContent).toContain('Rendering stills of both versions.');
  await waitFor(
    () => expect(section.textContent).toContain('12 pixels changed'),
    { timeout: (STILL_BACKOFF_MS[0] ?? 0) + 1000 },
  );
  expect(seen.asked).toEqual([]);
});

test("fonts the Backend could not prepare are said, and Retry asks again", async () => {
  const seen = backend(
    [answer(null, { from: ready('from'), to: state('to', 'missing') })],
    () => ({ status: 502, body: { error: 'template_still_fonts_unprepared', detail: 'sign failed' } }),
  );
  await compare();
  const section = await visualCompare();
  await waitFor(() =>
    expect(section.textContent).toContain("The brand's fonts couldn't be prepared for the preview."),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  await waitFor(() => expect(seen.asked).toEqual([v2, v2]));
});

test("a refusal the compare has not recorded is read from the 422's evidence", async () => {
  backend([answer(null, { from: ready('from'), to: state('to', 'missing') })], () => ({
    status: 422,
    body: {
      error: 'STILL_REFUSED',
      detail: 'micro-render refused the still',
      evidence: { answer: { refused: 'text:font:missing:Poppins-Bold', comp: 'Main' } },
    },
  }));
  await compare();
  const section = await visualCompare();
  await waitFor(() =>
    expect(section.textContent).toContain(
      "Can't draw a preview: the font Poppins-Bold isn't in this brand's font library.",
    ),
  );
});

test('stills that cannot be compared name the reason and offer to check again', async () => {
  backend([]);
  await compare({
    ...trees,
    visual: {
      from: { blob: 'c'.repeat(64) },
      to: { blob: 'e'.repeat(64) },
      error: { code: 'OBJECT_NOT_FOUND', message: 'not stored' },
    },
  });
  const section = await visualCompare();
  expect(section.textContent).toContain('The stills could not be compared. OBJECT_NOT_FOUND');
  expect(screen.getByRole('button', { name: 'Check again' })).toBeTruthy();
});

test('deselecting a version clears the visual compare', async () => {
  backend([answer(null, { from: ready('from'), to: state('to', 'pending') })]);
  await compare();
  await visualCompare();
  fireEvent.click(screen.getByRole('checkbox', { name: v1 }));
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Visual compare' })).toBeNull());
});

/** followStills over a fake clock: each pause moves it on, each read answers `next()`. */
function fakeIo(next: () => VisualDiff, ask: (versionId: string) => Promise<unknown> = async () => ({})) {
  let now = 0;
  const log = { reads: 0, asked: [] as string[], waited: [] as number[] };
  return {
    log,
    io: {
      now: () => now,
      pause: async (ms: number) => {
        log.waited.push(ms);
        now += ms;
      },
      read: async () => {
        log.reads += 1;
        return next();
      },
      ask: (versionId: string) => {
        log.asked.push(versionId);
        return ask(versionId);
      },
    },
  };
}
const ids = { from: v1, to: v2 };

test('the wait on a still being drawn backs off and stops after about two minutes', async () => {
  const pending = answer(null, { from: ready('from'), to: state('to', 'pending') });
  const { io, log } = fakeIo(() => pending);
  const outcome = await followStills(pending, ids, io);
  expect(outcome.slow).toBe(true);
  expect(log.waited.slice(0, STILL_BACKOFF_MS.length)).toEqual(STILL_BACKOFF_MS);
  expect(log.waited.reduce((sum, ms) => sum + ms, 0)).toBe(STILL_WAIT_FOR_MS);
  expect(log.reads).toBe(log.waited.length);
  expect(log.reads).toBeLessThan(15);
  expect(log.asked).toEqual([]);
});

test('a still is asked for once per version, and a failed request is said, not asked again', async () => {
  const missing = answer(null, { from: state('from', 'missing'), to: state('to', 'missing') });
  const { io, log } = fakeIo(
    () => missing,
    async () => {
      throw Object.assign(new Error('render failed'), { code: 'STILL_RENDER_FAILED', status: 502 });
    },
  );
  const outcome = await followStills(missing, ids, io);
  expect(log.asked.sort()).toEqual([v1, v2].sort());
  expect(log.reads).toBe(1);
  expect(outcome.failed).toBe('render');
  expect(outcome.slow).toBe(false);
});

test("a 422's evidence names the refusal when the compare does not", async () => {
  const missing = answer(null, { from: ready('from'), to: state('to', 'missing') });
  const { io } = fakeIo(
    () => missing,
    async () => {
      throw Object.assign(new Error('refused'), {
        code: 'STILL_REFUSED',
        status: 422,
        evidence: { answer: { refused: 'text:font:missing:Poppins-Bold' } },
      });
    },
  );
  const outcome = await followStills(missing, ids, io);
  expect(outcome.refused).toEqual({ to: 'text:font:missing:Poppins-Bold' });
});

test('pending is what the answer says: a side being drawn, else (older answers) both trees named', () => {
  expect(stillPending(answer(null, { from: ready('from'), to: state('to', 'pending') }))).toBe(true);
  expect(stillPending(answer(null, { from: ready('from'), to: state('to', 'missing') }))).toBe(false);
  expect(stillPending(both)).toBe(false);
  expect(stillPending({ ...trees, visual: null })).toBe(true);
  expect(stillPending({ from: null, to: trees.to, visual: null })).toBe(false);
});
