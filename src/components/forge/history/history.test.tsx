// The History family's answers as forge-store gives them through the Backend's /vcs/* passthrough:
// a compare names what changed, a refused write says why and offers the way through, and a
// proposal from another template is previewed from its own head.
import { afterEach, expect, mock, test } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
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
const { CoreHistory } = await import('./core');
const { UpstreamInbox } = await import('./inbox');
const { ProposalList } = await import('./proposals');
const { forgeCode, refusalOf, HistoryRefusal } = await import('./shared');

const realFetch = globalThis.fetch;
afterEach(() => {
  cleanup();
  globalThis.fetch = realFetch;
});
const brandId = '22222222-2222-4222-8222-222222222222';
const assetId = '33333333-3333-4333-8333-333333333333';
const [v1, v2] = ['aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002'];
const versions = [
  { id: v2, parent: v1, merge: null, by: 'ana', at: '2026-12-09T10:00:00Z', refs: ['published'] },
  { id: v1, parent: null, merge: null, by: 'ana', at: '2026-12-08T10:00:00Z', refs: [] },
];

type Answer = { status: number; body: unknown };
type Sent = { method: string; action: string; body: Record<string, unknown> | null };

/** A fetch that answers `<METHOD> <action>` from a table (a list answers in order) and logs requests. */
function forge(answers: Record<string, Answer | Answer[]>) {
  const sent: Sent[] = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost');
    const method = init?.method ?? 'GET';
    const action = decodeURIComponent(url.pathname.split('/vcs/')[1] ?? '');
    sent.push({ method, action, body: init?.body ? JSON.parse(String(init.body)) : null });
    const entry = answers[`${method} ${action}`];
    const answer = Array.isArray(entry) ? entry.shift() : entry;
    return new Response(JSON.stringify(answer?.body ?? { error: 'unanswered' }), {
      status: answer?.status ?? 500,
    });
  }) as typeof fetch;
  return sent;
}

function mount(children: React.ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(<QueryClientProvider client={client}>{children}</QueryClientProvider>);
}
const refused = (status: number, error: string, detail: string) => ({
  status,
  body: { error, detail },
});

test('a compare names the layer and property each edit changed, with both values', async () => {
  forge({
    'GET diff': {
      status: 200,
      body: {
        ops: [
          {
            op: 'layer.edit',
            target: 'comp:c_1/layer:19/prop:Source Text',
            layer: 'Nombre speaker',
            before: 'Tatiana',
            after: 'Tatiana V.',
          },
        ],
        files: { added: [], removed: [], changed: [{ path: 'carrusel.aep' }] },
      },
    },
  });
  mount(<CoreHistory brandId={brandId} assetId={assetId} versions={versions} />);
  fireEvent.click(screen.getByLabelText(v1));
  fireEvent.click(screen.getByLabelText(v2));
  await waitFor(() =>
    expect(screen.getByText("Nombre speaker · Source Text: 'Tatiana' → 'Tatiana V.'")).toBeTruthy(),
  );
  expect(screen.getByText(/Files changed/).textContent).toContain('carrusel.aep');
});

test('a compare whose answer lists only opsets says how many versions edited, never ∅ → ∅', async () => {
  forge({
    'GET diff': {
      status: 200,
      body: {
        ops: [
          { version: v1, ops: 'f05a09e0', derived: false },
          { version: v2, ops: '80e99447', derived: false },
        ],
        files: { changed: [{ path: 'carrusel.aep' }], unchanged: 7 },
      },
    },
  });
  mount(<CoreHistory brandId={brandId} assetId={assetId} versions={versions} />);
  fireEvent.click(screen.getByLabelText(v1));
  fireEvent.click(screen.getByLabelText(v2));
  const compare = await screen.findByRole('region', { name: 'Compare' });
  await waitFor(() => expect(compare.textContent).toContain('Edits recorded in 2 versions'));
  expect(compare.textContent).not.toContain('∅');
  expect(compare.textContent).toContain('carrusel.aep');
});

test('a refused pull shows its code and message, and offers a merge and a refresh', async () => {
  const sent = forge({
    'GET upstream': { status: 200, body: { state: 'available', latest: v2 } },
    'POST pull': [
      refused(
        409,
        'template_forge_not_fast_forward',
        'published has work upstream.published lacks: pull with merge or rebase',
      ),
      { status: 200, body: { state: 'merged' } },
    ],
  });
  mount(<UpstreamInbox brandId={brandId} assetId={assetId} ready />);
  fireEvent.click(await screen.findByRole('button', { name: 'Take the update' }));
  const alert = await screen.findByRole('alert');
  expect(alert.textContent).toContain('template_forge_not_fast_forward');
  expect(alert.textContent).toContain('pull with merge or rebase');
  expect(screen.getByRole('button', { name: 'Refresh' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Take it with a merge' }));
  await waitFor(() =>
    expect(sent.filter((s) => s.action === 'pull').map((s) => s.body?.mode)).toEqual([
      undefined,
      'merge',
    ]),
  );
});

test('a pull refused by a protected ref is proposed instead', async () => {
  const sent = forge({
    'GET upstream': { status: 200, body: { state: 'available', latest: v2 } },
    'POST pull': refused(409, 'PROTECTED_REF', 'published is protected'),
    'POST proposals': { status: 200, body: { id: 'p1' } },
  });
  mount(<UpstreamInbox brandId={brandId} assetId={assetId} ready />);
  fireEvent.click(await screen.findByRole('button', { name: 'Take the update' }));
  expect((await screen.findByRole('alert')).textContent).toContain('PROTECTED_REF');
  fireEvent.click(screen.getByRole('button', { name: 'Propose it instead' }));
  await waitFor(() =>
    expect(sent.find((s) => s.action === 'proposals' && s.method === 'POST')?.body).toMatchObject({
      from: 'upstream.published',
      into: 'published',
    }),
  );
});

test('declining is refused out loud too', async () => {
  forge({
    'GET upstream': { status: 200, body: { state: 'available', latest: v2 } },
    'PUT upstream': refused(403, 'template_forbidden', 'needs editor'),
  });
  mount(<UpstreamInbox brandId={brandId} assetId={assetId} ready />);
  fireEvent.click(await screen.findByRole('button', { name: 'Not now' }));
  const alert = await screen.findByRole('alert');
  expect(alert.textContent).toContain('template_forbidden');
  expect(alert.textContent).toContain('needs editor');
  expect(screen.getByRole('button', { name: 'Refresh' })).toBeTruthy();
});

test('a proposal from another template is previewed and merged from its own head', async () => {
  const fork = '726f7e4f-03a8-4645-975c-d0a61d2b4433';
  const pid = '6388d9f5-0733-4544-a01e-db5727a9538a';
  const sent = forge({
    'GET proposals': {
      status: 200,
      body: {
        proposals: [
          {
            id: pid,
            title: 'From a fork',
            from: { templateId: fork, ref: 'published' },
            into: 'published',
            state: 'open',
            approved: false,
          },
        ],
      },
    },
    'POST merges/preview': { status: 200, body: { previewToken: 't1', conflicts: [] } },
    [`POST proposals/${pid}/merge`]: refused(
      409,
      'template_forge_approval_required',
      "published's head needs an approval",
    ),
    [`POST proposals/${pid}/reviews`]: { status: 200, body: {} },
  });
  mount(<ProposalList brandId={brandId} assetId={assetId} ready />);
  fireEvent.click(await screen.findByRole('button', { name: 'Merge' }));
  const alert = await screen.findByRole('alert');
  expect(sent.find((s) => s.action === 'merges/preview')?.body).toMatchObject({
    from: `proposal.${pid}`,
    into: 'published',
  });
  expect(alert.textContent).toContain('template_forge_approval_required');
  fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
  await waitFor(() =>
    expect(sent.find((s) => s.action === `proposals/${pid}/reviews`)?.body).toMatchObject({
      verdict: 'approve',
    }),
  );
});

test('a refusal is classed by its forge code in any spelling the Backend sends', () => {
  expect(forgeCode('template_protected_ref')).toBe('PROTECTED_REF');
  expect(forgeCode('template_forge_not_fast_forward')).toBe('NOT_FAST_FORWARD');
  expect(forgeCode('TRACKING_REF')).toBe('TRACKING_REF');
  expect(refusalOf(new HistoryRefusal(409, 'template_revision_head_conflict', 'moved')).kind).toBe(
    'conflict',
  );
  expect(refusalOf(new HistoryRefusal(403, 'template_forbidden', 'no')).kind).toBe('guard');
  expect(refusalOf(new Error('offline'))).toMatchObject({ code: null, kind: 'other' });
});
