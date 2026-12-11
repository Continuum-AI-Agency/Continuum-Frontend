// history/ops.tsx through the real History panel: what cherry-pick, put aside, the ref log's undo and
// search send through /vcs, what their previews name, and what a refusal shows and offers.
// Lives beside the driver, as release-blame.test.tsx does.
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

const realFetch = globalThis.fetch;
afterEach(() => {
  cleanup();
  globalThis.fetch = realFetch;
});
const brandId = '22222222-2222-4222-8222-222222222222';
const assetId = '33333333-3333-4333-8333-333333333333';
const id = (n: number) => `aaaaaaaa-0000-4000-8000-00000000000${n}`;
const BRANCH = 'bbbbbbbb-0000-4000-8000-000000000001';
const DRAFT = `draft.${BRANCH}`;
const STASH = 'cccccccc-0000-4000-8000-000000000001';
const TITLE = 'comp:c_1/layer:19/prop:Source Text';
// v1 ← v2 (published) ← v3 (the branch `feature`'s newest change).
const versions = [
  { id: id(3), parent: id(2), merge: null, by: 'ana', at: '2026-12-10T12:00:00Z', refs: [DRAFT] },
  {
    id: id(2),
    parent: id(1),
    merge: null,
    by: 'ana',
    at: '2026-12-10T11:00:00Z',
    refs: ['published'],
  },
  { id: id(1), parent: null, merge: null, by: 'ana', at: '2026-12-10T10:00:00Z', refs: [] },
];
const titular = {
  target: TITLE,
  comp: 'Lower third',
  layer: 'Titular',
  property: 'Source Text',
  before: 'Hola',
  after: 'Adiós',
};
const conflict = {
  target: TITLE,
  kind: 'field',
  comp: 'Lower third',
  layer: 'Titular',
  property: 'Source Text',
  display: { base: 'Hola', ours: 'Buenas', theirs: 'Adiós' },
};
const READS: Record<string, unknown> = {
  'graph?limit=200': { versions },
  branches: {
    branches: [
      { branch: { id: BRANCH, name: 'feature', archivedAt: null }, draft: id(3), published: null },
    ],
  },
  reflog: {
    reflog: [
      {
        id: 'e2',
        ref: 'published',
        from: id(1),
        to: id(2),
        by: 'ana',
        at: '2026-12-10T11:00:00Z',
        why: { merge: id(2) },
      },
      {
        id: 'e1',
        ref: 'published',
        from: null,
        to: id(1),
        by: 'ana',
        at: '2026-12-10T10:00:00Z',
        why: { version: id(1) },
      },
    ],
  },
  'history?limit=1000': {
    items: [{ kind: 'version', version: id(3), parent: id(2), ops: 'f'.repeat(64) }],
  },
  'search?q=Titular': {
    results: [
      {
        versionId: id(3),
        parent: id(2),
        at: '2026-12-10T12:00:00Z',
        by: 'ana',
        message: 'New headline',
        refs: [DRAFT],
        matches: [{ field: 'layer', value: 'Titular' }],
      },
    ],
  },
  [`diff?from=${id(2)}&to=${id(3)}`]: { files: [], changes: [titular] },
};

type Sent = {
  method: string;
  action: string;
  query: Record<string, string>;
  body: Record<string, unknown>;
};
type Answer = { status: number; body: unknown };

/** A fetch that answers reads from READS and each write from `writes` in order, and logs the writes. */
function stub(writes: Record<string, Answer[]>, stashes: () => unknown = () => ({ stashes: [] })) {
  const sent: Sent[] = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost');
    const method = (init?.method ?? 'GET').toUpperCase();
    const action = decodeURIComponent(url.pathname.replace(/^.*\/vcs\//, ''));
    const query = Object.fromEntries([...url.searchParams].filter(([k]) => k !== 'brandId'));
    const json = (status: number, body: unknown) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json' },
      });
    if (method === 'GET') {
      if (action === 'stashes') return json(200, stashes());
      const read = READS[[action, new URLSearchParams(query).toString()].filter(Boolean).join('?')];
      return read ? json(200, read) : json(404, { error: 'template_forge_route_not_found' });
    }
    sent.push({
      method,
      action,
      query: Object.fromEntries(url.searchParams),
      body: init?.body ? JSON.parse(String(init.body)) : {},
    });
    const answer = writes[`${method} ${action}`]?.shift();
    return answer ? json(answer.status, answer.body) : json(404, { error: 'unexpected' });
  }) as typeof fetch;
  return sent;
}

function renderPanel() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <TemplateHistoryPanel brandId={brandId} assetId={assetId} />
    </QueryClientProvider>,
  );
}
const section = async (name: string) => within(await screen.findByRole('region', { name }));
const writesTo = (sent: Sent[]) => sent.map((s) => `${s.method} ${s.action}`);

test('cherry-pick previews by layer, picks a side, and proposes when published refuses', async () => {
  const sent = stub({
    'POST cherry-picks/preview': [
      {
        status: 200,
        body: { ours: id(2), changes: [titular], conflicts: [conflict], upToDate: false },
      },
    ],
    'POST cherry-picks': [
      { status: 409, body: { error: 'PROTECTED_REF', detail: 'published is protected' } },
      { status: 201, body: { state: 'applied', versionId: id(4) } },
    ],
    'POST branches': [
      { status: 201, body: { branch: { id: 'dddddddd-0000-4000-8000-000000000001' } } },
    ],
    'POST proposals': [{ status: 201, body: { id: 'p1' } }],
  });
  renderPanel();
  const pick = await section('Copy a change onto a branch');
  await waitFor(() => expect(pick.getByRole('option', { name: 'feature' })).toBeTruthy());
  fireEvent.click(pick.getByRole('button', { name: 'Preview' }));
  await waitFor(() => expect(pick.getAllByText('Titular').length).toBeGreaterThan(0));
  expect(sent[0]?.body).toMatchObject({ commit: id(3), onto: 'published', expectedHead: id(2) });
  fireEvent.click(pick.getByRole('radio', { name: /Use the proposal/ }));
  fireEvent.click(pick.getByRole('button', { name: 'Merge with these choices' }));
  await waitFor(() => expect(pick.getByText('PROTECTED_REF')).toBeTruthy());
  expect(sent[1]?.body).toMatchObject({
    commit: id(3),
    onto: 'published',
    expectedHead: id(2),
    resolutions: [{ target: TITLE, choice: 'theirs' }],
  });
  fireEvent.click(pick.getByRole('button', { name: 'Propose instead' }));
  await waitFor(() => expect(pick.getByText(/Proposed/)).toBeTruthy());
  expect(writesTo(sent)).toEqual([
    'POST cherry-picks/preview',
    'POST cherry-picks',
    'POST branches',
    'POST cherry-picks',
    'POST proposals',
  ]);
  expect(sent[3]?.body).toMatchObject({ onto: 'draft.dddddddd-0000-4000-8000-000000000001' });
  expect(sent[4]?.body).toMatchObject({ into: 'published' });
});

test('put aside stashes the branch’s newest change and undoes it; preview, apply and drop', async () => {
  let stored: unknown[] = [];
  const sent = stub(
    {
      'POST stashes': [{ status: 201, body: { id: STASH } }],
      'POST reverts': [{ status: 201, body: { versionId: id(4) } }],
      [`POST stashes/${STASH}/preview`]: [
        { status: 200, body: { ours: id(4), changes: [titular], conflicts: [] } },
      ],
      [`POST stashes/${STASH}/apply`]: [
        { status: 201, body: { state: 'applied', versionId: id(5) } },
      ],
      [`DELETE stashes/${STASH}`]: [{ status: 200, body: { dropped: true } }],
    },
    () => ({ stashes: stored }),
  );
  renderPanel();
  const aside = await section('Work put aside');
  await waitFor(() => expect(aside.getByText('Nothing is put aside.')).toBeTruthy());
  fireEvent.change(aside.getByRole('textbox', { name: 'Note for the work put aside' }), {
    target: { value: 'headline try' },
  });
  stored = [
    {
      id: STASH,
      ref: DRAFT,
      base: id(2),
      message: 'headline try',
      by: 'ana',
      at: '2026-12-10T13:00:00Z',
    },
  ];
  fireEvent.click(aside.getByRole('button', { name: 'Put aside' }));
  await waitFor(() => expect(aside.getByText('headline try')).toBeTruthy());
  expect(sent[0]?.body).toMatchObject({ ref: DRAFT, ops: 'f'.repeat(64), message: 'headline try' });
  expect(sent[1]?.body).toMatchObject({ ref: DRAFT, to: id(2), expected: id(3) });
  fireEvent.click(aside.getByRole('button', { name: 'Preview' }));
  await waitFor(() => expect(aside.getByText('Titular')).toBeTruthy());
  fireEvent.click(aside.getByRole('button', { name: 'Apply' }));
  await waitFor(() => expect(aside.getByText(/Applied/)).toBeTruthy());
  expect(sent[3]?.body).toMatchObject({ onto: DRAFT, expectedHead: id(4) });
  stored = [];
  fireEvent.click(aside.getByRole('button', { name: 'Drop' }));
  await waitFor(() => expect(aside.getByText('Nothing is put aside.')).toBeTruthy());
  expect(sent[4]).toMatchObject({ method: 'DELETE', query: { brandId }, body: {} });
});

test('the ref log names each move; undo on a protected ref offers and makes a proposal', async () => {
  const sent = stub({
    'POST undo': [
      { status: 409, body: { error: 'PROTECTED_REF', detail: 'published is protected' } },
    ],
    'POST branches': [
      { status: 201, body: { branch: { id: 'dddddddd-0000-4000-8000-000000000002' } } },
    ],
    'POST reverts': [{ status: 201, body: { versionId: id(6) } }],
    'POST proposals': [{ status: 201, body: { id: 'p2' } }],
  });
  renderPanel();
  const log = await section('Where each branch moved');
  await waitFor(() =>
    expect(log.getAllByRole('button', { name: 'Undo this move' }).length).toBe(1),
  );
  expect(log.getByText(/merge/)).toBeTruthy();
  fireEvent.click(log.getByRole('button', { name: 'Undo this move' }));
  await waitFor(() => expect(log.getByText('PROTECTED_REF')).toBeTruthy());
  expect(sent[0]?.body).toMatchObject({ ref: 'published', to: 'e2', expectedHead: id(2) });
  fireEvent.click(log.getByRole('button', { name: 'Propose instead' }));
  await waitFor(() => expect(log.getByText(/Proposed/)).toBeTruthy());
  expect(writesTo(sent)).toEqual(['POST undo', 'POST branches', 'POST reverts', 'POST proposals']);
  expect(sent[2]?.body).toMatchObject({ to: id(1), expected: id(2) });
});

test('search finds versions by layer and opens what one changed', async () => {
  stub({});
  renderPanel();
  const search = await section('Search history');
  fireEvent.change(search.getByRole('textbox', { name: /Search messages/ }), {
    target: { value: 'Titular' },
  });
  fireEvent.click(search.getByRole('button', { name: 'Search' }));
  await waitFor(() => expect(search.getByText(/Layer: Titular/)).toBeTruthy());
  fireEvent.click(search.getByRole('button', { name: 'Open' }));
  await waitFor(() => expect(search.getByText(/Hola → Adiós/)).toBeTruthy());
  expect(search.getByText('Source Text')).toBeTruthy();
});
