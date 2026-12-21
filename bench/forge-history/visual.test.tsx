// history/visual.tsx through the real History panel: the compare's stills, their pending state and
// a refused compare. Lives beside the driver because the shell that wrote it was fenced to this
// directory; its home is src/components/forge/history/visual.test.tsx.
import { afterEach, expect, test } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { type ForgeVisual, stillPending } from '@/components/forge/history/visual';
import { forgeQueryKeys } from '@/components/forge/queryKeys';
import {
  type ForgeGraphVersion,
  TemplateHistoryPanel,
} from '@/components/forge/TemplateHistoryPanel';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@/components/library/__tests__/renderWithCreativeI18n';

/** Every History section starts closed (history/fold.tsx); these tests read each one open. */
const openSections = () => {
  for (const heading of document.querySelectorAll('section > h3 > button[aria-expanded="false"]'))
    fireEvent.click(heading);
};

afterEach(cleanup);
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

/** The panel with the compare of v1 → v2 answered by `visual`, and both versions picked. */
async function compare(visual: ForgeVisual | null) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(key('graph'), { versions });
  client.setQueryData(key('proposals'), { proposals: [] });
  client.setQueryData(key('upstream'), { state: 'none' });
  client.setQueryData(key('diff', v1, v2), { ...trees, files: [], semantic: null, visual });
  render(
    <QueryClientProvider client={client}>
      <TemplateHistoryPanel brandId={brandId} assetId={assetId} />
    </QueryClientProvider>,
  );
  openSections();
  expect(screen.queryByRole('region', { name: 'Visual compare' })).toBeNull();
  fireEvent.click(screen.getByRole('checkbox', { name: v2 }));
  fireEvent.click(screen.getByRole('checkbox', { name: v1 }));
  return waitFor(() => screen.getByRole('region', { name: 'Visual compare' }));
}

test('a compare with stills shows both, the changed areas outlined, and how much changed', async () => {
  const section = await compare({
    from: { blob: 'c'.repeat(64), url: 'https://stills.example/from.png' },
    to: { blob: 'd'.repeat(64), url: 'https://stills.example/to.png' },
    width: 32,
    height: 32,
    changed: 12,
    ratio: 12 / 1024,
    boxes: [[5, 6, 4, 3]],
  });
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

test('while a still is being made the compare says so', async () => {
  const section = await compare(null);
  expect(section.textContent).toContain('Rendering stills of both versions.');
  expect(stillPending({ ...trees, visual: null })).toBe(true);
  expect(stillPending({ from: null, to: trees.to, visual: null })).toBe(false);
});

test('stills that cannot be compared name the reason and offer to check again', async () => {
  const section = await compare({
    from: { blob: 'c'.repeat(64) },
    to: { blob: 'e'.repeat(64) },
    error: { code: 'OBJECT_NOT_FOUND', message: 'not stored' },
  });
  expect(section.textContent).toContain('The stills could not be compared. OBJECT_NOT_FOUND');
  expect(screen.getByRole('button', { name: 'Check again' })).toBeTruthy();
});

test('deselecting a version clears the visual compare', async () => {
  await compare(null);
  fireEvent.click(screen.getByRole('checkbox', { name: v1 }));
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Visual compare' })).toBeNull());
});
