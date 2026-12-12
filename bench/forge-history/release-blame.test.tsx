// history/release.tsx, blame.tsx, comments.tsx and protection.tsx through the real History panel:
// what each sends through /vcs, how blame names a part and its culprit, and what a refusal shows.
// Lives beside the driver because the shell that wrote it was fenced to this directory.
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
const id = (n: number) => `aaaaaaaa-0000-4000-8000-00000000000${n}`;
const NAME = 'comp:c_1/layer:17/prop:Source Text';
const TITLE = 'comp:c_1/layer:18/prop:Source Text';
// v1 ← v2 (the change that broke the check) ← v3 (published).
const versions = [
  {
    id: id(3),
    parent: id(2),
    merge: null,
    by: 'ana',
    at: '2026-12-10T12:00:00Z',
    refs: ['published'],
  },
  { id: id(2), parent: id(1), merge: null, by: 'ana', at: '2026-12-10T11:00:00Z', refs: [] },
  { id: id(1), parent: null, merge: null, by: 'ana', at: '2026-12-10T10:00:00Z', refs: [] },
];
const actor = { kind: 'user', id: 'bruno' };
const rel = (n: number) => `bbbbbbbb-0000-4000-8000-00000000000${n}`;
const bindingId = '55555555-5555-4555-8555-555555555555';
const KEY = `blend:${assetId}`;
const READS: Record<string, unknown> = {
  'graph?limit=200': { versions },
  [`diff?from=${id(1)}&to=${id(3)}`]: {
    files: [],
    changes: [
      {
        target: NAME,
        comp: 'Lower third',
        layer: 'Nombre speaker',
        property: 'Source Text',
        before: 'Ana',
        after: 'S5',
      },
      {
        target: TITLE,
        comp: 'Lower third',
        layer: 'Cargo empresa',
        property: 'Source Text',
        before: 'CEO',
        after: 'CTO',
      },
    ],
  },
  blame: {
    at: id(3),
    targets: {
      [NAME]: { version: id(2), actor, tool: 'web', at: '2026-12-10T11:00:00Z' },
      [TITLE]: { version: id(3), actor, tool: 'web', at: '2026-12-10T12:00:00Z' },
      'font:Inter': { version: id(1), actor: { kind: 'forge', id: 'derive' }, derived: true },
    },
  },
  'blame?target=comp%3Ac_1%2Flayer%3A17': {
    state: 'fail',
    lastGood: [id(1)],
    firstBad: [id(2)],
    next: null,
    suspects: [
      {
        version: id(2),
        by: 'carla',
        firstBad: true,
        ops: [{ op: 'layer.edit', target: NAME, before: 'Ana', after: 'S5 broke it' }],
      },
    ],
  },
  comments: {
    comments: [
      {
        id: 'c1',
        version: id(3),
        body: 'Looks right',
        author: { user: 'dana' },
        at: '2026-12-10T12:30:00Z',
      },
    ],
  },
  protection: { protect: ['published'], defaulted: false, canChange: true },
  // The Backend's release registry: release r1 (v1) is the studio target's head, r2 (v2) came before.
  'releases?includeTargets=true': {
    items: [
      {
        id: rel(1),
        revisionId: id(1),
        bindingId,
        templateKey: KEY,
        createdAt: '2026-12-10T13:00:00Z',
        createdBy: id(9),
      },
      {
        id: rel(2),
        revisionId: id(2),
        bindingId,
        templateKey: KEY,
        createdAt: '2026-12-09T13:00:00Z',
        createdBy: id(9),
      },
    ],
    heads: [{ bindingId, templateKey: KEY, releaseId: rel(1) }],
    targets: [{ family: 'blender', templateKey: KEY, bindingId, workspace: 'studio' }],
  },
};

/** The panel with its reads answered from READS (and `reads`), and every write answered by `write`. */
function panel(write: { status: number; body: unknown }, reads: Record<string, unknown> = {}) {
  const answers = { ...READS, ...reads };
  const sent: Array<{ method: string; action: string; body: unknown }> = [];
  const got: string[] = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const at = new URL(url, 'http://localhost');
    // A /vcs action, else the Backend route after the template (releases, releases/rollback).
    const action =
      at.pathname.split('/vcs/')[1] ?? at.pathname.split(`/templates/${assetId}/`)[1] ?? '';
    const method = init?.method ?? 'GET';
    if (method === 'GET') {
      at.searchParams.delete('brandId');
      const query = at.searchParams.toString();
      got.push(action);
      const answer = answers[query ? `${action}?${query}` : action];
      return new Response(JSON.stringify(answer ?? { error: 'fixture_missing' }), {
        status: answer ? 200 : 404,
      });
    }
    sent.push({ method, action, body: JSON.parse(String(init?.body ?? '{}')) });
    return new Response(JSON.stringify(write.body), { status: write.status });
  }) as typeof fetch;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <TemplateHistoryPanel brandId={brandId} assetId={assetId} />
    </QueryClientProvider>,
  );
  openSections();
  return { sent, got, answers, region: (name: string) => screen.findByRole('region', { name }) };
}

test('blame names each part by layer › property and who; Find what broke it names the culprit', async () => {
  const { region } = panel({ status: 200, body: {} });
  const blame = await region('Who changed what');
  await waitFor(() => expect(blame.textContent).toContain('Nombre speaker › Source Text'));
  expect(blame.textContent).toContain('Cargo empresa › Source Text');
  expect(blame.textContent).toContain('bruno');
  expect(blame.textContent).not.toContain('font:Inter');
  const row = within(blame).getByText('Nombre speaker').closest('li') as HTMLElement;
  fireEvent.click(
    within(row).getByRole('button', { name: 'Find what broke it Nombre speaker › Source Text' }),
  );
  await waitFor(() =>
    expect(row.textContent).toContain(
      `The check first failed at ${id(2).slice(-8)}, changed by carla:`,
    ),
  );
  expect(row.textContent).toContain('Nombre speaker › Source Text: Ana → S5 broke it');
  expect(row.textContent).toContain(`Last good: ${id(1).slice(-8)}`);
});

const releaseBody = (sent: Array<{ body: unknown }>) => {
  const { idempotencyKey, ...rest } = sent[0]?.body as { idempotencyKey: string };
  expect(idempotencyKey).toBeString();
  return rest;
};

test('a release goes through the Backend release route to a target, from its head as read', async () => {
  const { sent, region } = panel({ status: 200, body: { release: {}, pointerEventId: id(8) } });
  const releases = await region('Releases');
  await waitFor(() => expect(releases.textContent).toContain('Current'));
  expect(within(releases).getByRole('combobox', { name: 'Release to' }).textContent).toBe(
    'studio · blender',
  );
  fireEvent.click(within(releases).getByRole('button', { name: 'Release this version' }));
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]?.action).toBe('releases');
  expect(releaseBody(sent)).toEqual({
    brandId,
    bindingId,
    templateKey: KEY,
    expectedReleaseId: rel(1),
    revisionId: id(3),
  });
});

test('Retry after a busy refusal sends the submitted release again, not what Published moved to', async () => {
  const write = {
    status: 503,
    body: { error: 'EVENTS_BUSY', detail: 'The history is busy.' },
  };
  const { sent, got, answers, region } = panel(write);
  const releases = await region('Releases');
  const button = await waitFor(() =>
    within(releases).getByRole('button', { name: 'Release this version' }),
  );
  // Published moves to v2 meanwhile: the read after the refusal sees it.
  answers['graph?limit=200'] = {
    versions: versions.map((v) => ({ ...v, refs: v.id === id(2) ? ['published'] : [] })),
  };
  const graphReads = got.filter((a) => a === 'graph').length;
  fireEvent.click(button);
  const alert = await waitFor(() => within(releases).getByRole('alert'));
  expect((sent[0]?.body as { revisionId: string }).revisionId).toBe(id(3));
  await waitFor(() => expect(got.filter((a) => a === 'graph').length).toBeGreaterThan(graphReads));
  write.status = 200;
  write.body = { release: {}, pointerEventId: id(8) } as never;
  fireEvent.click(within(alert).getByRole('button', { name: 'Retry' }));
  await waitFor(() => expect(sent).toHaveLength(2));
  expect(sent[1]?.body).toEqual(sent[0]?.body as object);
  expect((sent[1]?.body as { revisionId: string }).revisionId).toBe(id(3));
});

test('a target the registry knows only by its key releases by the key, with no binding', async () => {
  const { sent, region } = panel(
    { status: 200, body: { release: {}, pointerEventId: id(8) } },
    {
      'releases?includeTargets=true': {
        items: [],
        heads: [{ bindingId: null, templateKey: 'climb.v1', releaseId: null }],
        targets: [],
      },
    },
  );
  const releases = await region('Releases');
  fireEvent.click(
    await waitFor(() => within(releases).getByRole('button', { name: 'Release this version' })),
  );
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(releaseBody(sent)).toEqual({
    brandId,
    templateKey: 'climb.v1',
    expectedReleaseId: null,
    revisionId: id(3),
  });
});

test('an earlier release rolls the target back through releases/rollback', async () => {
  const { sent, region } = panel({ status: 200, body: { release: {}, pointerEventId: id(8) } });
  const releases = await region('Releases');
  const roll = await waitFor(() =>
    within(releases).getByRole('button', { name: 'Roll back to this' }),
  );
  fireEvent.click(roll);
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]?.action).toBe('releases/rollback');
  expect(releaseBody(sent)).toEqual({
    brandId,
    bindingId,
    templateKey: KEY,
    expectedReleaseId: rel(1),
    releaseId: rel(2),
  });
});

test('the plan check refuses with its code, why, and Refresh', async () => {
  const { region } = panel({
    status: 403,
    body: { error: 'template_forge_tier_required', detail: 'template ingestion requires tier 3' },
  });
  const releases = await region('Releases');
  fireEvent.click(
    await waitFor(() => within(releases).getByRole('button', { name: 'Release this version' })),
  );
  const alert = await waitFor(() => within(releases).getByRole('alert'));
  expect(alert.textContent).toContain('template_forge_tier_required');
  expect(alert.textContent).toContain("Your brand's plan doesn't include releases.");
  expect(within(alert).getByRole('button', { name: 'Refresh' })).toBeTruthy();
});

test('a version not verified for release offers to pick another', async () => {
  const { region } = panel({
    status: 409,
    body: {
      error: 'template_release_source_unverified',
      detail: 'The versioning operation could not be completed.',
    },
  });
  const releases = await region('Releases');
  fireEvent.click(
    await waitFor(() => within(releases).getByRole('button', { name: 'Release this version' })),
  );
  const alert = await waitFor(() => within(releases).getByRole('alert'));
  expect(alert.textContent).toContain('template_release_source_unverified');
  expect(within(alert).getByRole('button', { name: 'Pick another version' })).toBeTruthy();
});

test('with nowhere to release, the section says so and offers no release', async () => {
  const { region } = panel(
    { status: 200, body: {} },
    {
      'releases?includeTargets=true': { items: [], heads: [], targets: [] },
    },
  );
  const releases = await region('Releases');
  await waitFor(() => expect(releases.textContent).toContain('There is nowhere to release'));
  expect(within(releases).queryByRole('button', { name: 'Release this version' })).toBeNull();
});

test('a comment goes on published as a whole, or on one part the version changed', async () => {
  const { sent, region } = panel(
    { status: 201, body: {} },
    {
      [`diff?from=${id(2)}&to=${id(3)}`]: {
        files: [],
        changes: [
          {
            target: TITLE,
            comp: 'Lower third',
            layer: 'Cargo empresa',
            property: 'Source Text',
            before: 'CEO',
            after: 'CTO',
          },
        ],
      },
    },
  );
  const comments = await region('Comments');
  await waitFor(() => expect(comments.textContent).toContain('Looks right'));
  expect(comments.textContent).toContain(`dana on ${id(3).slice(-8)}`);
  fireEvent.change(within(comments).getByRole('textbox', { name: 'Write a comment' }), {
    target: { value: ' Check the title ' },
  });
  fireEvent.click(within(comments).getByRole('button', { name: 'Comment' }));
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]).toEqual({
    method: 'POST',
    action: 'comments',
    body: { brandId, version: id(3), body: 'Check the title' },
  });
  const on = within(comments).getAllByRole('combobox')[1] as HTMLSelectElement;
  await waitFor(() => expect(on.options).toHaveLength(2));
  fireEvent.change(on, { target: { value: TITLE } });
  fireEvent.change(within(comments).getByRole('textbox', { name: 'Write a comment' }), {
    target: { value: 'This one' },
  });
  fireEvent.click(within(comments).getByRole('button', { name: 'Comment' }));
  await waitFor(() => expect(sent).toHaveLength(2));
  expect(sent[1]?.body).toEqual({ brandId, version: id(3), body: 'This one', target: TITLE });
});

test('the owner turns protection off; a non-owner refused sees FORBIDDEN, why, and what to do', async () => {
  const { sent, region } = panel({
    status: 403,
    body: {
      error: 'FORBIDDEN',
      detail: "Only the brand's owner can change which versions are protected.",
    },
  });
  const protection = await region('Protection');
  // The section is there from the start; its boxes come with the protection read.
  await within(protection).findByRole('checkbox', { name: 'Published' });
  expect(protection.textContent).toContain('Published is protected');
  expect(within(protection).getByRole('button', { name: 'Propose instead' })).toBeTruthy();
  fireEvent.click(within(protection).getByRole('checkbox', { name: 'Published' }));
  fireEvent.click(within(protection).getByRole('button', { name: 'Save' }));
  const alert = await waitFor(() => within(protection).getByRole('alert'));
  expect(sent).toEqual([{ method: 'PUT', action: 'protection', body: { brandId, refs: [] } }]);
  expect(alert.textContent).toContain('FORBIDDEN');
  expect(alert.textContent).toContain(
    "Only the brand's owner can change which versions are protected.",
  );
  // The owner decides; the non-owner's own way through is a proposal.
  expect(within(alert).getByRole('button', { name: 'Propose instead' })).toBeTruthy();
});

test('a Backend that says the user is not the owner leaves the boxes shut and says why', async () => {
  const { region } = panel(
    { status: 200, body: {} },
    {
      protection: { protect: ['published'], defaulted: false, canChange: false },
    },
  );
  const protection = await region('Protection');
  expect(
    ((await within(protection).findByRole('checkbox', { name: 'Published' })) as HTMLInputElement)
      .disabled,
  ).toBe(true);
  expect(protection.textContent).toContain(
    "Only the brand's owner can change which versions are protected.",
  );
  expect(within(protection).queryByRole('button', { name: 'Save' })).toBeNull();
});
