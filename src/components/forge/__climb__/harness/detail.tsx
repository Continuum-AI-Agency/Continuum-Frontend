// @ts-nocheck -- climb grader: fixtures copied from *.test.tsx files, which the Frontend typecheck skips.
// Climb harness: the template page (TemplateDetail), from TemplateDetail.test.tsx. The host mirrors
// ForgeWorkbench: opening a revision or variant remounts the page on it, on the tab it asked for
// (a revision opens on Variants unless a tab is named). Not a spec.
import { afterAll, beforeAll, expect, mock } from 'bun:test';
import type {
  TemplateRevision,
  TemplateRevisionVariant,
  TemplateSource,
} from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { installPickerDomGlobals } from '@/components/automations/workspace/pickers/pickerTestHarness';
import { ToastProvider } from '@/components/ui/ToastProvider';
import { TemplateDetail } from '../../TemplateDetail';
import { BRAND, revisionOf, spies, state, TEMPLATE_ID, variantOf } from './backend';
import { mainButtons, nameOf, onMainScreen } from './screen';

const WAIT = { timeout: 3000 };
const PUBLISHED_RUN = {
  run_id: 'run-1',
  state: 'published',
  done: true,
  ok: true,
  progress: null,
  findings: [],
  needs: [],
  error: null,
  root_table: 'tpl_starcraft_b17d81_starcraft_promo_root',
  application: 'Continuum_app',
};

mock.module('@/components/forge/useForgeRun', () => ({
  useForgeRun: () => ({
    run: PUBLISHED_RUN,
    pushed: true,
    loading: false,
    refresh: async () => undefined,
  }),
}));
mock.module('@/components/forge/TemplateAuthoringEditor', () => ({
  TemplateAuthoringEditor: () => <div data-testid="authoring-source" />,
}));
const realVersions = { ...(await import('@/lib/library/versions')) };
mock.module('@/lib/library/versions', () => ({
  ...realVersions,
  listAssetVersions: async () => [],
  uploadNewAssetVersion: async () => ({ versionId: '99999999-9999-4999-8999-999999999999' }),
}));
mock.module('@/components/forge/OutputSettingsPanel', () => ({
  OutputSettingsPanel: () => <h3>Output settings</h3>,
}));
mock.module('@/lib/supabase/realtime', () => ({
  subscribeToPostgresChanges: () => () => undefined,
}));
mock.module('@/StudioCanvas/nodes/api-render/apiRendersApi', () => ({
  apiRendersApi: {
    getContract: async () => ({
      publishCheck: { state: 'pass', issues: [], workerAttachmentId: 7, media: [] },
    }),
    listJobs: async () => ({ items: [], nextCursor: null }),
    listRenderSets: async () => ({ items: [], nextCursor: null }),
    libraryState: async (_brandId: string, assetIds: string[]) => ({
      items: assetIds.map((assetId) => ({
        assetId,
        reviewStatus: 'none',
        versionNumber: 1,
        versionCount: 1,
        commentCount: 0,
      })),
    }),
  },
}));
installPickerDomGlobals();

// happy-dom never decodes images; here images decode (from TemplateDetail.test.tsx).
let imagePrototype: object | null = null;
let naturalWidth: PropertyDescriptor | undefined;
beforeAll(() => {
  imagePrototype = Object.getPrototypeOf(document.createElement('img')) as object;
  naturalWidth = Object.getOwnPropertyDescriptor(imagePrototype, 'naturalWidth');
  Object.defineProperty(imagePrototype, 'naturalWidth', { configurable: true, get: () => 1 });
});
afterAll(() => {
  if (imagePrototype && naturalWidth)
    Object.defineProperty(imagePrototype, 'naturalWidth', naturalWidth);
});

export const PAGE_ASSET = '55555555-5555-4555-8555-555555555555';
export const PAGE_VERSION = '66666666-6666-4666-8666-666666666666';
export function pageSource(over: Partial<TemplateSource> = {}): TemplateSource {
  return {
    assetId: PAGE_ASSET,
    brandId: BRAND,
    versionId: PAGE_VERSION,
    family: 'after_effects',
    parseState: 'parsed',
    parser: 'py_aep',
    parse: {
      parser: 'py_aep',
      sourceFamily: 'after_effects',
      appVersion: null,
      filename: 'promo.aep',
      comps: [
        {
          name: 'Middle Text line',
          width: 400,
          height: 300,
          durationSec: 5,
          frameRate: 30,
          isDelivery: true,
        },
      ],
      ratios: [{ ratio: '4:3', width: 400, height: 300, comps: ['Middle Text line'] }],
      slots: [],
      fonts: [],
      staticText: [],
      warnings: [],
    },
    fonts: [],
    ratios: ['4:3'],
    slotCount: 1,
    forgeRunId: 'run-1',
    forgeState: 'published',
    templateKey: '133',
    displayName: 'StarCraft Promo',
    parseError: null,
    parsedAt: null,
    createdAt: '2026-09-01T00:00:00Z',
    updatedAt: '2026-09-12T00:00:00Z',
    ...over,
  } as TemplateSource;
}
/** A page revision whose source is `source`. */
export const pageRevision = (
  id: string,
  variantId: string,
  number: number,
  source: TemplateSource,
  parentRevisionId: string | null = null,
) =>
  revisionOf({
    id,
    variantId,
    number,
    parentRevisionId,
    sourceAssetId: source.assetId,
    sourceVersionId: source.versionId!,
    source,
  } as never);
export const pageVariant = (
  variantId: string,
  name: string,
  revisions: TemplateRevision[],
  over: Partial<TemplateRevisionVariant> = {},
) => variantOf({ variantId, name, revisions, templateId: TEMPLATE_ID, ...over });

export const navigations: Array<{ to: string; tab: string | undefined }> = [];
function TemplatePageHost({
  source,
  revisionId,
  tab,
}: {
  source: TemplateSource;
  revisionId?: string;
  tab?: string;
}) {
  const [view, setView] = useState({ source, revisionId, tab });
  return (
    <TemplateDetail
      key={`${view.source.assetId}:${view.revisionId ?? 'head'}`}
      brandId={BRAND}
      source={view.source}
      initialTab={view.tab}
      revisionId={view.revisionId}
      onBack={() => undefined}
      onRename={() => undefined}
      onOpenRender={() => undefined}
      onChanged={async () => undefined}
      onOpenRevision={async (revision: TemplateRevision, nextTab = 'variants') => {
        navigations.push({ to: revision.id, tab: nextTab });
        setView({
          source: revision.source as TemplateSource,
          revisionId: revision.id,
          tab: nextTab,
        });
      }}
      onOpenVariant={async (assetId: string, nextTab?: string) => {
        navigations.push({ to: assetId, tab: nextTab });
        const revision = state.catalog
          .flatMap((variant) => variant.revisions)
          .find((item) => item.sourceAssetId === assetId);
        setView({
          source: (revision?.source as TemplateSource) ?? { ...view.source, assetId },
          revisionId: undefined,
          tab: nextTab,
        });
      }}
    />
  );
}

/** Renders the template page on `revisionId` of `state.catalog`. */
export function renderTemplatePage({
  source,
  revisionId,
  tab,
}: {
  source: TemplateSource;
  revisionId?: string;
  tab?: string;
}) {
  navigations.length = 0;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <TemplatePageHost source={source} revisionId={revisionId} tab={tab} />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

/** Records whether a tab matching `name` is ever the selected one. */
export function watchSelectedTab(name: RegExp) {
  let seen = false;
  const check = () => {
    const selected = document.querySelector('[role="tab"][aria-selected="true"]');
    if (selected && name.test(nameOf(selected))) seen = true;
  };
  const observer = new MutationObserver(check);
  observer.observe(document.body, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['aria-selected'],
  });
  return { seen: () => (check(), seen), stop: () => observer.disconnect() };
}

/** Opens the Edit layers tab and waits for its panel. */
export async function openEditLayersTab() {
  fireEvent.click(await screen.findByRole('tab', { name: /^edit layers$/i }, WAIT));
  await waitFor(
    () =>
      expect(
        screen.getByRole('tab', { name: /^edit layers$/i }).getAttribute('aria-selected'),
      ).toBe('true'),
    WAIT,
  );
}

/**
 * C9: on a read-only revision, the Edit layers tab offers /edit as (a )?new variant/i; clicking it
 * branches (branchTemplateVersion or the working-copy opener) and opens the editor without
 * switching to the Variants tab.
 */
export async function checkEditAsNewVariant() {
  await openEditLayersTab();
  const panel = () => [...document.querySelectorAll('[role="tabpanel"]')].find(onMainScreen);
  let button: HTMLElement | undefined;
  await waitFor(() => {
    const active = panel();
    button = active ? mainButtons(/edit as (a )?new variant/i, active)[0] : undefined;
    if (!button)
      throw new Error(
        `the Edit layers tab offers no /edit as (a )?new variant/i button; it says: ${(active?.textContent ?? '').slice(0, 200)}`,
      );
  }, WAIT);
  const variantsTab = watchSelectedTab(/variants/i);
  try {
    const before = spies.branches.mock.calls.length + spies.workingCopies.mock.calls.length;
    fireEvent.click(button!);
    await waitFor(() => {
      if (spies.branches.mock.calls.length + spies.workingCopies.mock.calls.length <= before)
        throw new Error('clicking did not branch (no branchTemplateVersion or working-copy open)');
    }, WAIT);
    await waitFor(() => {
      const editor = screen.queryByRole('region', { name: 'Template layer editor' });
      if (!editor || !onMainScreen(editor)) throw new Error('the layer editor did not open');
    }, WAIT);
    const selected = document.querySelector('[role="tab"][aria-selected="true"]');
    expect(selected ? nameOf(selected) : '').toMatch(/^edit layers$/i);
    expect(variantsTab.seen()).toBe(false);
  } finally {
    variantsTab.stop();
  }
}
