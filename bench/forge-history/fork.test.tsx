// history/fork.tsx through the real History panel: fork, check for updates, take an update in a mode,
// the upstream policy, and what each refusal shows with its way past it. Lives beside the driver
// because the shell that wrote it was fenced to this directory; its home is
// src/components/forge/history/fork.test.tsx.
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
const [base, theirs] = [
  'aaaaaaaa-0000-4000-8000-000000000001',
  'aaaaaaaa-0000-4000-8000-000000000002',
];
const upstream = {
  parent: '44444444-4444-4444-8444-444444444444',
  latest: theirs,
  tracked: theirs,
  published: base,
  policy: 'notify',
  declined: null,
  state: 'available',
};
const refusal = (status: number, error: string) => ({ status, body: { error, detail: error } });
type Answer = { status: number; body: unknown };
type Sent = { method: string; action: string; body: Record<string, unknown> | null };

/** The panel over a stub /vcs that answers `routes` (a write's list in order) and logs each write. */
function mount(routes: Record<string, Answer | Answer[]>) {
  const writes: Sent[] = [];
  const seen = new Map<string, number>();
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost');
    const method = init?.method ?? 'GET';
    const action = decodeURIComponent(url.pathname.split('/vcs/')[1] ?? '');
    const key = `${method} ${action}`;
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null;
    if (method !== 'GET') writes.push({ method, action, body });
    const entry = routes[key];
    const at = seen.get(key) ?? 0;
    seen.set(key, at + 1);
    const answer = Array.isArray(entry) ? entry[Math.min(at, entry.length - 1)] : entry;
    return new Response(JSON.stringify(answer?.body ?? { error: 'not_stubbed' }), {
      status: answer?.status ?? 404,
    });
  }) as typeof fetch;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <TemplateHistoryPanel brandId={brandId} assetId={assetId} />
    </QueryClientProvider>,
  );
  openSections();
  return writes;
}
const anyTemplate = { 'GET graph': { status: 200, body: { versions: [] } } };
const version = (id: string, parent: string | null, refs: string[]) => ({
  id,
  parent,
  merge: null,
  by: 'designer',
  at: '2026-12-01T00:00:00Z',
  refs,
});
const aFork = {
  // A fork's graph holds its parent's published as `upstream.published`: what marks it a fork.
  'GET graph': {
    status: 200,
    body: {
      versions: [version(theirs, base, ['upstream.published']), version(base, null, ['published'])],
    },
  },
  'GET upstream': { status: 200, body: upstream },
  'GET merge-base': { status: 200, body: { base } },
  'GET diff': {
    status: 200,
    body: {
      changes: [
        {
          comp: 'Main',
          layer: 'Nombre speaker',
          property: 'Source Text',
          before: 'Ana',
          after: 'Bo',
        },
      ],
    },
  },
};
const panel = () => screen.findByRole('region', { name: 'Fork and upstream' });

test('a fork shows what its parent changed, as layer and property', async () => {
  mount(aFork);
  const region = await panel();
  await within(region).findByText('Nombre speaker');
  expect(region.textContent).toContain('Source Text');
  expect(region.textContent).toContain('Ana → Bo');
});

test('a refused fast-forward offers merge and rebase, and merge pulls in that mode', async () => {
  const writes = mount({
    ...aFork,
    'POST pull': [refusal(409, 'NOT_FAST_FORWARD'), { status: 200, body: { state: 'merged' } }],
  });
  const region = await panel();
  fireEvent.click(await within(region).findByRole('button', { name: 'Take the update now' }));
  const alert = await within(region).findByRole('alert');
  expect(alert.textContent).toContain(' NOT_FAST_FORWARD ');
  expect(within(alert).getByRole('button', { name: 'Rebase my changes onto it' })).toBeTruthy();
  fireEvent.click(within(alert).getByRole('button', { name: 'Merge the update in' }));
  await waitFor(() => expect(writes.length).toBe(2));
  expect(writes.map((w) => [w.action, w.body?.mode])).toEqual([
    ['pull', 'ff-only'],
    ['pull', 'merge'],
  ]);
});

test('a conflicting merge pull waits on a side for each part, then pulls with the preview', async () => {
  const conflict = { target: 'comp:c/layer:17/prop:Source Text', ours: 'Ana', theirs: 'Bo' };
  const writes = mount({
    ...aFork,
    'POST pull': [refusal(409, 'MERGE_UNRESOLVED'), { status: 200, body: { state: 'merged' } }],
    'POST merges/preview': { status: 200, body: { previewToken: 'tok', conflicts: [conflict] } },
  });
  const region = await panel();
  fireEvent.change(await within(region).findByRole('combobox', { name: /Take updates/ }), {
    target: { value: 'merge' },
  });
  fireEvent.click(within(region).getByRole('button', { name: 'Take the update now' }));
  const [, take] = await within(region).findAllByRole('radio');
  expect(region.textContent).toContain('MERGE_UNRESOLVED');
  fireEvent.click(take as HTMLElement);
  fireEvent.click(within(region).getByRole('button', { name: 'Merge with these choices' }));
  await waitFor(() => expect(writes.length).toBe(3));
  expect(writes[1]).toMatchObject({
    action: 'merges/preview',
    body: { into: 'published', from: 'upstream.published' },
  });
  expect(writes[2]?.body).toMatchObject({
    mode: 'merge',
    previewToken: 'tok',
    resolutions: [{ target: conflict.target, choice: 'theirs' }],
  });
});

test('a protected published is proposed to the owner instead', async () => {
  const writes = mount({
    ...aFork,
    'POST pull': refusal(409, 'PROTECTED_REF'),
    'POST proposals': { status: 200, body: { id: 'p' } },
  });
  const region = await panel();
  fireEvent.click(await within(region).findByRole('button', { name: 'Take the update now' }));
  fireEvent.click(await within(region).findByRole('button', { name: 'Propose instead' }));
  await within(region).findByText(/the brand's owner can approve it/);
  expect(writes[1]).toMatchObject({
    action: 'proposals',
    body: { from: 'upstream.published', into: 'published' },
  });
});

test('check for updates fetches, and the policy saves what was picked', async () => {
  const writes = mount({
    ...aFork,
    'POST fetch': { status: 200, body: { copied: 1 } },
    'PUT upstream': { status: 200, body: { ...upstream, policy: 'pinned', state: 'pinned' } },
  });
  const region = await panel();
  fireEvent.click(await within(region).findByRole('button', { name: 'Check for updates' }));
  fireEvent.change(within(region).getByRole('combobox', { name: /When it has a new version/ }), {
    target: { value: 'pinned' },
  });
  fireEvent.click(within(region).getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(writes.length).toBe(2));
  expect(writes.map((w) => [w.method, w.action, w.body?.policy])).toEqual([
    ['POST', 'fetch', undefined],
    ['PUT', 'upstream', 'pinned'],
  ]);
});

test('any template forks under the title typed; a refused fork says why', async () => {
  const writes = mount({
    ...anyTemplate,
    'GET upstream': refusal(422, 'NOT_A_FORK'),
    'POST forks': [
      refusal(403, 'FORBIDDEN'),
      { status: 200, body: { id: 'f', title: 'Summer cut' } },
    ],
  });
  const region = await panel();
  fireEvent.change(await within(region).findByRole('textbox', { name: 'Title for the fork' }), {
    target: { value: 'Summer cut' },
  });
  fireEvent.click(within(region).getByRole('button', { name: 'Fork this template' }));
  const alert = await within(region).findByRole('alert');
  expect(alert.textContent).toContain('FORBIDDEN');
  expect(within(alert).getByRole('button', { name: 'Refresh' })).toBeTruthy();
  fireEvent.click(within(region).getByRole('button', { name: 'Fork this template' }));
  await within(region).findByText('Forked as Summer cut.');
  expect(writes.map((w) => [w.action, w.body?.title])).toEqual([
    ['forks', 'Summer cut'],
    ['forks', 'Summer cut'],
  ]);
});
