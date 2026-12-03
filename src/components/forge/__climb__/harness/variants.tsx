// @ts-nocheck -- climb grader: fixtures copied from *.test.tsx files, which the Frontend typecheck skips.
// Climb harness: the Variants panel (from VariantsPanel.test.tsx), seeded with a revision family.
// Not a spec.
import {
  type TemplateRevision,
  type TemplateRevisionVariant,
  templateVariantSchema,
} from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { forgeQueryKeys } from '../../queryKeys';
import { VariantsPanel } from '../../VariantsPanel';
import { BRAND, state } from './backend';

export const PANEL_ROOT = '33333333-3333-4333-8333-333333333333';
export const PANEL_VERSION = '66666666-6666-4666-8666-666666666666';

const sourceOf = (assetId: string, versionId: string, name: string) =>
  templateVariantSchema.parse({
    assetId,
    rootAssetId: PANEL_ROOT,
    parentAssetId: assetId === PANEL_ROOT ? null : PANEL_ROOT,
    parentVersionId: assetId === PANEL_ROOT ? null : PANEL_VERSION,
    name,
    sourceKind: 'after_effects',
    originalAssetId: PANEL_ROOT,
    originalVersionId: PANEL_VERSION,
    originalFileName: 'Template.aep',
    source: {
      assetId,
      brandId: BRAND,
      versionId,
      family: 'after_effects_package',
      parseState: 'parsed',
      parser: null,
      parse: null,
      fonts: [],
      ratios: ['1:1'],
      slotCount: 1,
      forgeRunId: null,
      forgeState: null,
      templateKey: null,
      displayName: name,
      parseError: null,
      parsedAt: null,
      createdAt: '2026-10-02T00:00:00Z',
      updatedAt: null,
    },
  }).source;

/**
 * One variant of the family. `revisions` lists `{ id, sourceAssetId, sourceVersionId }` oldest
 * first; `published` names the revision id that is the published head (or none).
 */
export function familyVariant({
  variantId,
  name,
  original = false,
  parentRevisionId = null,
  revisions,
  published = null,
}: {
  variantId: string;
  name: string;
  original?: boolean;
  parentRevisionId?: string | null;
  revisions: Array<{ id: string; sourceAssetId: string; sourceVersionId: string }>;
  published?: string | null;
}): TemplateRevisionVariant {
  return {
    templateId: PANEL_ROOT,
    variantId,
    name,
    original,
    parentRevisionId,
    draftHeadRevisionId: revisions.at(-1)!.id,
    publishedHeadRevisionId: published,
    archivedAt: null,
    tags: [],
    sourceKind: 'after_effects',
    revisions: revisions.map((revision, index) => ({
      templateId: PANEL_ROOT,
      variantId,
      id: revision.id,
      number: index + 1,
      parentRevisionId: index ? revisions[index - 1]!.id : parentRevisionId,
      sourceAssetId: revision.sourceAssetId,
      sourceVersionId: revision.sourceVersionId,
      checksum: 'a'.repeat(64),
      edits: { layers: [], slots: [], orders: [] },
      source: sourceOf(revision.sourceAssetId, revision.sourceVersionId, name),
      publications:
        revision.id === published
          ? [
              {
                templateKey: `tpl-${index + 1}-${name.toLowerCase().replace(/\W+/g, '-')}`,
                bindingId: BRAND,
                workspace: 'test',
                contractHash: 'hash',
              },
            ]
          : [],
      createdAt: '2026-10-02T00:00:00Z',
      createdBy: null,
      nativeCommitId: null,
      dependencies: null,
    })) as TemplateRevision[],
  };
}

/** Renders the Variants panel for `assetId` (one of the family's source assets). */
export function renderVariantsPanel(
  items: TemplateRevisionVariant[],
  assetId: string,
  expectedVersionId: string,
) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData([...forgeQueryKeys.revisionVariants(BRAND, assetId), 'history'], items);
  client.setQueryData(forgeQueryKeys.variantDefaults(BRAND), []);
  state.catalog = items;
  return render(
    <QueryClientProvider client={client}>
      <VariantsPanel
        brandId={BRAND}
        assetId={assetId}
        expectedVersionId={expectedVersionId}
        onInspect={() => undefined}
        onBranch={() => undefined}
        onRender={() => undefined}
      />
    </QueryClientProvider>,
  );
}
