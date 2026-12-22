// The visual compare through the real History panel over a stubbed fetch: the changed parts by name
// beside the stills, the bounded reads again while a still is pending, and where focus lands.
import { afterEach, expect, mock, test } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@/components/library/__tests__/renderWithCreativeI18n';
import { type ForgeVisual, STILL_WAITS_MS, stillPending } from './visual';

mock.module('@/lib/supabase/client', () => ({
  createSupabaseBrowserClient: () => ({
    auth: {
      getSession: async () => ({ data: { session: { access_token: 't' } } }),
    },
  }),
}));
const { TemplateHistoryPanel } = await import('@/components/forge/TemplateHistoryPanel');

const realFetch = globalThis.fetch;
afterEach(() => {
  cleanup();
  globalThis.fetch = realFetch;
});
const brandId = '22222222-2222-4222-8222-222222222222';
const assetId = '33333333-3333-4333-8333-333333333333';
const [v1, v2] = ['01a26632-0000-7000-8000-000000000001', '01a26632-0000-7000-8000-000000000002'];
const versions = [
  {
    id: v2,
    parent: v1,
    merge: null,
    by: 'ana',
    at: '2026-12-08T10:00:00Z',
    refs: ['published'],
  },
  {
    id: v1,
    parent: null,
    merge: null,
    by: 'ana',
    at: '2026-12-07T10:00:00Z',
    refs: [],
  },
];
const trees = {
  from: { id: v1, tree: 'a'.repeat(64) },
  to: { id: v2, tree: 'b'.repeat(64) },
};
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
type State = 'pending' | 'ready' | 'missing';
/** A compare answer as forge-store gives it: `visual` once both stills are in, each side's state. */
const answer = (visual: ForgeVisual | null, state: State = visual ? 'ready' : 'pending') => ({
  ...trees,
  files: [],
  changes: [change],
  visual,
  stills: {
    from: { tree: trees.from.tree, state },
    to: { tree: trees.to.tree, state },
  },
});

/**
 * The panel over a stub whose n-th read of the picked pair's compare answers `diffs[n]` (the last
 * one again past the end), with both versions picked. Returns the reads of that compare.
 */
async function compare(diffs: unknown[]) {
  const reads: string[] = [];
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = new URL(String(input), 'http://localhost');
    const action = decodeURIComponent(url.pathname.split('/vcs/')[1] ?? '');
    const pair = url.searchParams.get('from') === v1 && url.searchParams.get('to') === v2;
    if (action === 'diff' && pair) reads.push(action);
    const body =
      action === 'graph'
        ? { versions }
        : action === 'diff' && pair
          ? diffs[Math.min(reads.length, diffs.length) - 1]
          : action === 'diff'
            ? { files: [], changes: [] }
            : {};
    return new Response(JSON.stringify(body), { status: 200 });
  }) as typeof fetch;
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <TemplateHistoryPanel brandId={brandId} assetId={assetId} />
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByRole('button', { name: 'Versions' }));
  fireEvent.click(await screen.findByRole('checkbox', { name: v2 }));
  fireEvent.click(screen.getByRole('checkbox', { name: v1 }));
  await waitFor(() => expect(reads.length).toBe(1));
  return reads;
}
const visualCompare = () => screen.findByRole('region', { name: 'Visual compare' });
const wholeWait = STILL_WAITS_MS.reduce((sum, ms) => sum + ms, 0);

test('a pending still is read again until it is in: the parts by name, both stills, the areas outlined', async () => {
  const reads = await compare([answer(null), answer(null), answer(compared)]);
  const section = await visualCompare();
  expect(section.textContent).toContain('Rendering stills of both versions.');
  expect(section.textContent).toContain('Cargo empresa › Source Text: Founder → S1 one');
  // The answer takes focus: the visual part, inside the compare.
  await waitFor(() => expect(document.activeElement).toBe(section));
  await waitFor(
    () =>
      expect(section.textContent).toContain('12 pixels changed (1.17% of the frame) in 1 area.'),
    { timeout: wholeWait + 1000 },
  );
  expect(reads.length).toBe(3);
  const images = [...section.querySelectorAll('img')];
  expect(images.map((img) => [img.alt, img.getAttribute('src')])).toEqual([
    ['Before', 'https://stills.example/from.png'],
    ['After', 'https://stills.example/to.png'],
  ]);
  expect(section.querySelectorAll('rect').length).toBe(2);
});

test('the reads again are bounded; Check again waits once more', async () => {
  const reads = await compare([answer(null)]);
  const section = await visualCompare();
  await screen.findByRole('button', { name: 'Check again' }, { timeout: wholeWait + 1000 });
  expect(reads.length).toBe(1 + STILL_WAITS_MS.length);
  expect(section.textContent).toContain('The stills are taking longer than usual');
  expect(section.textContent).toContain('Cargo empresa › Source Text');
  fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
  await waitFor(() => expect(section.textContent).toContain('Rendering stills of both versions.'));
  await screen.findByRole('button', { name: 'Check again' }, { timeout: wholeWait + 1000 });
  expect(reads.length).toBe(1 + 2 * STILL_WAITS_MS.length);
}, 10_000);

test('checking again replaces a failed comparison with the recovered stills', async () => {
  const reads = await compare([
    answer({ ...compared, error: { code: 'OBJECT_NOT_FOUND' } }),
    answer(compared),
  ]);
  fireEvent.click(await screen.findByRole('button', { name: 'Check again' }));
  await waitFor(() => expect(screen.getAllByRole('img')).toHaveLength(2));
  expect(reads).toHaveLength(2);
});

test('incomplete history cannot rule out earlier edits', async () => {
  globalThis.fetch = (async (input: string | URL | Request) => {
    const data = String(input).includes('/vcs/blame')
      ? { at: v2, targets: {}, unrecorded: [v1] }
      : { versions };
    return new Response(JSON.stringify(data));
  }) as typeof fetch;
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TemplateHistoryPanel brandId={brandId} assetId={assetId} />
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByRole('button', { name: 'Who changed what' }));
  expect(await screen.findByText(/Some versions lack edit records/)).toBeTruthy();
  expect(screen.queryByText(/Nothing has been changed by hand/)).toBeNull();
});

test('a refused still ends retries even when the other side is pending', async () => {
  const data = answer(null);
  const stills = { ...data.stills, from: { state: 'refused', refused: 'text:font:missing:Inter' } };
  const reads = await compare([{ ...data, stills }]);
  expect(await screen.findByText('text:font:missing:Inter')).toBeTruthy();
  await new Promise((resolve) => setTimeout(resolve, (STILL_WAITS_MS[0] ?? 0) + 100));
  expect(reads).toHaveLength(1);
});

test('missing previews are explicit and never cause background polling', async () => {
  const reads = await compare([answer(null, 'missing')]);
  const section = screen.getByRole('region', { name: 'Compare' });
  await waitFor(() => expect(section.textContent).toContain('Cargo empresa › Source Text'));
  expect(section.textContent).toContain('A preview is missing');
  await new Promise((resolve) => setTimeout(resolve, (STILL_WAITS_MS[0] ?? 0) + 100));
  expect(reads.length).toBe(1);
});

test('pending is what the answer says: a side being made, else (older answers) both trees named', () => {
  expect(stillPending(answer(null))).toBe(true);
  expect(stillPending(answer(null, 'missing'))).toBe(false);
  expect(stillPending(answer(compared))).toBe(false);
  expect(stillPending({ ...trees, visual: null })).toBe(true);
  expect(stillPending({ from: null, to: trees.to, visual: null })).toBe(false);
});

test('search opens the named nested edit and compares its exact parent and version', async () => {
  const query = 'tag:approved part:headline';
  const reads: string[] = [];
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = new URL(String(input), 'http://localhost');
    const action = url.pathname.split('/vcs/')[1];
    const params = url.searchParams;
    let data: unknown = {};
    if (action === 'graph') data = { versions };
    if (action === 'branches') data = { branches: [] };
    if (action === 'search' && params.get('q') === query) {
      data = {
        results: [
          {
            ...versions[0],
            versionId: v2,
            message: 'New price',
            matches: [{ field: 'part', value: 'Story › Headline' }],
          },
        ],
      };
    }
    if (action === 'diff') {
      reads.push([params.get('from'), params.get('to'), params.get('preview')].join('/'));
      data = {
        ...answer(compared),
        changes: [{ ...change, paths: ['Story › Title card › Headline'] }],
      };
    }
    return new Response(JSON.stringify(data), { status: 200 });
  }) as typeof fetch;
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <TemplateHistoryPanel brandId={brandId} assetId={assetId} />
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByRole('button', { name: 'Search history' }));
  fireEvent.change(await screen.findByRole('textbox', { name: /Search messages/ }), {
    target: { value: query },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Search' }));
  const open = await screen.findByRole('button', {
    name: `Open New price ${v2.slice(-8)}`,
  });
  expect(screen.getByText(/Story › Headline/)).toBeTruthy();
  expect(reads).toHaveLength(0);
  open.focus();
  fireEvent.click(open);
  const compare = await visualCompare();
  expect(compare.textContent).toContain('Story › Title card › Headline');
  expect(compare.querySelectorAll('img')).toHaveLength(2);
  await waitFor(() => expect(document.activeElement).toBe(compare));
  expect(reads).toEqual([`${v1}/${v2}/inline`]);
});
