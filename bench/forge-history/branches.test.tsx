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

type Answer = { status: number; body: unknown };
/** The panel with its reads answered as listed, and each write answered by `write` (or by its action). */
function panel(write: Answer | ((action: string, body: unknown) => Answer)) {
  const reads: Record<string, unknown> = {
    graph: { versions },
    branches: { branches: [{ branch, draft: id(4), published: null }] },
    proposals: { proposals: [] },
    upstream: { state: 'none' },
  };
  const sent: Array<{ method: string; action: string; body: unknown }> = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    const action = new URL(url, 'http://localhost').pathname.split('/vcs/')[1] ?? '';
    if (method === 'GET') return new Response(JSON.stringify(reads[action] ?? {}), { status: 200 });
    const body = JSON.parse(String(init?.body ?? '{}'));
    sent.push({ method, action, body });
    const answer = typeof write === 'function' ? write(action, body) : write;
    return new Response(JSON.stringify(answer.body), { status: answer.status });
  }) as typeof fetch;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  for (const [action, data] of Object.entries(reads)) client.setQueryData(key(action), data);
  render(
    <QueryClientProvider client={client}>
      <TemplateHistoryPanel brandId={brandId} assetId={assetId} />
    </QueryClientProvider>,
  );
  openSections();
  return { sent, reads, section: screen.getByRole('region', { name: 'Branches' }) };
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
  fireEvent.click(within(row).getByRole('button', { name: 'View summer' }));
  expect(versionBoxes()).toEqual([id(4), id(3), id(1)]);
  expect(section.textContent).toContain('Showing versions on summer.');
  fireEvent.click(within(row).getByRole('button', { name: 'View summer' }));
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
  fireEvent.click(within(section).getByRole('button', { name: 'Archive summer' }));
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
  fireEvent.click(within(section).getByRole('button', { name: 'Archive summer' }));
  const alert = await waitFor(() => within(section).getByRole('alert'));
  expect(alert.textContent).toContain('REF_CONFLICT');
  expect(alert.textContent).toContain('Someone changed this branch meanwhile.');
  expect(within(alert).getByRole('button', { name: 'Refresh' })).toBeTruthy();
});

test('a refusal the panel has no meaning for shows its message and Retry', async () => {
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
  expect(within(alert).getByRole('button', { name: 'Retry' })).toBeTruthy();
});

const conflict = {
  target: 'comp:c_1/layer:7/prop:Source Text',
  comp: 'Carrusel',
  layer: 'Bajada',
  property: 'Source Text',
  base: 'orig',
  ours: 'S2 summer',
  theirs: 'S2 published',
};

test('Update from published previews, waits on a side for each part both changed, then merges', async () => {
  const { sent, section } = panel((action) =>
    action === 'merges/preview'
      ? { status: 200, body: { previewToken: 'tok', conflicts: [conflict] } }
      : { status: 200, body: { state: 'merged', versionId: id(5) } },
  );
  const row = within(section).getByText('summer').closest('li') as HTMLElement;
  fireEvent.click(within(row).getByRole('button', { name: 'Update from published summer' }));
  const theirs = await waitFor(() =>
    within(section).getByRole('radio', { name: /Use the incoming one/ }),
  );
  expect(section.textContent).toContain('Bajada');
  fireEvent.click(theirs);
  fireEvent.click(within(section).getByRole('button', { name: 'Merge with these choices' }));
  await waitFor(() => expect(section.textContent).toContain('Merged Published into summer.'));
  expect(sent.map((s) => [s.action, s.body])).toEqual([
    ['merges/preview', { brandId, into: `draft.${branchId}`, from: 'published' }],
    [
      'merges',
      {
        brandId,
        into: `draft.${branchId}`,
        from: 'published',
        previewToken: 'tok',
        resolutions: [{ target: conflict.target, choice: 'theirs' }],
      },
    ],
  ]);
});

test('Merge into a protected published says why and proposes the same merge instead', async () => {
  const { sent, section } = panel((action) =>
    action === 'merges/preview'
      ? { status: 200, body: { previewToken: 'tok', conflicts: [] } }
      : action === 'merges'
        ? { status: 409, body: { error: 'PROTECTED_REF', detail: 'published is protected' } }
        : { status: 200, body: { id: 'p1' } },
  );
  const row = within(section).getByText('summer').closest('li') as HTMLElement;
  fireEvent.click(within(row).getByRole('button', { name: 'Merge into published summer' }));
  const alert = await waitFor(() => within(section).getByRole('alert'));
  expect(alert.textContent).toContain(' PROTECTED_REF ');
  fireEvent.click(within(alert).getByRole('button', { name: 'Propose instead' }));
  await waitFor(() => expect(section.textContent).toContain("the brand's owner can approve it"));
  expect(sent.map((s) => s.action)).toEqual(['merges/preview', 'merges', 'proposals']);
  expect(sent[2]?.body).toEqual({
    brandId,
    from: `draft.${branchId}`,
    into: 'published',
    title: 'Merge summer into Published',
  });
});

/** Answers each write by its action; `merges` answers in turn, the last answer repeating. */
const answering =
  (
    merges: Answer[],
    preview: Answer = { status: 200, body: { previewToken: 'tok', conflicts: [] } },
  ) =>
  (action: string): Answer => {
    if (action === 'merges/preview') return preview;
    if (action === 'merges') return (merges.length > 1 ? merges.shift() : merges[0]) as Answer;
    return { status: 200, body: { id: 'p1' } };
  };
const PROTECTED = {
  status: 409,
  body: { error: 'PROTECTED_REF', detail: 'published is protected' },
};
const MERGED = { status: 200, body: { state: 'merged', versionId: id(5) } };
const PROPOSED = "the brand's owner can approve it";

test('a merge after a proposal shows that merge, not the earlier proposal', async () => {
  const { section } = panel(answering([PROTECTED, MERGED]));
  const row = within(section).getByText('summer').closest('li') as HTMLElement;
  fireEvent.click(within(row).getByRole('button', { name: 'Merge into published summer' }));
  const alert = await waitFor(() => within(section).getByRole('alert'));
  fireEvent.click(within(alert).getByRole('button', { name: 'Propose instead' }));
  await waitFor(() => expect(section.textContent).toContain(PROPOSED));
  fireEvent.click(within(row).getByRole('button', { name: 'Update from published summer' }));
  await waitFor(() => expect(section.textContent).toContain('Merged Published into summer.'));
  expect(section.textContent).not.toContain(PROPOSED);
});

test('the viewed branch follows its head when Update from published merges into it', async () => {
  const { reads, section } = panel(answering([MERGED]));
  const row = within(section).getByText('summer').closest('li') as HTMLElement;
  fireEvent.click(within(row).getByRole('button', { name: 'View summer' }));
  expect(versionBoxes()).toEqual([id(4), id(3), id(1)]);
  // The merge makes v5 on the branch: v4 and published's v2 are its parents.
  reads.graph = {
    versions: [
      { id: id(5), parent: id(4), merge: id(2), by: 'ana', at: '2026-12-08T13:00:00Z', refs: [] },
      ...versions,
    ],
  };
  reads.branches = { branches: [{ branch, draft: id(5), published: null }] };
  fireEvent.click(within(row).getByRole('button', { name: 'Update from published summer' }));
  await waitFor(() => expect(section.textContent).toContain('Merged Published into summer.'));
  await waitFor(() => expect(versionBoxes()).toEqual([id(5), id(4), id(3), id(2), id(1)]));
  expect(section.textContent).toContain('Showing versions on summer.');
});

test('a refused merge with the picked sides shows why beside the picker; Retry sends the same sides', async () => {
  const { sent, section } = panel(
    answering([{ status: 503, body: { error: 'EVENTS_BUSY', detail: 'EVENTS_BUSY' } }, MERGED], {
      status: 200,
      body: { previewToken: 'tok', conflicts: [conflict] },
    }),
  );
  const row = within(section).getByText('summer').closest('li') as HTMLElement;
  fireEvent.click(within(row).getByRole('button', { name: 'Update from published summer' }));
  fireEvent.click(
    await waitFor(() => within(section).getByRole('radio', { name: /Use the incoming one/ })),
  );
  fireEvent.click(within(section).getByRole('button', { name: 'Merge with these choices' }));
  const alert = await waitFor(() => within(section).getByRole('alert'));
  expect(alert.textContent).toContain('EVENTS_BUSY');
  // The picker is still there, with the side picked.
  expect(
    (within(section).getByRole('radio', { name: /Use the incoming one/ }) as HTMLInputElement)
      .checked,
  ).toBe(true);
  fireEvent.click(within(alert).getByRole('button', { name: 'Retry' }));
  await waitFor(() => expect(section.textContent).toContain('Merged Published into summer.'));
  const merges = sent.filter((s) => s.action === 'merges').map((s) => s.body);
  expect(merges).toHaveLength(2);
  expect(merges[1]).toEqual(merges[0] as object);
  expect(merges[1]).toEqual({
    brandId,
    into: `draft.${branchId}`,
    from: 'published',
    previewToken: 'tok',
    resolutions: [{ target: conflict.target, choice: 'theirs' }],
  });
});

test('Retry of a proposed undo carries on with the undo branch the refused attempt made', async () => {
  const undoBranch = '66666666-6666-4666-8666-666666666666';
  let branchesMade = 0;
  let undosOnBranch = 0;
  const { sent } = panel((action, body) => {
    const { ref } = body as { ref?: string };
    if (action === 'branches')
      return branchesMade++
        ? { status: 409, body: { error: 'BRANCH_EXISTS', detail: 'BRANCH_EXISTS' } }
        : { status: 201, body: { branch: { id: undoBranch, name: `undo-${id(2).slice(-8)}` } } };
    if (action === 'reverts' && ref === 'published')
      return { status: 403, body: { error: 'PROTECTED_REF', detail: 'published is protected' } };
    if (action === 'reverts')
      return undosOnBranch++
        ? { status: 200, body: { versionId: id(6) } }
        : { status: 503, body: { error: 'EVENTS_BUSY', detail: 'EVENTS_BUSY' } };
    return { status: 201, body: { id: 'p1' } };
  });
  const versionsRegion = screen.getByRole('region', { name: 'Versions' });
  fireEvent.click(within(versionsRegion).getByRole('button', { name: 'Undo this change' }));
  const refused = await waitFor(() => within(versionsRegion).getByRole('alert'));
  fireEvent.click(within(refused).getByRole('button', { name: 'Propose instead' }));
  const busy = await waitFor(() => {
    const alert = within(versionsRegion)
      .getAllByRole('alert')
      .find((a) => a.textContent?.includes('EVENTS_BUSY'));
    expect(alert).toBeTruthy();
    return alert as HTMLElement;
  });
  fireEvent.click(within(busy).getByRole('button', { name: 'Retry' }));
  await waitFor(() => expect(versionsRegion.textContent).toContain(PROPOSED));
  expect(sent.map((s) => [s.action, (s.body as { ref?: string }).ref ?? null])).toEqual([
    ['reverts', 'published'],
    ['branches', null],
    ['reverts', `draft.${undoBranch}`],
    ['reverts', `draft.${undoBranch}`],
    ['proposals', null],
  ]);
  expect(sent[4]?.body).toMatchObject({ from: `draft.${undoBranch}`, into: 'published' });
});
