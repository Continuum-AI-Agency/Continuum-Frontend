// What the History tab reads, and when: the graph on open, each section once it is opened, a row's
// changes once the row is opened, and nothing a write cannot have changed after it (CONTRACT.md
// "Steps to finish" counts every request an operation sends).
import { afterEach, expect, mock, test } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@/components/library/__tests__/renderWithCreativeI18n';
import { quietEvents } from './quietEvents';

mock.module('@/lib/supabase/client', () => ({
  createSupabaseBrowserClient: () => ({
    auth: { getSession: async () => ({ data: { session: { access_token: 't' } } }) },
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
const id = (n: number) => `01a26632-0000-7000-8000-00000000000${n}`;
const version = (n: number, parent: number | null, refs: string[]) => ({
  id: id(n),
  parent: parent === null ? null : id(parent),
  merge: null,
  by: 'designer',
  at: '2026-12-01T00:00:00Z',
  refs,
});
const change = { comp: 'Main', layer: 'Titular', property: 'Source Text', before: 'a', after: 'b' };

/** The panel over a stub that answers every read and write, and logs each one as `METHOD action`. */
function mount(versions: ReturnType<typeof version>[], answers: Record<string, unknown> = {}) {
  const sent: string[] = [];
  const quiet = quietEvents();
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost');
    if (url.pathname === '/api/ai-studio/forge/events') {
      return quiet.answer(url.href, init?.signal);
    }
    const action = decodeURIComponent(url.pathname.split('/vcs/')[1] ?? url.pathname);
    const method = init?.method ?? 'GET';
    sent.push(`${method} ${action}`);
    const body =
      action === 'graph'
        ? { versions }
        : action === 'diff'
          ? { files: null, changes: [change] }
          : (answers[action] ?? {});
    return new Response(JSON.stringify(body), { status: 200 });
  }) as typeof fetch;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <TemplateHistoryPanel brandId={brandId} assetId={assetId} />
    </QueryClientProvider>,
  );
  return sent;
}
const open = (section: string) =>
  fireEvent.click(
    within(screen.getByRole('region', { name: section })).getByRole('button', { name: section }),
  );

const linear = [version(3, 2, ['published']), version(2, 1, []), version(1, null, [])];

test('the tab opens on the graph alone; a section reads once opened', async () => {
  const sent = mount(linear, { comments: { comments: [] } });
  await screen.findByRole('region', { name: 'Branches' });
  await waitFor(() => expect(sent).toEqual(['GET graph']));
  for (const section of ['Branches', 'Proposals', 'Protection', 'Releases', 'Who changed what'])
    expect(
      within(screen.getByRole('region', { name: section }))
        .getByRole('button', { name: section })
        .getAttribute('aria-expanded'),
    ).toBe('false');

  open('Comments');
  await waitFor(() => expect(sent).toContain('GET comments'));
  // Comments reads its list and what published changed (the parts a comment can point at).
  expect(sent).toEqual(['GET graph', 'GET comments', 'GET diff']);
});

test('a template with no `upstream.*` refs is no fork: nothing asks for its upstream', async () => {
  const sent = mount(linear);
  open('Fork and upstream');
  await screen.findByRole('textbox', { name: 'Title for the fork' });
  expect(sent).toEqual(['GET graph']);
});

test("a fork's banner reads its upstream on open; what the update changes comes from the graph", async () => {
  const sent = mount(
    [version(4, 3, ['upstream.published']), version(3, 2, ['published']), version(2, null, [])],
    {
      upstream: {
        parent: 'p',
        latest: id(4),
        tracked: id(4),
        published: id(3),
        policy: 'notify',
        declined: null,
        state: 'available',
      },
    },
  );
  await screen.findByRole('status');
  expect(sent).toEqual(['GET graph', 'GET upstream']);
  open('Fork and upstream');
  await screen.findByText('What the update changes');
  // Published and the parent's copy met at published itself: the graph says so, no merge base read.
  expect(sent).toEqual(['GET graph', 'GET upstream', 'GET diff']);
});

test("a fork published since the graph was read asks the server where it met the parent's copy", async () => {
  const sent = mount(
    [version(4, 3, ['upstream.published']), version(3, 2, ['published']), version(2, null, [])],
    {
      upstream: {
        parent: 'p',
        latest: id(4),
        tracked: id(4),
        published: id(9),
        policy: 'notify',
        declined: null,
        state: 'available',
      },
      'merge-base': { base: id(3) },
    },
  );
  await screen.findByRole('status');
  open('Fork and upstream');
  await screen.findByText('What the update changes');
  expect(sent).toEqual(['GET graph', 'GET upstream', 'GET merge-base', 'GET diff']);
});

test('a branch row reads what it brings in only once opened, and a write leaves compares alone', async () => {
  const sent = mount([version(4, 2, []), version(3, 2, ['published']), version(2, null, [])], {
    branches: {
      branches: [
        {
          branch: { id: 'b1', name: 'summer', archivedAt: null },
          draft: id(4),
          published: null,
        },
      ],
    },
  });
  open('Branches');
  const row = (await screen.findByText('summer')).closest('li') as HTMLElement;
  await waitFor(() => expect(sent).toEqual(['GET graph', 'GET branches']));
  fireEvent.click(within(row).getByRole('button', { name: 'Details summer' }));
  await within(row).findByText('Titular');
  expect(sent).toEqual(['GET graph', 'GET branches', 'GET diff']);

  fireEvent.click(within(row).getByRole('button', { name: 'Archive summer' }));
  await waitFor(() => expect(sent.filter((s) => s === 'GET branches')).toHaveLength(2));
  expect(sent).toEqual([
    'GET graph',
    'GET branches',
    'GET diff',
    'PUT branches',
    'GET graph',
    'GET branches',
  ]);
});

test('a section closed after opening keeps what it holds, hidden, and reads nothing again', async () => {
  const sent = mount([version(3, 2, ['published']), version(2, null, [])], {
    branches: {
      branches: [
        { branch: { id: 'b1', name: 'summer', archivedAt: null }, draft: id(3), published: null },
      ],
    },
  });
  open('Branches');
  await screen.findByText('summer');
  open('Branches');
  expect(screen.queryByRole('button', { name: 'Details summer' })).toBeNull();
  expect(screen.getByText('summer').closest('[hidden]')).not.toBeNull();
  open('Branches');
  expect(screen.getByRole('button', { name: 'Details summer' })).toBeTruthy();
  expect(sent.filter((s) => s === 'GET branches')).toHaveLength(1);
});
