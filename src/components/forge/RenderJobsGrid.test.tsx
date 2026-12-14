/**
 * Renders — the brand's ledger — against a mocked render API.
 *
 * What this guards: the list (recreated from RenderGrids.test.tsx), text search over name,
 * template display name, set, ad account, ad and channel; clickable sort headers; collapsible
 * groups by template display name (ratio twins merge, names per workspace, collapse survives a
 * detail round trip); each job's delivery chain in every state it can be in; a refresh that only
 * changes an approval; the workspace column hidden by default; and a row expanding into its
 * detail with the step timeline.
 */

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, mock, test } from 'bun:test';
import {
  type ApiRenderFileSpecs,
  type ApiRenderJob,
  type ApiRenderTemplateSummary,
  type ForgeOutputLibraryState,
  LIBRARY_API,
  WEB_COMPONENT_BINDING_ID,
} from '@continuum/contracts';
import type { RowBroadcastSubscription } from '@/lib/supabase/realtime';

const HOUR = 3_600_000;
const BATCH = '99999999-9999-4999-8999-999999999991';
const ago = (hours: number) => new Date(Date.now() - hours * HOUR).toISOString();

const DEFAULT_BINDING = '55555555-5555-4555-8555-555555555551';
const CLIENT_BINDING = '55555555-5555-4555-8555-555555555552';
const BASE: ApiRenderJob = {
  id: '11111111-1111-4111-8111-111111111111',
  brandId: '22222222-2222-4222-8222-222222222222',
  templateKey: '133',
  templateName: 'StarCraft Promo',
  contractHash: 'hash',
  taskUid: 'T1',
  status: 'finished',
  test: true,
  outputs: [],
  delivery: [],
  error: null,
  createdAt: ago(0),
  updatedAt: ago(0),
  label: null,
  batchId: BATCH,
  createdByEmail: 'michelle@example.com',
  renderRequestId: null,
  renderSetId: null,
  renderSetRowId: null,
  rootRowId: null,
  parentRowId: null,
  renderSetName: 'Campaign set',
  labelPath: ['Root', 'Spain'],
  renderSetRevision: null,
  templateSource: null,
  bindingId: DEFAULT_BINDING,
  environment: 'Continuum_app',
  fit: null,
  judge: null,
  deliveryTarget: null,
  slackDelivery: null,
  approval: null,
};

const REPLACE = {
  action: 'replace' as const,
  adAccountId: 'act_1',
  campaignId: 'c1',
  campaignName: 'Launch Q3',
  adsetId: 's1',
  adsetName: 'Iberia 18–34',
  adId: '1201',
  adName: 'Hero story',
};

const MADRID: ApiRenderJob = {
  ...BASE,
  id: '11111111-1111-4111-8111-111111111112',
  label: 'Madrid',
  labelPath: ['Root', 'Madrid'],
  createdAt: ago(3),
  updatedAt: ago(2.9),
  outputs: [
    {
      id: 'o1',
      kind: 'image',
      fileName: 'madrid_1080x1920.png',
      mimeType: 'image/png',
      url: 'https://cdn.example.com/madrid.png',
      width: 1080,
      height: 1920,
      assetId: '77777777-7777-4777-8777-777777777771',
      versionId: '77777777-7777-4777-8777-777777777772',
    },
  ],
  slackDelivery: {
    destinationId: '66666666-6666-4666-8666-666666666661',
    channelName: 'renders',
    status: 'posted',
    permalink: 'https://slack.com/archives/C1/p1',
    postedAt: ago(2.8),
  },
  deliveryTarget: { ...REPLACE, adAccountName: 'StarCraft Ads' },
  approval: { status: 'pending' },
};

const ROMA: ApiRenderJob = {
  ...BASE,
  id: '11111111-1111-4111-8111-111111111113',
  label: 'Roma',
  labelPath: ['Root', 'Roma'],
  status: 'failed',
  error: 'The fleet refused this render.',
  createdAt: ago(2),
  slackDelivery: {
    destinationId: '66666666-6666-4666-8666-666666666662',
    channelName: 'client-review',
    status: 'skipped',
    reason: 'The render did not pass its check',
  },
};

const PROMO: ApiRenderJob = {
  ...BASE,
  id: '11111111-1111-4111-8111-111111111114',
  templateKey: '200',
  templateName: '[DRAFT/agent] summer_sale',
  label: 'Promo B',
  labelPath: ['Promo B'],
  renderSetName: null,
  status: 'rendering',
  createdAt: ago(1),
  deliveryTarget: { ...REPLACE, adId: '1202', adName: 'Carousel square' },
  approval: { status: 'rejected', decidedAt: ago(0.5) },
};

const TEMPLATE = {
  key: '133',
  name: 'forge_bench_starcraft',
  bindingId: DEFAULT_BINDING,
  environment: 'Continuum_app',
  displayName: 'StarCraft Promo',
};

const environment = (bindingId: string, workspace: string, isDefault: boolean) => ({
  bindingId,
  workspace,
  environmentKey: 'prod',
  clientKey: 'forge',
  isDefault,
  status: { state: 'ready', workspace },
});

let jobsFixture: ApiRenderJob[] = [];
const prepareMasterDownload = mock(async () => ({
  path: '/api/ai-studio/renders/master-downloads/test',
}));
const masterDownloadStatus = mock(async () => ({ status: 'failed' as const }));
const getFileSpecs = mock(
  async (_brandId: string, _jobId: string, outputId: string): Promise<ApiRenderFileSpecs> => ({
    outputId,
    status: 'measured' as const,
    video: {
      codec: 'dnxhd',
      profile: 'DNXHR HQ',
      frameRate: 25,
      frameRateRational: '25/1',
      bitDepth: 8,
    },
    audioStreams: [1, 2, 3, 4].map((index) => ({
      index,
      codec: 'pcm_s24le',
      channels: 1,
      sampleRate: 48000,
      bitDepth: 24,
    })),
    probedAt: '2026-10-09T00:00:00Z',
  }),
);
let templatesFixture: Partial<ApiRenderTemplateSummary>[] = [];
let clientTemplatesFixture: Partial<ApiRenderTemplateSummary>[] = [];
let environmentsFixture = [environment(DEFAULT_BINDING, 'Continuum_app', true)];
let realtime: RowBroadcastSubscription | undefined;
const listJobs = mock(async (_brandId: string, _limit: number, options?: { batchId?: string }) => ({
  items: options?.batchId
    ? jobsFixture.filter((job) => job.batchId === options.batchId)
    : jobsFixture,
  nextCursor: null,
}));
const getJob = mock(async (_brandId: string, id: string) =>
  jobsFixture.find((job) => job.id === id),
);
const listEnvironments = mock(async () => ({ items: environmentsFixture }));
// No contract unless a test answers one: the detail then names formats from the job alone.
const getContract = mock(
  async (_brandId: string, _templateKey: string, _bindingId?: string | null): Promise<unknown> => {
    throw new Error('contract_unavailable');
  },
);
let libraryStateFixture: ForgeOutputLibraryState[] = [];
const libraryState = mock(async (_brandId: string, assetIds: string[]) => ({
  items: libraryStateFixture.filter((item) => assetIds.includes(item.assetId)),
}));
const listTemplates = mock(async (_brandId: string, bindingId?: string | null) => ({
  items: bindingId === CLIENT_BINDING ? clientTemplatesFixture : bindingId ? [] : templatesFixture,
  nextCursor: null,
}));

mock.module('@/StudioCanvas/nodes/api-render/apiRendersApi', () => ({
  apiRendersApi: {
    listJobs,
    getJob,
    listRenderSets: async () => ({ items: [], nextCursor: null }),
    listEnvironments,
    getContract,
    listTemplates,
    libraryState,
    prepareMasterDownload,
    masterDownloadStatus,
    getFileSpecs,
  },
}));
mock.module('@/lib/supabase/client', () => ({
  createSupabaseBrowserClient: () => ({ realtime: { setAuth: async () => undefined } }),
}));
mock.module('@/lib/supabase/realtime', () => ({
  subscribeToRowBroadcasts: (options: RowBroadcastSubscription) => {
    realtime = options;
    return () => undefined;
  },
}));

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@/components/library/__tests__/renderWithCreativeI18n';
import { RenderFileSpecs } from './RenderFileSpecs';
import { RenderJobsGrid } from './RenderJobsGrid';

const BRAND = BASE.brandId;

/** The row names in document order — what a person reads top to bottom. */
const rowOrder = () => {
  const text = screen.getByRole('table').textContent ?? '';
  return ['Madrid', 'Roma', 'Promo B']
    .filter((name) => text.includes(name))
    .sort((a, b) => text.indexOf(a) - text.indexOf(b));
};

/** The brand's ledger opens on batches; its "Pieces" cell is what makes a row read as one. */
const findBatchRow = async () =>
  waitFor(() => {
    const row = screen
      .getAllByText(/^\d+ renders? · \d+ files?$/)
      .map((element) => element.closest('tr'))
      .find((element): element is HTMLTableRowElement => element !== null);
    if (!row) throw new Error('Batch row is not in the table yet');
    return row;
  });

/**
 * Every fixture shares one batch, so the job-level assertions below run inside it: the list a
 * person sees after opening the batch the Render click made.
 */
async function renderLedger(
  jobs: ApiRenderJob[],
  templates: Partial<ApiRenderTemplateSummary>[],
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  { open = true }: { open?: boolean } = {},
) {
  jobsFixture = jobs;
  templatesFixture = templates;
  const view = render(
    <QueryClientProvider client={client}>
      <RenderJobsGrid brandId={BRAND} />
    </QueryClientProvider>,
  );
  const batchRow = await findBatchRow();
  if (!open) return view;
  fireEvent.click(batchRow);
  await screen.findByText(jobs[0]?.label ?? 'Spain');
  return view;
}

// happy-dom never fetches an image, so every image element reads as finished with no pixels — exactly what
// a broken image looks like to the ledger's pre-commit check. Here images decode; the broken-file
// test fires the error itself.
let imagePrototype: object | null = null;
let naturalWidth: PropertyDescriptor | undefined;
beforeAll(() => {
  imagePrototype = Object.getPrototypeOf(document.createElement('img')) as object;
  naturalWidth = Object.getOwnPropertyDescriptor(imagePrototype, 'naturalWidth');
  Object.defineProperty(imagePrototype, 'naturalWidth', { configurable: true, get: () => 1 });
});
afterAll(() => {
  if (imagePrototype && naturalWidth) {
    Object.defineProperty(imagePrototype, 'naturalWidth', naturalWidth);
  }
});

// The Library answers each row's still: a 96 px copy of the asset, never the full render.
const realFetch = globalThis.fetch;
const stillOf = (assetId: string) => `https://cdn.test/still-96/${assetId}.webp`;

beforeEach(() => {
  globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
    if (String(input).endsWith(LIBRARY_API.stills)) {
      const { assetIds } = JSON.parse(String(init?.body)) as { assetIds: string[] };
      return Response.json({ stills: Object.fromEntries(assetIds.map((id) => [id, stillOf(id)])) });
    }
    return realFetch(input as RequestInfo, init);
  }) as unknown as typeof fetch;
  realtime = undefined;
  libraryState.mockClear();
  listJobs.mockClear();
  getJob.mockClear();
  listEnvironments.mockClear();
  getContract.mockClear();
  listTemplates.mockClear();
  prepareMasterDownload.mockClear();
  masterDownloadStatus.mockClear();
  getFileSpecs.mockClear();
});

afterEach(() => {
  cleanup();
  globalThis.fetch = realFetch;
  clientTemplatesFixture = [];
  libraryStateFixture = [];
  environmentsFixture = [environment(DEFAULT_BINDING, 'Continuum_app', true)];
});

describe('RenderJobsGrid', () => {
  test('lists the brand’s renders', async () => {
    // Recreated from RenderGrids.test.tsx. The raw build name is no longer shown: the group reads
    // its prettified display name, and the row reads its own label.
    jobsFixture = [BASE];
    templatesFixture = [];
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <RenderJobsGrid brandId={BRAND} />
      </QueryClientProvider>,
    );
    // First, one row per Render click: what it rendered, from which set, how much, who.
    const batch = within(await findBatchRow());
    expect(batch.getByText('StarCraft Promo')).toBeTruthy();
    expect(batch.getByText('Campaign set')).toBeTruthy();
    expect(batch.getByText('1 render · 0 files')).toBeTruthy();
    expect(batch.getByText('finished')).toBeTruthy();
    expect(batch.getByText('michelle@example.com')).toBeTruthy();
    expect(screen.getByText(/1 batch • 1 render loaded/)).toBeTruthy();
    expect(screen.queryByText('Spain')).toBeNull();

    fireEvent.click(batch.getByText('StarCraft Promo'));
    expect(await screen.findByText('Spain')).toBeTruthy();
    expect(listJobs).toHaveBeenLastCalledWith(
      BRAND,
      50,
      expect.objectContaining({ batchId: BATCH }),
    );
    expect(screen.getByText('StarCraft Promo · Campaign set')).toBeTruthy();
    expect(screen.queryByText('forge_bench_starcraft')).toBeNull();
    expect(screen.getByText('Spain')).toBeTruthy();
    expect(screen.getByText('Root')).toBeTruthy();
    expect(screen.getByText('Campaign set')).toBeTruthy();
    expect(screen.getByText('finished')).toBeTruthy();
    expect(screen.getByText(/1 render • 1 finished • 0 in flight/)).toBeTruthy();
    // No app names in the default view: the Workspace column starts hidden.
    expect(screen.queryByText('Continuum_app')).toBeNull();
    expect(screen.getByRole('button', { name: /Columns/ })).toBeTruthy();
    expect(listEnvironments).not.toHaveBeenCalled();
    expect(listTemplates).not.toHaveBeenCalled();
  }, 30_000);

  test('two Render clicks are two batches; one opens into only its renders and comes back', async () => {
    const OTHER = '99999999-9999-4999-8999-999999999992';
    const later: ApiRenderJob = {
      ...PROMO,
      batchId: OTHER,
      createdByEmail: 'duane@example.com',
      outputs: [],
    };
    await renderLedger([MADRID, ROMA, later], [TEMPLATE], undefined, { open: false });
    const rows = screen.getAllByText(/^\d+ renders? · \d+ files?$/).map((cell) => cell.textContent);
    // Newest click first; a batch counts every render in it and every file a zip would hold.
    expect(rows).toEqual(['1 render · 0 files', '2 renders · 1 file']);
    expect(screen.getByText('1 of 1 rendering')).toBeTruthy();
    expect(screen.getByText('1 of 2 failed')).toBeTruthy();
    expect(screen.queryByText('Madrid')).toBeNull();

    fireEvent.click(screen.getByText('2 renders · 1 file'));
    expect(await screen.findByText('Madrid')).toBeTruthy();
    expect(screen.getByText('Roma')).toBeTruthy();
    expect(screen.queryByText('Promo B')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /All batches/ }));
    expect(await screen.findByText('1 render · 0 files')).toBeTruthy();
    expect(screen.queryByText('Madrid')).toBeNull();
  }, 30_000);

  test('each batch reads its outputs’ Library review in one read: approved of total, toned by the furthest behind', async () => {
    const OTHER = '99999999-9999-4999-8999-999999999992';
    const asset = (n: number) => `77777777-7777-4777-8777-77777777778${n}`;
    const output = (n: number) => ({ ...MADRID.outputs[0]!, id: `o${n}`, assetId: asset(n) });
    const later: ApiRenderJob = {
      ...PROMO,
      batchId: OTHER,
      status: 'finished',
      outputs: [output(1), output(2), output(3)],
    };
    const state = (n: number, reviewStatus: ForgeOutputLibraryState['reviewStatus']) => ({
      assetId: asset(n),
      reviewStatus,
      versionNumber: 1,
      versionCount: 1,
      commentCount: 0,
    });
    libraryStateFixture = [
      state(1, 'approved'),
      state(2, 'approved'),
      state(3, 'in_review'),
      { ...state(0, 'needs_changes'), assetId: MADRID.outputs[0]!.assetId! },
    ];
    await renderLedger([MADRID, ROMA, later], [TEMPLATE], undefined, { open: false });

    const laterRow = within(screen.getByText('1 render · 3 files').closest('tr') as HTMLElement);
    const pill = await laterRow.findByText('2/3 approved');
    expect(pill.closest('[title]')?.getAttribute('title')).toBe('Library review: In review');
    const firstRow = within(screen.getByText('2 renders · 1 file').closest('tr') as HTMLElement);
    expect(
      (await firstRow.findByText('0/1 approved')).closest('[title]')?.getAttribute('title'),
    ).toBe('Library review: Needs changes');
    // Every output on the page, in one call.
    expect(libraryState).toHaveBeenCalledTimes(1);
    expect([...(libraryState.mock.calls[0]?.[1] ?? [])].sort()).toEqual(
      [asset(1), asset(2), asset(3), MADRID.outputs[0]!.assetId!].sort(),
    );
  }, 30_000);

  test('the Variant · revision column reads "Rev N · date", the digest when no revision came back, and names the gap when it has none', async () => {
    const SHA = `${'a1b2c3d4e5'.repeat(6)}f1b2`;
    const OTHER_SHA = `${'0f9e8d7c6b'.repeat(6)}a0b1`;
    const pinned: ApiRenderJob = {
      ...BASE,
      id: 'job-pinned',
      label: 'Pinned',
      templateSource: { assetId: 'asset-1', versionId: 'ver-1', sha256: SHA, versionNumber: null },
    };
    const revised: ApiRenderJob = {
      ...BASE,
      id: 'job-revised',
      label: 'Revised',
      createdAt: '2026-09-10T12:00:00.000Z',
      templateSource: {
        assetId: 'asset-1',
        versionId: 'ver-2',
        sha256: OTHER_SHA,
        versionNumber: 2,
      },
    };
    await renderLedger([pinned, revised, { ...BASE, id: 'job-legacy', label: 'Legacy' }], []);
    expect(screen.getByRole('columnheader', { name: /Variant · revision/ })).toBeTruthy();
    // The source revision and the day the render ran, the full digest one hover away.
    // `feat(forge): the ledger names the variant a render used, or says unchecked` (6104ec94)
    // wrapped the label so the variant can sit beside it, and the title moved to that
    // wrapper — so the hover text is read off the labelled ancestor, not the label itself,
    // and it now also says whether a variant was recorded (this fixture records none).
    expect(screen.getByText('Rev 2 · Sep 10').closest('[title]')?.getAttribute('title')).toBe(
      `Template version ${OTHER_SHA} — variant unchecked`,
    );
    // No revision read back: the digest, elided the same way the lineage panel elides it.
    expect(screen.getByText('a1b2c3d4e5…')).toBeTruthy();
    // ...and the render whose bytes nobody recorded says so, rather than showing an empty cell
    // that reads like "nothing to see here".
    expect(screen.getByText('Unrecorded')).toBeTruthy();
    // Pasting a digest out of a handoff finds the renders that used it.
    fireEvent.change(screen.getByLabelText('Search renders'), { target: { value: SHA } });
    const table = () => screen.getByRole('table').textContent ?? '';
    expect(table()).toContain('Pinned');
    expect(table()).not.toContain('Legacy');
  }, 30_000);

  test('groups by template display name with counts and a status summary, collapsible', async () => {
    await renderLedger([MADRID, ROMA, PROMO], [TEMPLATE]);
    const starcraft = screen.getByRole('button', { name: /StarCraft Promo/ });
    expect(starcraft.textContent).toContain('1 finished · 1 failed');
    expect(starcraft.textContent).toMatch(/2$/);
    const summer = screen.getByRole('button', { name: /Summer sale/ });
    expect(summer.textContent).toContain('1 in flight');
    expect(summer.textContent).toMatch(/1$/);

    fireEvent.click(starcraft);
    expect(starcraft.getAttribute('aria-expanded')).toBe('false');
    expect(rowOrder()).toEqual(['Promo B']);
    fireEvent.click(starcraft);
    expect(rowOrder()).toContain('Madrid');
  }, 30_000);

  test('headers sort: newest first by default, then by name when Name is clicked', async () => {
    await renderLedger([MADRID, ROMA, PROMO], [TEMPLATE]);
    // Newest first; groups follow the order each first appears.
    expect(rowOrder()).toEqual(['Promo B', 'Roma', 'Madrid']);
    fireEvent.click(screen.getByRole('button', { name: /^Name/ }));
    expect(screen.getByRole('columnheader', { name: /Name/ }).getAttribute('aria-sort')).toBe(
      'ascending',
    );
    expect(rowOrder()).toEqual(['Madrid', 'Roma', 'Promo B']);
    // Descending by name puts Roma first, so its template's group leads.
    fireEvent.click(screen.getByRole('button', { name: /^Name/ }));
    expect(rowOrder()).toEqual(['Roma', 'Madrid', 'Promo B']);
  }, 30_000);

  test('search matches name, template, set, ad and channel over the loaded pages', async () => {
    await renderLedger([MADRID, ROMA, PROMO], [TEMPLATE]);
    const search = screen.getByLabelText('Search renders');
    const expectMatch = (query: string, names: string[]) => {
      fireEvent.change(search, { target: { value: query } });
      expect(rowOrder().sort()).toEqual([...names].sort());
    };
    expectMatch('roma', ['Roma']);
    expectMatch('starcraft promo', ['Madrid', 'Roma']);
    expectMatch('summer', ['Promo B']);
    expectMatch('unassigned', ['Promo B']);
    expectMatch('hero story', ['Madrid']);
    expectMatch('starcraft ads', ['Madrid']);
    expectMatch('client-review', ['Roma']);
    expect(screen.getByText(/1 of 3 loaded renders match/)).toBeTruthy();

    fireEvent.change(search, { target: { value: 'nothing like this' } });
    expect(screen.getByText('No loaded renders match “nothing like this”.')).toBeTruthy();
  }, 30_000);

  test('each job shows its delivery chain: Library, Slack and Meta with their states', async () => {
    await renderLedger([MADRID, ROMA, PROMO], [TEMPLATE]);
    const rowOf = (name: string) => screen.getByText(name).closest('tr') as HTMLElement;

    const madrid = within(rowOf('Madrid'));
    expect(madrid.getByLabelText('saved')).toBeTruthy();
    expect(madrid.getByText('#renders')).toBeTruthy();
    expect(madrid.getByText('posted')).toBeTruthy();
    expect(madrid.getByText('Hero story')).toBeTruthy();
    // D15: Meta account › campaign › ad set › ad — the account by name once preflight resolved it.
    const path = madrid.getByText('Meta › StarCraft Ads › Launch Q3 › Iberia 18–34 ›');
    // A dense row truncates, and the whole chain is in the tooltip.
    expect(path.className).toContain('truncate');
    expect(path.parentElement?.getAttribute('title')).toBe(
      'Meta › StarCraft Ads › Launch Q3 › Iberia 18–34 › Hero story (ad account act_1)',
    );
    expect(madrid.getByText('awaiting approval')).toBeTruthy();

    const roma = within(rowOf('Roma'));
    expect(roma.queryByLabelText('saved')).toBeNull();
    expect(roma.getByText('#client-review')).toBeTruthy();
    expect(roma.getByText('skipped').getAttribute('title')).toBe(
      'The render did not pass its check',
    );
    expect(roma.queryByText(/Meta ›/)).toBeNull();

    const promo = within(rowOf('Promo B'));
    // A target stored before names were resolved still names its account, by id.
    expect(promo.getByText('Meta › act_1 › Launch Q3 › Iberia 18–34 ›')).toBeTruthy();
    expect(promo.getByText('Carousel square')).toBeTruthy();
    expect(promo.getByText('rejected')).toBeTruthy();
  }, 30_000);

  test('delivery reasons read as words: an unset bridge is not "held", a lost workspace is not a code', async () => {
    const unset: ApiRenderJob = {
      ...MADRID,
      id: '99999999-9999-4999-8999-999999999991',
      label: 'Bridge unset',
      approval: null,
      delivery: [
        {
          status: 'pending',
          adId: null,
          creativeId: null,
          reason: 'delivery_bridge_unconfigured',
          publishedAt: null,
        },
      ],
    };
    const lost: ApiRenderJob = {
      ...MADRID,
      id: '99999999-9999-4999-8999-999999999992',
      label: 'Workspace gone',
      approval: null,
      delivery: [
        {
          status: 'error',
          adId: null,
          creativeId: null,
          reason: 'binding_unresolved',
          publishedAt: null,
        },
      ],
    };
    await renderLedger([unset, lost], [TEMPLATE]);
    const rowOf = (name: string) => screen.getByText(name).closest('tr') as HTMLElement;
    expect(within(rowOf('Bridge unset')).getByText('delivery not set up')).toBeTruthy();
    expect(within(rowOf('Bridge unset')).queryByText('held for approval')).toBeNull();
    fireEvent.click(screen.getByText('Workspace gone'));
    // The Delivery check says why in its own words.
    expect(
      await screen.findByText(/The workspace this render was made in no longer exists\./),
    ).toBeTruthy();
    expect(document.body.textContent).not.toContain('binding_unresolved');
  }, 30_000);

  test('a row expands into its detail with its file, properties and the checks it went through', async () => {
    await renderLedger([MADRID, ROMA, PROMO], [TEMPLATE]);
    fireEvent.click(screen.getByText('Madrid'));

    expect(await screen.findByRole('heading', { name: 'Madrid' })).toBeTruthy();
    expect(screen.getByText('Root · StarCraft Promo')).toBeTruthy();
    // No contract to name its formats: the file is shown as its own format, at its stored size.
    const preview = screen.getByRole('group', { name: 'Render preview' });
    expect(
      within(preview).getByRole('img', { name: 'Madrid · madrid_1080x1920.png' }),
    ).toBeTruthy();
    expect(
      (preview.querySelector('[data-slot="format-preview-frame"]') as HTMLElement).style
        .aspectRatio,
    ).toBe('1080 / 1920');
    expect(screen.getByRole('link', { name: 'Download PNG' }).getAttribute('href')).toBe(
      'https://cdn.example.com/madrid.png',
    );
    expect(screen.getByRole('link', { name: /Slack post/ }).getAttribute('href')).toBe(
      'https://slack.com/archives/C1/p1',
    );

    const checks = within(screen.getByRole('list', { name: 'Checks' })).getAllByRole('listitem');
    expect(checks.map((row) => row.querySelector('.font-mono')?.textContent)).toEqual([
      'Inputs',
      'Placement',
      'Brand',
      'Render',
      'Judge',
      'Delivery',
    ]);
    const delivery = checks[5]!;
    expect(delivery.textContent).toContain(
      'Saved to Library · posted to #renders · awaiting approval',
    );
    fireEvent.click(within(delivery).getByRole('button', { name: 'Delivery details' }));
    // D15: the detail has room — the chain wraps across lines and every name stays whole.
    const chain = await screen.findByText('Meta › StarCraft Ads › Launch Q3 › Iberia 18–34 ›');
    expect(chain.className).toBe('text-muted-foreground');
    expect(chain.parentElement?.className).toContain('flex-wrap whitespace-normal');

    fireEvent.click(screen.getByRole('button', { name: /All renders/ }));
    await waitFor(() => expect(screen.getByRole('table')).toBeTruthy());
    expect(rowOrder()).toEqual(['Promo B', 'Roma', 'Madrid']);
  }, 30_000);

  test('a job’s detail says where each output stands in the Library and links to its thread', async () => {
    const assetId = MADRID.outputs[0]!.assetId!;
    libraryStateFixture = [
      { assetId, reviewStatus: 'in_review', versionNumber: 3, versionCount: 3, commentCount: 2 },
    ];
    await renderLedger([MADRID, ROMA, PROMO], [TEMPLATE]);
    fireEvent.click(screen.getByText('Madrid'));

    const library = within(await screen.findByRole('list', { name: 'In the Library' }));
    expect(library.getByText('madrid_1080x1920.png')).toBeTruthy();
    expect(await library.findByText('In review')).toBeTruthy();
    expect(library.getByTitle('Comments in the Library').textContent).toBe('2 comments');
    expect(library.getByText('v3').getAttribute('title')).toBe('Version 3 of 3');
    const href = library.getByRole('link', { name: /Open in Library/ }).getAttribute('href') ?? '';
    expect(href.startsWith('/library?')).toBe(true);
    expect(new URLSearchParams(href.split('?')[1]).get('assetId')).toBe(assetId);
    expect(libraryState.mock.calls.at(-1)?.[1]).toEqual([assetId]);
  }, 30_000);

  test('a refresh that only changes the approval updates the badge', async () => {
    // Deciding an approval writes render_approvals, not ad_render_jobs.updated_at: the re-read job
    // ties on updatedAt with the one on screen, and the re-read must win the tie.
    await renderLedger([MADRID], [TEMPLATE]);
    const rowOf = () => within(screen.getByText('Madrid').closest('tr') as HTMLElement);
    expect(rowOf().getByText('awaiting approval')).toBeTruthy();

    jobsFixture = [{ ...MADRID, approval: { status: 'approved', decidedAt: ago(0.1) } }];
    fireEvent.click(screen.getByRole('button', { name: /Refresh/ }));
    await waitFor(() => expect(rowOf().getByText('approved · publishing…')).toBeTruthy());
    expect(rowOf().queryByText('awaiting approval')).toBeNull();
  }, 30_000);

  test('a realtime update refreshes one job while an insert refreshes the ordered page', async () => {
    await renderLedger([MADRID], [TEMPLATE]);
    const initialLists = listJobs.mock.calls.length;
    const update = realtime?.bindings.find((binding) => binding.event === 'UPDATE');
    const insert = realtime?.bindings.find((binding) => binding.event === 'INSERT');

    jobsFixture = [{ ...MADRID, status: 'rendering' }];
    act(() => update?.onRow({ id: MADRID.id, brand_id: BRAND }));
    await waitFor(() => expect(getJob).toHaveBeenCalledWith(BRAND, MADRID.id));
    expect(listJobs).toHaveBeenCalledTimes(initialLists);

    act(() => insert?.onRow({ id: ROMA.id, brand_id: BRAND }));
    await waitFor(() => expect(listJobs.mock.calls.length).toBe(initialLists + 1));
  }, 30_000);

  test('reuses a fresh ledger page after the tab remounts', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const first = await renderLedger([MADRID], [TEMPLATE], client, { open: false });
    first.unmount();

    await renderLedger([MADRID], [TEMPLATE], client, { open: false });
    expect(listJobs).toHaveBeenCalledTimes(1);
  }, 30_000);

  test('a collapsed group stays collapsed after opening a job and coming back', async () => {
    await renderLedger([MADRID, ROMA, PROMO], [TEMPLATE]);
    fireEvent.click(screen.getByRole('button', { name: /StarCraft Promo/ }));
    expect(rowOrder()).toEqual(['Promo B']);

    fireEvent.click(screen.getByText('Promo B'));
    expect(await screen.findByRole('heading', { name: 'Promo B' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /All renders/ }));
    await waitFor(() => expect(screen.getByRole('table')).toBeTruthy());

    expect(
      screen.getByRole('button', { name: /StarCraft Promo/ }).getAttribute('aria-expanded'),
    ).toBe('false');
    expect(rowOrder()).toEqual(['Promo B']);
  }, 30_000);

  test('groups by display name: ratio twins merge, and each workspace names its own keys', async () => {
    // 134 is 133's 9:16 twin under the same name. The client workspace also has a key 133, but it
    // is a different template there — the default workspace's name must not leak onto it.
    const TWIN = { ...TEMPLATE, key: '134', name: 'forge_bench_starcraft_916' };
    environmentsFixture = [
      environment(DEFAULT_BINDING, 'Continuum_app', true),
      environment(CLIENT_BINDING, 'Client_ws', false),
    ];
    clientTemplatesFixture = [
      {
        key: '133',
        name: 'winter_promo',
        bindingId: CLIENT_BINDING,
        environment: 'Client_ws',
        displayName: 'Winter Promo',
      },
    ];
    const romaTwin = { ...ROMA, templateKey: '134', templateName: 'StarCraft Promo' };
    const promoClient = {
      ...PROMO,
      templateKey: '133',
      templateName: 'Winter Promo',
      bindingId: CLIENT_BINDING,
      environment: 'Client_ws',
    };
    await renderLedger([MADRID, romaTwin, promoClient], [TEMPLATE, TWIN]);

    await waitFor(() => expect(screen.getByRole('button', { name: /Winter Promo/ })).toBeTruthy());
    const starcraft = screen.getAllByRole('button', { name: /StarCraft Promo/ });
    expect(starcraft).toHaveLength(1);
    expect(starcraft[0]!.textContent).toContain('1 finished · 1 failed');
    expect(starcraft[0]!.textContent).toMatch(/2$/);
    expect(screen.getByRole('button', { name: /Winter Promo/ }).textContent).toMatch(/1$/);

    fireEvent.click(starcraft[0]!);
    expect(rowOrder()).toEqual(['Promo B']);
  }, 30_000);

  test('one template’s ledger: filtered by the server, grouped by set, its thumbnail the first available format’s file', async () => {
    const file = (fileName: string) => ({
      id: `hash-${fileName}`,
      kind: 'image' as const,
      fileName,
      mimeType: 'image/jpeg',
      url: `https://cdn.test/${fileName}`,
      width: null,
      height: null,
      assetId: null,
      versionId: null,
    });
    const launch: ApiRenderJob = {
      ...BASE,
      id: '11111111-1111-4111-8111-111111111121',
      label: 'Launch',
      labelPath: ['Launch'],
      renderSetName: 'Launch week',
      // The fleet's order, not the template's.
      outputs: [
        file('Producto_individual_con_descuento_9_16_ooqxxwb.jpg'),
        file('Producto_individual_con_descuento_1_1_1mjxxwb.jpg'),
        file('Producto_individual_con_descuento_16_9_9w5xxwa.jpg'),
      ],
    };
    const loose: ApiRenderJob = {
      ...BASE,
      id: '11111111-1111-4111-8111-111111111122',
      label: 'From the canvas',
      labelPath: ['From the canvas'],
      renderSetName: null,
    };
    jobsFixture = [launch, loose];
    const formats = [
      { id: '4:5', label: '4:5', ratio: '4:5', width: null, height: null },
      { id: '1:1', label: '1:1', ratio: '1:1', width: null, height: null },
      { id: '16:9', label: '16:9', ratio: '16:9', width: null, height: null },
    ];
    const view = render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <RenderJobsGrid brandId={BRAND} templateKey="133" formats={formats} />
      </QueryClientProvider>,
    );
    await screen.findByText('Launch');

    expect(listJobs.mock.calls.at(-1)).toEqual([
      BRAND,
      50,
      { renderSetId: undefined, templateKey: '133' },
    ]);
    expect(listTemplates).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /Launch week/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /No set/ })).toBeTruthy();
    expect(screen.queryByLabelText('Filter by render set')).toBeNull();
    const thumbnail = (screen.getByText('Launch').closest('tr') as HTMLElement).querySelector(
      'img',
    );
    expect(thumbnail?.getAttribute('src')).toBe(
      'https://cdn.test/Producto_individual_con_descuento_1_1_1mjxxwb.jpg',
    );
    fireEvent.click(screen.getByText('Launch'));
    const preview = screen.getByRole('group', { name: 'Render preview' });
    expect(preview.querySelector('img')?.getAttribute('src')).toBe(
      'https://cdn.test/Producto_individual_con_descuento_1_1_1mjxxwb.jpg',
    );
    fireEvent.click(screen.getByRole('button', { name: 'All renders' }));

    // Another template's row changing is not this ledger's business.
    const calls = listJobs.mock.calls.length;
    const insert = realtime?.bindings.find((binding) => binding.event === 'INSERT');
    act(() => insert?.onRow({ id: 'other', brand_id: BRAND, template_key: '200' }));
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(listJobs.mock.calls.length).toBe(calls);
    view.unmount();
  }, 30_000);

  test('an unmatched rendered file remains the ledger and detail preview', async () => {
    const fileName = 'rendered_asset.jpg';
    const job: ApiRenderJob = {
      ...MADRID,
      label: 'UTEC 4:5',
      labelPath: ['UTEC 4:5'],
      outputs: [
        {
          ...MADRID.outputs[0]!,
          fileName,
          url: `https://cdn.test/${fileName}`,
        },
      ],
    };
    jobsFixture = [job];
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <RenderJobsGrid
          brandId={BRAND}
          formats={[{ id: '4:5', label: '4:5', ratio: '4:5', width: null, height: null }]}
        />
      </QueryClientProvider>,
    );
    // The rows draw the Library copy's 96 px still; the preview and the download keep the file.
    const still = stillOf(MADRID.outputs[0]!.assetId!);
    await waitFor(async () =>
      expect((await findBatchRow()).querySelector('img')?.getAttribute('src')).toBe(still),
    );
    fireEvent.click(await findBatchRow());
    const row = (await screen.findByText('UTEC 4:5')).closest('tr') as HTMLElement;
    await waitFor(() => expect(row.querySelector('img')?.getAttribute('src')).toBe(still));
    fireEvent.click(row);
    const preview = screen.getByRole('group', { name: 'Render preview' });
    expect(preview.querySelector('img')?.getAttribute('src')).toBe(`https://cdn.test/${fileName}`);
    expect(screen.getByRole('link', { name: 'Download JPG' }).getAttribute('href')).toBe(
      `https://cdn.test/${fileName}`,
    );
  }, 30_000);
  test('previews the Library asset when a 4:5 job lists a non-asset file first', async () => {
    const job: ApiRenderJob = {
      ...MADRID,
      label: 'UTEC 4:5',
      outputs: [
        {
          ...MADRID.outputs[0]!,
          id: 'preview',
          fileName: 'preview_4_5.jpg',
          url: 'https://cdn.test/preview.jpg',
          assetId: null,
          versionId: null,
        },
        {
          ...MADRID.outputs[0]!,
          id: 'asset',
          fileName: '_crl3e9n.jpg',
          url: 'https://cdn.test/asset.jpg',
        },
      ],
    };
    jobsFixture = [job];
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <RenderJobsGrid
          brandId={BRAND}
          formats={[
            {
              id: '4:5',
              label: '4:5',
              ratio: '4:5',
              width: null,
              height: null,
            },
          ]}
        />
      </QueryClientProvider>,
    );
    fireEvent.click(await findBatchRow());
    const row = (await screen.findByText('UTEC 4:5')).closest('tr') as HTMLElement;
    await waitFor(() =>
      expect(row.querySelector('img')?.getAttribute('src')).toBe(
        stillOf(MADRID.outputs[0]!.assetId!),
      ),
    );
    fireEvent.click(row);
    const preview = screen.getByRole('group', { name: 'Render preview' });
    expect(preview.querySelector('[aria-pressed="true"]')?.textContent).toContain('4:5');
    expect(preview.querySelector('img')?.getAttribute('src')).toBe('https://cdn.test/asset.jpg');
  }, 30_000);
  test('a failed render reads its whole sentence, a broken thumbnail falls back to the tile, and Proof and Final are marked', async () => {
    const sentence =
      'The render farm stopped this render after 15 minutes without a file. Render it again; if it keeps timing out, the template may be too heavy for one pass.';
    const expired: ApiRenderJob = {
      ...MADRID,
      id: '11111111-1111-4111-8111-111111111131',
      label: 'Expired link',
      test: false,
    };
    const legacy: ApiRenderJob = {
      ...ROMA,
      id: '11111111-1111-4111-8111-111111111132',
      label: 'Legacy failure',
      error: 'render_error',
    };
    const timedOut: ApiRenderJob = {
      ...ROMA,
      id: '11111111-1111-4111-8111-111111111133',
      label: 'Timed out',
      error: sentence,
    };
    jobsFixture = [expired, legacy, timedOut];
    const madrid = { name: 'Madrid', width: 1080, height: 1920 };
    const formats = [
      { id: 'madrid', label: 'Madrid', ratio: null, comp: madrid, width: 1080, height: 1920 },
    ];
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <RenderJobsGrid brandId={BRAND} formats={formats} />
      </QueryClientProvider>,
    );
    fireEvent.click(await findBatchRow());
    await screen.findByText('Expired link');
    const rowOf = (label: string) => screen.getByText(label).closest('tr') as HTMLElement;

    // The backend's sentence, whole and wrapped; the legacy literal in words, never as the code.
    expect(within(rowOf('Timed out')).getByText(sentence).className).toContain('whitespace-normal');
    expect(
      within(rowOf('Legacy failure')).getByText(
        'The render farm reported an error and sent no file.',
      ),
    ).toBeTruthy();
    expect(screen.getByRole('table').textContent).not.toContain('render_error');

    expect(within(rowOf('Expired link')).getByText('Final')).toBeTruthy();
    expect(within(rowOf('Timed out')).getByText('Proof')).toBeTruthy();

    // An expired signed link: the image is replaced by the empty tile, never a broken image.
    await waitFor(() => expect(rowOf('Expired link').querySelector('img')).not.toBeNull());
    const thumbnail = rowOf('Expired link').querySelector('img') as HTMLImageElement;
    expect(thumbnail.getAttribute('src')).toBe(stillOf(MADRID.outputs[0]!.assetId!));
    fireEvent.error(thumbnail);
    expect(rowOf('Expired link').querySelector('img')).toBeNull();
  }, 30_000);

  test('Continuum’s New Renderer marks its jobs, and a job it handed to After Effects says why', async () => {
    const reason = 'text:raster:arithmetic-underived@Main/Headline';
    const rendered: ApiRenderJob = { ...MADRID, label: 'Rendered here', engine: 'micro' };
    const handedOver: ApiRenderJob = { ...ROMA, label: 'Handed over', engineFallback: reason };
    const farm: ApiRenderJob = {
      ...ROMA,
      id: '11111111-1111-4111-8111-111111111141',
      label: 'Farm only',
    };
    await renderLedger([rendered, handedOver, farm], [TEMPLATE]);
    const rowOf = (label: string) => screen.getByText(label).closest('tr') as HTMLElement;

    expect(within(rowOf('Rendered here')).getByText('New Renderer')).toBeTruthy();
    expect(
      within(rowOf('Handed over')).getByText('New Renderer → After Effects').getAttribute('title'),
    ).toBe(`Sent to After Effects: ${reason}`);
    expect(within(rowOf('Farm only')).queryByText(/New Renderer/)).toBeNull();

    // The detail has room for the reason as words on the page, not only on hover.
    fireEvent.click(screen.getByText('Handed over'));
    expect(await screen.findByRole('heading', { name: 'Handed over' })).toBeTruthy();
    expect(screen.getByText('Renderer')).toBeTruthy();
    expect(screen.getByText(`· handed over by Continuum's New Renderer: ${reason}`)).toBeTruthy();
  }, 30_000);

  test('a web component render wears a Web pill, and its detail reads no render workspace', async () => {
    const webKey = 'web:88888888-8888-4888-8888-888888888888';
    const web: ApiRenderJob = { ...MADRID, label: 'Web hello', engine: 'web', templateKey: webKey };
    await renderLedger([web], [TEMPLATE]);
    const pill = within(screen.getByText('Web hello').closest('tr') as HTMLElement).getByText(
      'Web',
    );
    expect(pill.getAttribute('title')).toBe(
      "Rendered from the web component in Continuum's render browser.",
    );

    fireEvent.click(screen.getByText('Web hello'));
    expect(await screen.findByRole('heading', { name: 'Web hello' })).toBeTruthy();
    await waitFor(() =>
      expect(getContract).toHaveBeenCalledWith(BRAND, webKey, WEB_COMPONENT_BINDING_ID),
    );
    expect(listEnvironments).not.toHaveBeenCalled();
  }, 30_000);

  test('a comp delivered as MP4, MOV and MXF lists every file, previews the playable one, and downloads each', async () => {
    const clip = (fileName: string, mimeType: string) => ({
      id: `hash-${fileName}`,
      kind: 'video' as const,
      fileName,
      mimeType,
      url: `https://cdn.test/${fileName}`,
      width: null,
      height: null,
      assetId: null,
      versionId: null,
    });
    const reel: ApiRenderJob = {
      ...BASE,
      id: '11111111-1111-4111-8111-111111111141',
      label: 'Reel',
      labelPath: ['Reel'],
      // The fleet's order: the MXF first, which no browser plays.
      outputs: [
        clip('Story_9_16_ab12cd.mxf', 'application/mxf'),
        clip('Story_9_16_ab12cd.mov', 'video/quicktime'),
        {
          ...clip('Story_9_16_ab12cd.mp4', 'video/mp4'),
          posterUrl: 'https://cdn.test/poster.jpg',
          libraryUrl: 'https://library.test/Story_9_16_ab12cd.mp4?download=',
        },
      ],
    };
    // A second render whose poster is not made yet.
    const pending: ApiRenderJob = {
      ...reel,
      id: '11111111-1111-4111-8111-111111111142',
      label: 'Fresh reel',
      labelPath: ['Fresh reel'],
      outputs: [clip('Story_9_16_ef34gh.mp4', 'video/mp4')],
    };
    jobsFixture = [reel, pending];
    const story = { name: 'Story 9:16', width: 1080, height: 1920 };
    const formats = [
      { id: 'story', label: 'Story', ratio: '9:16', comp: story, width: 1080, height: 1920 },
    ];
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <RenderJobsGrid brandId={BRAND} formats={formats} />
      </QueryClientProvider>,
    );
    fireEvent.click(await findBatchRow());
    await screen.findByText('Reel');
    expect(
      within(screen.getByText('Reel').closest('tr') as HTMLElement).getByText(
        '1 MP4 · 1 MOV · 1 MXF',
      ),
    ).toBeTruthy();

    // The ledger row draws the video's poster still and never the video: a player per row
    // downloaded every render to paint a thumbnail. No poster yet is a plain tile, still no video.
    const row = screen.getByText('Reel').closest('tr') as HTMLElement;
    expect(row.querySelector('img')?.getAttribute('src')).toBe('https://cdn.test/poster.jpg');
    const freshRow = screen.getByText('Fresh reel').closest('tr') as HTMLElement;
    expect(freshRow.querySelector('img')).toBeNull();
    expect(document.querySelectorAll('tbody video')).toHaveLength(0);

    fireEvent.click(screen.getByText('Reel'));
    await screen.findByRole('heading', { name: 'Reel' });
    const preview = screen.getByRole('group', { name: 'Render preview' });
    // It plays the Library copy (storage behind a CDN), not the fleet's far bucket.
    expect(preview.querySelector('video')?.getAttribute('src')).toBe(
      'https://library.test/Story_9_16_ab12cd.mp4?download=',
    );
    // Opened, the frame shows at once while the video buffers behind it.
    expect(preview.querySelector('video')?.getAttribute('poster')).toBe(
      'https://cdn.test/poster.jpg',
    );
    expect(
      ['MP4', 'MOV', 'MXF'].map((type) =>
        screen.getByRole('link', { name: `Download ${type}` }).getAttribute('href'),
      ),
    ).toEqual([
      'https://library.test/Story_9_16_ab12cd.mp4?download=',
      // Masters stay in the fleet's bucket: no Library copy, so their own address.
      'https://cdn.test/Story_9_16_ab12cd.mov',
      'https://cdn.test/Story_9_16_ab12cd.mxf',
    ]);
    // A file the browser cannot play falls back to words, and the downloads stay.
    fireEvent.error(preview.querySelector('video') as HTMLVideoElement);
    expect(
      within(preview).getByText('This browser can’t play this file. Download it below.'),
    ).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Download MXF' })).toBeTruthy();
    await waitFor(() =>
      expect(screen.getAllByText(/4 tracks × 1 channel/).length).toBeGreaterThan(0),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Remake broadcast MXF' }));
    await waitFor(() =>
      expect(prepareMasterDownload).toHaveBeenCalledWith(reel.id, {
        brandId: BRAND,
        outputId: 'hash-Story_9_16_ab12cd.mxf',
        format: 'mxf',
        remaster: true,
      }),
    );
  }, 30_000);

  test('unavailable specs can be retried without inventing a bit depth', async () => {
    const output = {
      id: 'unknown',
      kind: 'video' as const,
      fileName: 'Unknown.mp4',
      mimeType: 'video/mp4',
      url: 'https://cdn.test/Unknown.mp4',
      width: null,
      height: null,
      assetId: null,
      versionId: null,
    };
    getFileSpecs.mockImplementationOnce(async () => ({
      outputId: output.id,
      status: 'unavailable',
      video: null,
      audioStreams: null,
      probedAt: null,
    }));
    getFileSpecs.mockImplementationOnce(async () => ({
      outputId: output.id,
      status: 'measured',
      video: {
        codec: 'h264',
        profile: null,
        frameRate: 25,
        frameRateRational: '25/1',
        bitDepth: null,
        fieldOrder: 'tt',
      },
      audioStreams: [{ index: 1, codec: 'aac', channels: 2, sampleRate: 44100, bitDepth: null }],
      probedAt: '2026-10-09T00:00:00Z',
    }));
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <RenderFileSpecs brandId={BRAND} jobId={BASE.id} output={output} />
      </QueryClientProvider>,
    );
    const retry = await screen.findByRole('button', { name: 'Retry specs for Unknown.mp4' });
    expect(screen.getByText(/Specs unavailable/)).toBeTruthy();
    fireEvent.click(retry);
    expect(await screen.findByText(/unknown bit depth/)).toBeTruthy();
    expect(screen.getByText(/44.1 kHz/)).toBeTruthy();
    expect(screen.getByText(/Interlaced/)).toBeTruthy();
    expect(screen.getByText('Measured from the delivered file.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Retry specs for Unknown.mp4' })).toBeNull();
    expect(getFileSpecs).toHaveBeenCalledTimes(2);
  });

  test('an MP4-only render offers on-demand MOV and MXF downloads for that exact output', async () => {
    const output = {
      id: 'mp4-output',
      kind: 'video' as const,
      fileName: 'Story_9_16_ab12cd.mp4',
      mimeType: 'video/mp4',
      url: 'https://cdn.test/Story_9_16_ab12cd.mp4',
      width: null,
      height: null,
      assetId: null,
      versionId: null,
    };
    jobsFixture = [{ ...BASE, outputs: [output], label: 'Card 1', labelPath: ['Card 1'] }];
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <RenderJobsGrid
          brandId={BRAND}
          formats={[{ id: 'story', label: 'Story', ratio: '9:16', width: 1080, height: 1920 }]}
        />
      </QueryClientProvider>,
    );
    fireEvent.click(await findBatchRow());
    fireEvent.click(await screen.findByText('Card 1'));
    await screen.findByRole('heading', { name: 'Card 1' });
    expect(screen.getByRole('link', { name: 'Download MP4' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Generate MOV download' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Generate MXF download' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Generate MOV download' }));
    await waitFor(() =>
      expect(prepareMasterDownload).toHaveBeenCalledWith(BASE.id, {
        brandId: BRAND,
        outputId: output.id,
        format: 'mov',
      }),
    );
    expect((await screen.findByRole('alert')).textContent).toBe(
      'MOV conversion failed. Try again.',
    );
  }, 30_000);

  test('the finished Base render shows its labeled Card A MP4 and master download actions', async () => {
    const fileName = 'RENDER_Card_A_(Pre-Match)_qxlkb1c.mp4';
    const output = {
      id: 'card-a',
      kind: 'video' as const,
      fileName,
      mimeType: 'video/mp4',
      url: `https://cdn.test/${fileName}`,
      width: null,
      height: null,
      assetId: null,
      versionId: null,
    };
    jobsFixture = [{ ...BASE, outputs: [output], label: 'Base', labelPath: ['Base'] }];
    const formats = [
      {
        id: 'format-a',
        label: 'RENDER Card A (Pre-Match)',
        ratio: null,
        mediaType: 'MP4 Video (RGB)',
        width: null,
        height: null,
      },
      {
        id: 'format-b',
        label: 'RENDER Card B (Halftime)',
        ratio: null,
        mediaType: 'MP4 Video (RGB)',
        width: null,
        height: null,
      },
    ];
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <RenderJobsGrid brandId={BRAND} formats={formats} />
      </QueryClientProvider>,
    );
    fireEvent.click(await findBatchRow());
    fireEvent.click(await screen.findByText('Base'));
    await screen.findByRole('heading', { name: 'Base' });
    const preview = screen.getByRole('group', { name: 'Render preview' });
    expect(preview.querySelector('video')?.getAttribute('src')).toBe(output.url);
    expect(screen.getByRole('link', { name: 'Download MP4' }).getAttribute('href')).toBe(
      output.url,
    );
    expect(screen.getByRole('button', { name: 'Generate MOV download' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Generate MXF download' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'RENDER Card B (Halftime)' }));
    expect(preview.textContent).toContain('This job did not render this format.');
  }, 30_000);

  test('a finished file remains previewable and downloadable when no template format matches', async () => {
    const fileName = 'Unexpected_Card_A_qxlkb1c.mp4';
    const output = {
      id: 'unmatched-video',
      kind: 'video' as const,
      fileName,
      mimeType: 'video/mp4',
      url: `https://cdn.test/${fileName}`,
      width: null,
      height: null,
      assetId: null,
      versionId: null,
    };
    jobsFixture = [{ ...BASE, outputs: [output], label: 'Base', labelPath: ['Base'] }];
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <RenderJobsGrid
          brandId={BRAND}
          formats={[
            {
              id: 'card-a',
              label: 'RENDER Card A (Pre-Match)',
              ratio: null,
              width: null,
              height: null,
            },
            {
              id: 'card-b',
              label: 'RENDER Card B (Halftime)',
              ratio: null,
              width: null,
              height: null,
            },
          ]}
        />
      </QueryClientProvider>,
    );
    fireEvent.click(await findBatchRow());
    fireEvent.click(await screen.findByText('Base'));
    const preview = screen.getByRole('group', { name: 'Render preview' });
    expect(preview.querySelector('video')?.getAttribute('src')).toBe(output.url);
    expect(screen.getByRole('link', { name: 'Download MP4' }).getAttribute('href')).toBe(
      output.url,
    );
    expect(screen.getByRole('button', { name: 'Generate MOV download' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Generate MXF download' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'RENDER Card A (Pre-Match)' }));
    expect(preview.textContent).toContain('Select the rendered file tab above.');
    fireEvent.click(screen.getByRole('button', { name: fileName }));
    expect(preview.querySelector('video')?.getAttribute('src')).toBe(output.url);
  }, 30_000);
});
