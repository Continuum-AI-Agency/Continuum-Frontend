/**
 * A template's detail sheet: the default view names things and hides identifiers — the render
 * table, the workspace's app name, the asset uuid and the build's template key live only in the
 * Details tab — "Render with this" opens Render on the template, saved variable defaults come back
 * from the variables response's edits, and the checks say what they found where the facts are.
 */

import { afterAll, afterEach, beforeAll, describe, expect, mock, test } from 'bun:test';
import type {
  ApiRenderJob,
  ApiRenderOutput,
  TemplateForgeNeed,
  TemplateRevision,
  TemplateRevisionVariant,
  TemplateSource,
} from '@continuum/contracts';
import { ToastProvider } from '@/components/ui/ToastProvider';

const BRAND = '22222222-2222-4222-8222-222222222222';
const ASSET = '55555555-5555-4555-8555-555555555555';

const SOURCE: TemplateSource = {
  assetId: ASSET,
  brandId: BRAND,
  versionId: '66666666-6666-4666-8666-666666666666',
  family: 'after_effects',
  parseState: 'parsed',
  parser: 'py_aep',
  parse: {
    parser: 'py_aep',
    sourceFamily: 'after_effects',
    appVersion: null,
    filename: 'd2f9637b-8fde-4b8a-9c3e-1a2b3c4d5e6f.aep',
    comps: [],
    ratios: [
      { ratio: '1:1', width: 1080, height: 1080, comps: ['Main 1x1'] },
      { ratio: '9:16', width: 1080, height: 1920, comps: ['Story 9x16'] },
    ],
    slots: [],
    fonts: [],
    staticText: [],
    warnings: [],
  },
  fonts: ['HeadingNow-36CompBold'],
  ratios: ['1:1', '9:16'],
  slotCount: 1,
  forgeRunId: 'run-1',
  forgeState: 'published',
  templateKey: '133',
  displayName: 'StarCraft Promo',
  parseError: null,
  parsedAt: null,
  createdAt: '2026-09-01T00:00:00Z',
  updatedAt: '2026-09-12T00:00:00Z',
};

const TEST_USER = '33333333-3333-4333-8333-333333333333';
const revisionFor = (id: string, variantId: string): TemplateRevision => ({
  id,
  variantId,
  templateId: ASSET,
  number: 1,
  parentRevisionId: null,
  sourceAssetId: ASSET,
  sourceVersionId: SOURCE.versionId,
  checksum: 'a'.repeat(64),
  edits: { layers: [], slots: [], orders: [] },
  createdAt: '2026-10-31T00:00:00Z',
  createdBy: TEST_USER,
  nativeCommitId: null,
  dependencies: null,
  source: SOURCE,
  publications: [],
});
const revisionRow = revisionFor(
  '11111111-1111-4111-8111-111111111111',
  '11111111-1111-4111-8111-222222222222',
);
const revisionVariant: TemplateRevisionVariant = {
  templateId: ASSET,
  variantId: revisionRow.variantId,
  name: 'Edit variant',
  original: false,
  parentRevisionId: null,
  draftHeadRevisionId: revisionRow.id,
  publishedHeadRevisionId: null,
  archivedAt: null,
  tags: [],
  sourceKind: 'after_effects',
  revisions: [revisionRow],
};

let revisionCatalogForTest: TemplateRevisionVariant[] = [];

const CONTINUUM_WORKSPACE = {
  id: '77777777-7777-4777-8777-777777777777',
  picinst: 'Continuum_app',
  environmentKey: 'prod',
  clientKey: 'starcraft_b17d81',
  isDefault: true,
};
const PARSED_WORKSPACE = {
  id: '88888888-8888-4888-8888-888888888888',
  picinst: 'Parsed_app',
  environmentKey: 'prod',
  clientKey: 'starcraft_b17d81',
  isDefault: false,
};
const PUBLISHED_RUN = {
  run_id: 'run-1',
  state: 'published',
  done: true,
  ok: true,
  progress: null,
  findings: [],
  needs: [] as TemplateForgeNeed[],
  error: null,
  root_table: 'tpl_starcraft_b17d81_starcraft_promo_root',
  application: 'Continuum_app',
};
let workspaces = [CONTINUUM_WORKSPACE];
let run: typeof PUBLISHED_RUN | null = PUBLISHED_RUN;
let fontReadiness = {
  fonts: [{ family: 'HeadingNow-36CompBold', layers: 4, held: true }],
  missing: 0,
  parseState: 'parsed' as const,
};
let jobs: ApiRenderJob[] = [];
let variableParseState = 'parsed';

const job = (overrides: Partial<ApiRenderJob>): ApiRenderJob => ({
  id: crypto.randomUUID(),
  brandId: BRAND,
  templateKey: '133',
  templateName: 'StarCraft Promo',
  contractHash: 'hash',
  taskUid: 'T1',
  status: 'finished',
  test: true,
  outputs: [],
  delivery: [],
  error: null,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  label: null,
  renderRequestId: null,
  renderSetId: null,
  renderSetRowId: null,
  rootRowId: null,
  parentRowId: null,
  renderSetName: null,
  labelPath: [],
  renderSetRevision: null,
  templateSource: null,
  environment: null,
  fit: null,
  judge: null,
  deliveryTarget: null,
  slackDelivery: null,
  approval: null,
  ...overrides,
});

const file = (fileName: string): ApiRenderOutput => ({
  id: `hash-${fileName}`,
  kind: 'image',
  fileName,
  mimeType: 'image/jpeg',
  url: `https://cdn.test/${fileName}`,
  width: null,
  height: null,
  assetId: null,
  versionId: null,
});
const sendTemplateToForge = mock(async (..._args: unknown[]) => SOURCE);
const advanceTemplateForgeRun = mock(
  async (_brandId: string, _assetId: string, _action: string) => undefined,
);
const pushTemplateFonts = mock(async (_brandId: string, _assetId: string, fire: boolean) =>
  fire
    ? {
        fired: true as const,
        families: ['HeadingNow-36CompBold'],
        linked: [
          {
            filename: 'HeadingNow-36CompBold.otf',
            postScriptName: 'HeadingNow-36CompBold',
          },
        ],
        alreadyLinked: [],
        refused: [],
        wrote: true,
      }
    : {
        fired: false as const,
        families: ['HeadingNow-36CompBold'],
        files: [{ filename: 'HeadingNow-36CompBold.otf', bytes: 1024 }],
      },
);

const healTemplateFonts = mock(async (_brandId: string, _assetId: string) => ({
  fromPackage: [],
  fromGoogle: ['Fresh Parsed Face'],
  stillMissing: [],
}));
const repairTemplateText = mock(async (..._args: unknown[]) => ({
  filename: 'repaired.aep',
  checksum: 'a'.repeat(64),
  slotKeys: ['text__headline'],
  inlineBase64: 'YWJj',
}));
const uploadNewAssetVersion = mock(async (..._args: unknown[]) => ({
  versionId: '99999999-9999-4999-8999-999999999999',
}));
const previewTemplateRebind = mock(async (..._args: unknown[]) => ({
  checksum: 'b'.repeat(64),
  requiresReview: false,
  slots: [{ slotKey: 'text__headline', kind: 'text', status: 'bound' }],
}));
const confirmTemplateRebind = mock(async (..._args: unknown[]) => undefined);

mock.module('@/lib/library/templateSources', () => ({
  fetchTemplateAuthoringUserId: async () => TEST_USER,
  openTemplateAuthoringWorkingCopy: async (
    _templateId: string,
    request: { variantId: string; baseRevisionId: string },
  ) => ({
    id: '44444444-4444-4444-8444-444444444444',
    brandId: BRAND,
    principalId: TEST_USER,
    templateId: ASSET,
    variantId: request.variantId,
    baseRevisionId: request.baseRevisionId,
    sourceAssetId: ASSET,
    sourceVersionId: SOURCE.versionId,
    sourceChecksum: 'a'.repeat(64),
    createdAt: '2026-10-31T00:00:00Z',
    closedAt: null,
    landedRevisionId: null,
  }),
  fetchTemplateRevisionVariants: async () => revisionCatalogForTest,
  fetchTemplateVariables: async () => ({
    variables: [
      {
        key: 'Headline',
        label: 'Headline',
        kind: 'text',
        required: true,
        multiple: false,
        accept: [],
        options: [],
        description: null,
        reserved: false,
        role: null,
        roleSource: null,
        charBudget: 24,
        comps: ['Main 1x1'],
        sample: null,
        placement: null,
      },
    ],
    edits: [
      {
        slotKey: 'Headline',
        defaultValue: 'Saved copy',
        assetId: ASSET,
        kind: 'text',
        updatedAt: '2026-09-12T00:00:00Z',
      },
    ],
    parseState: variableParseState,
  }),
  fetchRenderWorkspaces: async () => workspaces,
  fetchTemplateFonts: async () => fontReadiness,
  editableTemplateFonts: async () => [
    {
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      brandId: BRAND,
      family: 'Geneva',
      style: 'normal',
      format: 'ttf',
      postScriptName: 'Geneva',
    },
  ],
  pushTemplateFonts,
  saveTemplateVariables: async () => undefined,
  sendTemplateToForge,
  advanceTemplateForgeRun,
  // The Source file panel renders for real, from these. Mocking the panels themselves would
  // replace them for their own tests too: a multi-file Bun run shares mocks.
  previewTemplateRebind,
  confirmTemplateRebind,
  repairTemplateText,
  fetchTemplateRun: async () => null,
  fetchTemplateMappingReview: async () => ({
    state: 'ready',
    identityAvailable: true,
    slotCount: 1,
    matchedSlots: 1,
    fields: [
      {
        key: 'headline',
        label: 'Headline',
        kind: 'text',
        slotKey: 'Headline',
        slotName: 'Headline',
        comps: ['Main 1x1'],
        sample: 'Hello',
        match: 'layer_id',
      },
    ],
    unmatchedSlots: [],
    ignoredSlots: [],
  }),
  healTemplateFonts,
  fetchTemplateEvents: async () => [
    {
      id: 'e1',
      at: '2026-09-22T01:01:09Z',
      stage: 'parse',
      level: 'info',
      message: 'Read 9 variables in 4 format(s); it uses 3 font(s).',
      detail: null,
    },
  ],
  uploadTemplateFontFiles: async () => ({ stored: [], refused: [] }),
}));
mock.module('@/components/forge/useForgeRun', () => ({
  useForgeRun: () => ({
    run,
    pushed: true,
    loading: false,
    refresh: async () => undefined,
  }),
}));

mock.module('@/components/forge/TemplateAuthoringEditor', () => ({
  TemplateAuthoringEditor: (props: {
    brandId: string;
    assetId: string;
    versionId: string | null;
  }) => (
    <div
      data-testid="authoring-source"
      data-source-key={`${props.brandId}:${props.assetId}:${props.versionId ?? ''}`}
    />
  ),
}));
mock.module('@/lib/library/versions', () => ({
  listAssetVersions: async () => [],
  uploadNewAssetVersion,
}));
mock.module('@/components/forge/OutputSettingsPanel', () => ({
  OutputSettingsPanel: () => <h3>Output settings</h3>,
}));
// The Renders section subscribes to job changes; the sheet's tests need no live channel.
mock.module('@/lib/supabase/realtime', () => ({
  subscribeToRowBroadcasts: () => () => undefined,
}));
mock.module('@/StudioCanvas/nodes/api-render/apiRendersApi', () => ({
  apiRendersApi: {
    getContract: async () => ({
      publishCheck: { state: 'pass', issues: [], workerAttachmentId: 7, media: [] },
    }),
    listJobs: async () => ({ items: jobs, nextCursor: null }),
    listRenderSets: async () => ({ items: [{ id: 'set-1' }, { id: 'set-2' }], nextCursor: null }),
    libraryState: async (_brandId: string, assetIds: string[]) => ({
      items: assetIds.map((assetId) => ({
        assetId,
        reviewStatus: 'none',
        versionNumber: 4,
        versionCount: 4,
        commentCount: 3,
      })),
    }),
  },
}));

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  chooseOption,
  installPickerDomGlobals,
  openSelect,
} from '@/components/automations/workspace/pickers/pickerTestHarness';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@/components/library/__tests__/renderWithCreativeI18n';
import { TemplateDetail } from './TemplateDetail';

installPickerDomGlobals();

// happy-dom never fetches an image, so every image element reads as finished with no pixels — what
// a broken image looks like to the render frame's pre-commit check (`imageFailed`). Here images decode.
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

afterEach(() => {
  cleanup();
  workspaces = [CONTINUUM_WORKSPACE];
  run = PUBLISHED_RUN;
  fontReadiness = {
    fonts: [{ family: 'HeadingNow-36CompBold', layers: 4, held: true }],
    missing: 0,
    parseState: 'parsed',
  };
  jobs = [];
  variableParseState = 'parsed';
  healTemplateFonts.mockClear();
  pushTemplateFonts.mockClear();
  advanceTemplateForgeRun.mockClear();
  repairTemplateText.mockClear();
  uploadNewAssetVersion.mockClear();
  previewTemplateRebind.mockClear();
  confirmTemplateRebind.mockClear();
});

/** What a person sees: everything except a hidden (inactive, kept-mounted) tab panel. */
function visibleText(): string {
  const clone = document.body.cloneNode(true) as HTMLElement;
  for (const hidden of clone.querySelectorAll('[hidden]')) hidden.remove();
  return clone.textContent ?? '';
}

/** A fact's value, read off the fact list by its label. */
const fact = (label: string) =>
  [...document.querySelectorAll('dt')].find((dt) => dt.textContent === label)?.nextElementSibling
    ?.textContent;

/** One CHECKS row's text, found by its mono name. */
const check = (name: string) =>
  within(screen.getByRole('list', { name: 'Checks' }))
    .getAllByRole('listitem')
    .find((row) => row.querySelector('.font-mono')?.textContent === name)!;

function renderDetail(
  onOpenRender = mock((_intent: unknown) => undefined),
  source: TemplateSource = SOURCE,
  options?: {
    variants?: TemplateRevisionVariant[];
    initialTab?: string;
    onOpenRevision?: (revision: TemplateRevision, tab?: string) => void;
  },
) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(['forge', BRAND, 'template-variants'], []);
  revisionCatalogForTest = options?.variants ?? [];
  client.setQueryData(['forge', BRAND, 'revision-variants', ASSET], revisionCatalogForTest);
  const tree = (nextSource: TemplateSource) => (
    <QueryClientProvider client={client}>
      <ToastProvider>
        <TemplateDetail
          brandId={BRAND}
          source={nextSource}
          onBack={() => undefined}
          onRename={() => undefined}
          onOpenRender={onOpenRender}
          onChanged={async () => undefined}
          initialTab={options?.initialTab}
          revisionId={options?.variants?.[0]?.draftHeadRevisionId}
          onOpenRevision={options?.onOpenRevision}
          onOpenVariant={options?.onOpenRevision ? () => undefined : undefined}
        />
      </ToastProvider>
    </QueryClientProvider>
  );
  const view = render(tree(source));
  return {
    onOpenRender,
    rerenderSource: (nextSource: TemplateSource) => view.rerender(tree(nextSource)),
  };
}

describe('TemplateDetail', () => {
  test('the header variant switch preserves Layers while selecting an exact revision of shared bytes', async () => {
    const next = revisionFor(
      '77777777-7777-4777-8777-111111111111',
      '77777777-7777-4777-8777-222222222222',
    );
    const onOpenRevision = mock((_revision: TemplateRevision, _tab?: string) => {});
    renderDetail(undefined, SOURCE, {
      initialTab: 'layers',
      onOpenRevision,
      variants: [
        { ...revisionVariant, original: true },
        {
          ...revisionVariant,
          name: 'Second variant',
          variantId: next.variantId,
          draftHeadRevisionId: next.id,
          revisions: [next],
        },
      ],
    });
    fireEvent.change(await screen.findByRole('combobox', { name: 'Inspect template variant' }), {
      target: { value: next.variantId },
    });
    expect(onOpenRevision).toHaveBeenCalledWith(next, 'layers');
  });

  test('Author stays attached to the open immutable source and beta revision tabs remain available', async () => {
    renderDetail(undefined, SOURCE, { variants: [revisionVariant] });
    const tabs = screen.getByRole('tablist');
    expect(within(tabs).getByRole('tab', { name: 'Edit layers', exact: true })).toBeTruthy();
    expect(within(tabs).getByRole('tab', { name: /Variants/ })).toBeTruthy();
    const authorTab = within(tabs).getByRole('tab', { name: 'Author', exact: true });

    fireEvent.click(authorTab);

    const authoringSource = await screen.findByTestId('authoring-source');
    expect(authoringSource.getAttribute('data-source-key')).toBe(
      `${BRAND}:${ASSET}:${SOURCE.versionId}`,
    );
  });

  test('layer editing is beside Checks in the preview inspector', async () => {
    renderDetail();
    const edit = await screen.findByRole('tab', { name: 'Edit layers', exact: true });
    const tabs = edit.closest('[role="tablist"]');
    expect(tabs).toBeTruthy();
    expect(
      within(tabs as HTMLElement).getByRole('tab', { name: 'Checks', exact: true }),
    ).toBeTruthy();
  });
  test('identifiers stay inside the Details tab; the default view names things', async () => {
    renderDetail();
    // The saved default comes from `edits` — it is on screen once the variables have loaded.
    expect(((await screen.findByLabelText('Headline default')) as HTMLInputElement).value).toBe(
      'Saved copy',
    );

    const text = visibleText();
    expect(text).toContain('StarCraft Promo');
    expect(text).toContain('Ready to render');
    expect(text).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}/i);
    expect(text).not.toMatch(/Continuum_app|tpl_|root_table|template \d+|\b133\b/i);
    fireEvent.click(screen.getByRole('tab', { name: 'Output' }));
    expect(await screen.findByRole('heading', { name: 'Output settings' })).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: 'Details' }));
    await waitFor(() => expect(visibleText()).toContain(ASSET));
    const opened = visibleText();
    expect(opened).toContain('tpl_starcraft_b17d81_starcraft_promo_root');
    expect(opened).toContain('Continuum_app');
    expect(opened).toContain(ASSET);
  });

  test('the header reads the template’s Library thread: comments, versions and a link to it', async () => {
    renderDetail();
    const comments = await screen.findByTitle('Comments in the Library');
    expect(comments.textContent).toBe('3 comments');
    expect(screen.getByText('4 file versions')).toBeTruthy();
    const href = screen.getByRole('link', { name: /Open in Library/ }).getAttribute('href') ?? '';
    expect(href.startsWith('/library?')).toBe(true);
    expect(new URLSearchParams(href.split('?')[1]).get('assetId')).toBe(ASSET);
  });

  test('a brand with two workspaces is never asked to pick one', async () => {
    // A build always lands in the brand's own space in the shared sub-app, so there is nothing
    // to choose — the page used to offer a numbered "Workspace 1 / Workspace 2" select here,
    // which asked the person about our deployment topology to name a template.
    workspaces = [CONTINUUM_WORKSPACE, PARSED_WORKSPACE];
    run = null;
    renderDetail();
    fireEvent.click(await screen.findByRole('button', { name: 'Set up details' }));
    await screen.findByRole('textbox', { name: 'Template name' });
    expect(screen.queryByRole('combobox', { name: 'Render workspace' })).toBeNull();
    expect(visibleText()).not.toMatch(/Workspace \d/);

    // And the build carries no workspace to the server.
    fireEvent.change(screen.getByRole('textbox', { name: 'Template name' }), {
      target: { value: 'winter_promo' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Set up template' }));
    await waitFor(() => expect(sendTemplateToForge).toHaveBeenCalledTimes(1));
    // Three arguments, and none of them a workspace.
    expect(sendTemplateToForge.mock.calls[0]).toHaveLength(3);
    expect(sendTemplateToForge.mock.calls[0]?.[2]).toBe('winter_promo');
  });

  test('Render with this opens Render on the template', async () => {
    const { onOpenRender } = renderDetail();
    fireEvent.click(await screen.findByRole('button', { name: 'Render with this' }));
    expect(onOpenRender).toHaveBeenCalledWith({ templateKey: '133' });
  });

  test('reports unread font requirements truthfully instead of claiming none', async () => {
    fontReadiness = { fonts: [], missing: 0, parseState: 'pending' };
    renderDetail(undefined, { ...SOURCE, parseState: 'pending', parse: null, fonts: [] });
    await waitFor(() => expect(fact('Fonts')).toBe('Not known yet'));
    expect(check('Fonts').textContent).toContain('Waiting for your file to be read');
    expect(visibleText()).not.toMatch(/All 0 found|No fonts used/);
  });

  test('refreshes pending font state from readiness without mixing in stale source names', async () => {
    fontReadiness = { fonts: [], missing: 0, parseState: 'pending' };
    const pending = { ...SOURCE, parseState: 'pending' as const, parse: null, fonts: [] };
    const { rerenderSource } = renderDetail(undefined, pending);
    await waitFor(() => expect(fact('Fonts')).toBe('Not known yet'));

    fontReadiness = {
      fonts: [{ family: 'Fresh Parsed Face', layers: 2, held: false }],
      missing: 1,
      parseState: 'parsed',
    };
    rerenderSource({
      ...SOURCE,
      fonts: [],
      versionId: '99999999-9999-4999-8999-999999999999',
      updatedAt: '2026-09-14T12:00:00Z',
    });

    await waitFor(() => expect(fact('Fonts')).toBe('1 · 1 missing'));
    expect(check('Fonts').textContent).toContain('1 of 1 missing: Fresh Parsed Face');
    expect(visibleText()).not.toContain('HeadingNow');

    // A missing face is the common case, so the footer fixes it rather than pointing at it.
    fireEvent.click(screen.getByRole('button', { name: 'Fix problems' }));
    await waitFor(() => expect(healTemplateFonts).toHaveBeenCalledWith(BRAND, ASSET));
    fireEvent.click(screen.getByRole('button', { name: 'Fonts details' }));
    expect(await screen.findByText('Fresh Parsed Face · missing')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add font files' })).toBeTruthy();
  });

  test('with nothing to fix, Investigate opens the ingest trail', async () => {
    run = { ...PUBLISHED_RUN, state: 'failed', ok: false };
    renderDetail(undefined, { ...SOURCE, templateKey: null, forgeState: 'failed' });
    fireEvent.click(await screen.findByRole('button', { name: 'Investigate' }));
    expect(
      await screen.findByText('Read 9 variables in 4 format(s); it uses 3 font(s).', {
        selector: 'ol span',
      }),
    ).toBeTruthy();
  });

  test('Fix retries a failed initial parse', async () => {
    variableParseState = 'failed';
    run = null;
    renderDetail(undefined, { ...SOURCE, parse: null, parseState: 'failed', templateKey: null });
    fireEvent.click(await screen.findByRole('button', { name: 'Fix problems' }));
    await waitFor(() => expect(healTemplateFonts).toHaveBeenCalledWith(BRAND, ASSET));
  });

  test('Fix resumes a build waiting for packaged footage', async () => {
    run = {
      ...PUBLISHED_RUN,
      state: 'needs_input',
      needs: [
        {
          id: 'media:logo',
          kind: 'asset',
          reason: 'Upload failed',
          slot: { stableKey: 'logo', type: 'mediaSource-image', label: 'Logo' },
          options: [],
        },
      ],
    };
    renderDetail(undefined, { ...SOURCE, templateKey: null, forgeState: 'needs_input' });
    fireEvent.click(await screen.findByRole('button', { name: 'Fix problems' }));
    await waitFor(() =>
      expect(advanceTemplateForgeRun).toHaveBeenCalledWith(BRAND, ASSET, 'resume'),
    );
  });

  test('missing AEP footage has a named drop target beside the preview', async () => {
    renderDetail(undefined, {
      ...SOURCE,
      parse: {
        ...SOURCE.parse!,
        missingFootage: [{ name: 'Hero video', file: 'Footage/hero.mov' }],
      },
    });
    const repair = screen.getByRole('region', { name: 'Missing media repair' });
    expect(within(repair).getByText(/1 missing media file/)).toBeTruthy();
    expect(within(repair).getByText('Hero video')).toBeTruthy();
    expect(within(repair).getByText('Footage/hero.mov')).toBeTruthy();
    expect(repair.querySelector('input[type="file"]')).toBeTruthy();
    expect(
      screen.getByRole('tab', { name: 'Replace file' }).getAttribute('aria-selected'),
    ).not.toBe('true');
  });

  test('reviews a dry plan before installing held faces', async () => {
    renderDetail();
    fireEvent.click(await screen.findByRole('button', { name: 'Fonts details' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Review font install' }));
    expect(await screen.findByText(/HeadingNow-36CompBold\.otf/)).toBeTruthy();
    expect(pushTemplateFonts).toHaveBeenNthCalledWith(1, BRAND, ASSET, false, [
      'HeadingNow-36CompBold',
    ]);

    fireEvent.click(screen.getByRole('button', { name: 'Install fonts' }));
    expect(await screen.findByText(/installed.*HeadingNow-36CompBold/i)).toBeTruthy();
    expect(pushTemplateFonts).toHaveBeenNthCalledWith(2, BRAND, ASSET, true, [
      'HeadingNow-36CompBold',
    ]);
  });

  test('mapping and render checks say what they proved; a draft offers its test render', async () => {
    run = { ...PUBLISHED_RUN, state: 'draft_ready' };
    renderDetail(undefined, { ...SOURCE, templateKey: null, forgeState: 'draft_ready' });
    const rows = within(await screen.findByRole('list', { name: 'Checks' })).getAllByRole(
      'listitem',
    );
    expect(rows.map((row) => row.querySelector('.font-mono')?.textContent)).toEqual([
      'Read your file',
      'Fonts',
      'Set up',
      'Connect layers',
      'Test render',
      'Publish',
    ]);
    expect(check('Test render').textContent).toContain(
      'We render one watermarked frame to make sure each variable shows up in the right place.',
    );
    expect(screen.getByText('2 to do').getAttribute('role')).toBe('status');

    fireEvent.click(within(check('Test render')).getByRole('button', { name: 'Test render' }));
    await waitFor(() =>
      expect(advanceTemplateForgeRun).toHaveBeenCalledWith(BRAND, ASSET, 'smoke'),
    );
  });

  test('facts read formats, unassigned variables, sets and the last render from cached reads', async () => {
    jobs = [
      job({ status: 'failed', updatedAt: new Date(Date.now() - 60 * 60_000).toISOString() }),
      job({ finishedAt: new Date(Date.now() - 2 * 60 * 60_000).toISOString() }),
    ];
    renderDetail();
    await waitFor(() => expect(fact('Last render')).toBe('2h ago'));
    expect(screen.getByRole('img', { name: '1 of 2 done' })).toBeTruthy();
    expect(fact('Formats')).toBe('1:19:16');
    await waitFor(() => expect(fact('Variables')).toBe('1 · 1 unassigned'));
    await waitFor(() => expect(fact('Sets')).toBe('2'));
  });

  test('the preview shows the picked format’s own file, whatever order the job listed them in', async () => {
    jobs = [
      job({
        label: 'Spain',
        renderSetName: 'Launch week',
        finishedAt: new Date(Date.now() - 2 * 60 * 60_000).toISOString(),
        // The fleet's order, not the template's: the story file first.
        outputs: [file('Story_9x16_ooqxxwb.jpg'), file('Main_1x1_1mjxxwb.jpg')],
      }),
    ];
    renderDetail();
    const preview = await screen.findByRole('group', { name: 'Template preview' });
    const frame = () => preview.querySelector('[data-slot="format-preview-frame"]') as HTMLElement;

    const square = await within(preview).findByRole('img', { name: 'StarCraft Promo · 1:1' });
    expect(square.getAttribute('src')).toBe('https://cdn.test/Main_1x1_1mjxxwb.jpg');
    expect(frame().style.aspectRatio).toBe('1080 / 1080');
    expect(within(preview).getByText('Rendered · 2h ago')).toBeTruthy();

    fireEvent.click(within(preview).getByRole('button', { name: 'Story 9x16' }));
    expect(
      within(preview).getByRole('img', { name: 'StarCraft Promo · 9:16' }).getAttribute('src'),
    ).toBe('https://cdn.test/Story_9x16_ooqxxwb.jpg');
    expect(frame().style.aspectRatio).toBe('1080 / 1920');

    fireEvent.click(within(preview).getByRole('button', { name: 'Estimate' }));
    expect(within(preview).getByRole('img', { name: '9:16 layout' })).toBeTruthy();
    expect(within(preview).getByText('Estimate · wireframe')).toBeTruthy();

    // Its renders live in the right-hand inspector and remain grouped by their set.
    fireEvent.click(screen.getByRole('tab', { name: 'Render ledger' }));
    expect(await screen.findByRole('button', { name: /Launch week/ })).toBeTruthy();
    expect(screen.getByText('Spain')).toBeTruthy();
  });

  test('a moved text box becomes a reviewed AEP revision, not just a preview offset', async () => {
    const source = {
      ...SOURCE,
      parse: {
        ...SOURCE.parse!,
        slots: [
          {
            key: 'text__headline',
            name: 'Headline',
            kind: 'text' as const,
            origin: 'direct' as const,
            driver: 'static' as const,
            comps: ['Main 1x1'],
            layerIds: [25],
            instances: [
              {
                compId: 3,
                comp: 'Main 1x1',
                layerId: 25,
                box: [100, 100, 300, 200],
                compSize: [1080, 1080],
              },
            ],
          },
        ],
      },
    } as TemplateSource;
    renderDetail(undefined, source);
    fireEvent.click(await screen.findByRole('button', { name: 'Repair text' }));
    const box = screen.getByRole('button', { name: 'Move Headline' });
    fireEvent.keyDown(box, { key: 'ArrowRight' });
    const font = await screen.findByRole('button', { name: 'Geneva · normal' });
    const data: Record<string, string> = {};
    const dataTransfer = {
      types: ['application/x-continuum-template-font'],
      setData: (type: string, value: string) => {
        data[type] = value;
      },
      getData: (type: string) => data[type] ?? '',
      effectAllowed: 'copy',
      dropEffect: 'copy',
    };
    fireEvent.dragStart(font, { dataTransfer });
    fireEvent.dragOver(box, { dataTransfer });
    fireEvent.drop(box, { dataTransfer });
    fireEvent.click(screen.getByRole('button', { name: 'Save text layout' }));
    await waitFor(() => expect(confirmTemplateRebind).toHaveBeenCalledTimes(1));
    expect(repairTemplateText).toHaveBeenCalledWith(ASSET, {
      brandId: BRAND,
      expectedVersionId: SOURCE.versionId,
      moves: [{ compId: 3, layerId: 25, dx: 1, dy: 0, dw: 0, dh: 0, font: 'Geneva' }],
    });
    expect(uploadNewAssetVersion.mock.calls[0]?.[0]).toMatchObject({
      brandId: BRAND,
      assetId: ASSET,
      baseVersionId: SOURCE.versionId,
    });
    expect(previewTemplateRebind).toHaveBeenCalledTimes(1);
  });

  test('keeps a saved but unapplied text revision visible after rebind review fails', async () => {
    const source = {
      ...SOURCE,
      parse: {
        ...SOURCE.parse!,
        slots: [
          {
            key: 'text__headline',
            name: 'Headline',
            kind: 'text' as const,
            origin: 'direct' as const,
            driver: 'static' as const,
            comps: ['Main 1x1'],
            layerIds: [25],
            instances: [
              {
                compId: 3,
                comp: 'Main 1x1',
                layerId: 25,
                box: [100, 100, 300, 200],
                compSize: [1080, 1080],
              },
            ],
          },
        ],
      },
    } as TemplateSource;
    previewTemplateRebind.mockRejectedValueOnce(new Error('Review is unavailable'));
    renderDetail(undefined, source);
    fireEvent.click(await screen.findByRole('button', { name: 'Repair text' }));
    fireEvent.keyDown(screen.getByRole('button', { name: 'Move Headline' }), { key: 'ArrowRight' });
    fireEvent.click(screen.getByRole('button', { name: 'Save text layout' }));
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Your text changes are saved but not live yet',
    );
    expect(screen.getByRole('alert').textContent).toContain('Review is unavailable');
    expect(confirmTemplateRebind).not.toHaveBeenCalled();
    expect(
      (screen.getByRole('button', { name: 'Preview changes' }) as HTMLButtonElement).disabled,
    ).toBe(false);
  });

  test('switching tabs keeps an unsaved variable edit', async () => {
    renderDetail();
    const field = (await screen.findByLabelText('Headline default')) as HTMLInputElement;
    fireEvent.change(field, { target: { value: 'Unsaved copy' } });
    fireEvent.click(screen.getByRole('tab', { name: /Variants/ }));
    fireEvent.click(screen.getByRole('tab', { name: 'Variables' }));
    expect((screen.getByLabelText('Headline default') as HTMLInputElement).value).toBe(
      'Unsaved copy',
    );
    expect(screen.getByText('1 changed')).toBeTruthy();
  });
});
