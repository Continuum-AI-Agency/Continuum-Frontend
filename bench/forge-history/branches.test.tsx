// history/branches.tsx through the real History panel: the list with ahead/behind, the switch the
// versions follow, and what a refused write shows. Lives beside the driver because the shell that
// wrote it was fenced to this directory; its home is src/components/forge/history/branches.test.tsx.
import { afterEach, expect, mock, test } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { forgeQueryKeys } from '@/components/forge/queryKeys';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@/components/library/__tests__/renderWithCreativeI18n';

mock.module('@/lib/supabase/client', () => ({
  createSupabaseBrowserClient: () => ({
    auth: { getSession: async () => ({ data: { session: { access_token: 't' } } }) },
  }),
}));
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
const branchId = '44444444-4444-4444-8444-444444444444';
const id = (n: number) => `aaaaaaaa-0000-4000-8000-00000000000${n}`;
const key = (action: string) => forgeQueryKeys.forgeHistory(brandId, assetId, action);
// v1 ← v2 (published), v1 ← v3 ← v4 (the branch): two ahead, one behind.
const versions = [
  { id: id(4), parent: id(3), merge: null, by: 'ana', at: '2026-12-08T12:00:00Z', refs: [] },
  { id: id(3), parent: id(1), merge: null, by: 'ana', at: '2026-12-08T11:00:00Z', refs: [] },
  {
    id: id(2),
    parent: id(1),
    merge: null,
    by: 'ana',
    at: '2026-12-08T10:00:00Z',
    refs: ['published'],
  },
  { id: id(1), parent: null, merge: null, by: 'ana', at: '2026-12-07T10:00:00Z', refs: [] },
];
const branch = { id: branchId, name: 'summer', archivedAt: null };

/** The panel with its reads answered as listed, and every write answered by `write`. */
function panel(write: { status: number; body: unknown }) {
  const reads: Record<string, unknown> = {
    graph: { versions },
    branches: { branches: [{ branch, draft: id(4), published: null }] },
    proposals: { proposals: [] },
    upstream: { state: 'none' },
  };
  const sent: Array<{ method: string; body: unknown }> = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    if (method === 'GET') {
      const action = new URL(url, 'http://localhost').pathname.split('/vcs/')[1] ?? '';
      return new Response(JSON.stringify(reads[action] ?? {}), { status: 200 });
    }
    sent.push({ method, body: JSON.parse(String(init?.body ?? '{}')) });
    return new Response(JSON.stringify(write.body), { status: write.status });
  }) as typeof fetch;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  for (const [action, data] of Object.entries(reads)) client.setQueryData(key(action), data);
  render(
    <QueryClientProvider client={client}>
      <TemplateHistoryPanel brandId={brandId} assetId={assetId} />
    </QueryClientProvider>,
  );
  openSections();
  return { sent, section: screen.getByRole('region', { name: 'Branches' }) };
}
const versionBoxes = () =>
  within(screen.getByRole('region', { name: 'Versions' }))
    .queryAllByRole('checkbox')
    .map((b) => b.getAttribute('aria-label'));

test('each branch shows its head and how far it is from published; View narrows the versions', () => {
  const { section } = panel({ status: 200, body: {} });
  const row = within(section).getByText('summer').closest('li') as HTMLElement;
  expect(row.textContent).toContain(id(4).slice(-8));
  expect(row.textContent).toContain('2 ahead, 1 behind published');
  expect(versionBoxes()).toHaveLength(4);
  fireEvent.click(within(row).getByRole('button', { name: 'View' }));
  expect(versionBoxes()).toEqual([id(4), id(3), id(1)]);
  expect(section.textContent).toContain('Showing versions on summer.');
  fireEvent.click(within(row).getByRole('button', { name: 'View' }));
  expect(versionBoxes()).toHaveLength(4);
});

test('a branch is made from the picked version and archived by its id', async () => {
  const { sent, section } = panel({ status: 200, body: {} });
  fireEvent.change(within(section).getByRole('textbox', { name: 'New branch name' }), {
    target: { value: ' autumn ' },
  });
  fireEvent.change(within(section).getByRole('combobox'), { target: { value: id(3) } });
  fireEvent.click(within(section).getByRole('button', { name: 'Create branch' }));
  await waitFor(() => expect(sent.some((s) => s.method === 'POST')).toBe(true));
  expect(sent.find((s) => s.method === 'POST')?.body).toEqual({
    brandId,
    name: 'autumn',
    from: id(3),
  });
  fireEvent.click(within(section).getByRole('button', { name: 'Archive' }));
  await waitFor(() => expect(sent.some((s) => s.method === 'PUT')).toBe(true));
  expect(sent.find((s) => s.method === 'PUT')?.body).toEqual({
    brandId,
    id: branchId,
    archived: true,
  });
});

test('a refusal whose code the client kept says what it means and offers the way past it', async () => {
  const { section } = panel({
    status: 409,
    body: { error: 'REF_CONFLICT', detail: 'REF_CONFLICT' },
  });
  fireEvent.click(within(section).getByRole('button', { name: 'Archive' }));
  const alert = await waitFor(() => within(section).getByRole('alert'));
  expect(alert.textContent).toContain('REF_CONFLICT');
  expect(alert.textContent).toContain('Someone changed this branch meanwhile.');
  expect(within(alert).getByRole('button', { name: 'Refresh' })).toBeTruthy();
});

test('a refusal the panel has no meaning for shows its message and Refresh', async () => {
  const { section } = panel({
    status: 409,
    body: { error: 'BRANCH_LOCKED', detail: 'branch x is locked' },
  });
  fireEvent.change(within(section).getByRole('textbox', { name: 'New branch name' }), {
    target: { value: 'summer' },
  });
  fireEvent.click(within(section).getByRole('button', { name: 'Create branch' }));
  const alert = await waitFor(() => within(section).getByRole('alert'));
  expect(alert.textContent).toContain('branch x is locked');
  expect(within(alert).getByRole('button', { name: 'Refresh' })).toBeTruthy();
});
