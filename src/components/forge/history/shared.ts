import { useQueryClient } from '@tanstack/react-query';
import { readForgeHistory } from '@/lib/library/templateSources';
import { FORGE_STALE_MS, forgeQueryKeys } from '../queryKeys';

/** One version in forge-store's graph (`GET …/graph`), newest first. */
export type ForgeGraphVersion = {
  id: string;
  parent: string | null;
  merge: string | null;
  by: unknown;
  at: string;
  refs: string[];
};
export type ForgeProposal = {
  id: string;
  title: string;
  from: string | { templateId: string; ref: string };
  into: string;
  state: string;
  approved: boolean;
};
/**
 * One change as forge-store's diff and merge preview name it (`changes[]`): the comp, layer and
 * property it touched, and the values before and after as a person reads them.
 */
export type ForgeChange = {
  op?: string;
  target?: string;
  comp?: string;
  layer?: string;
  property?: string;
  before?: unknown;
  after?: unknown;
};
/** A raw op, all a diff or preview recorded before `changes[]`: its target is the part's address. */
export type ForgeOp = { op?: string; target?: string; before?: unknown; after?: unknown };
/** One part both sides changed, as `merges/preview` names it (`display` holds readable values). */
export type ForgeConflict = {
  target: string;
  base?: unknown;
  ours?: unknown;
  theirs?: unknown;
  comp?: string;
  layer?: string;
  property?: string;
  display?: { base?: unknown; ours?: unknown; theirs?: unknown };
};
export type ForgeResolution = { target: string; choice: 'ours' | 'theirs' };

/** Where every History family reads and writes: one template of one brand. */
export type HistoryScope = { brandId: string; assetId: string };

// Version ids sort by time, so their heads repeat within a minute; the tail tells them apart.
export const short = (id: string) => id.slice(-8);
export const who = (by: unknown) =>
  typeof by === 'string'
    ? by
    : ((by as { user?: string; id?: string } | null)?.user ??
      (by as { id?: string } | null)?.id ??
      '');
export const shown = (value: unknown) =>
  value === undefined || value === null
    ? '∅'
    : typeof value === 'string'
      ? value
      : JSON.stringify(value);

// The Backend's 404s for this API: the brand is not on forge-store, or the asset has no forge
// template. Asking again cannot change either answer.
const SETTLED_NO = new Set([
  'template_forge_versioning_off',
  'template_revision_source_missing',
  'template_forge_route_not_found',
]);

/**
 * The graph the panel opens with. Its answer is also the brand's switch: the tab shows only once it
 * succeeds (TemplateDetail), so a brand whose versioning is not on forge-store sees no change.
 */
export const forgeHistoryGraph = (brandId: string, assetId: string) => ({
  queryKey: forgeQueryKeys.forgeHistory(brandId, assetId, 'graph'),
  queryFn: () =>
    readForgeHistory<{ versions: ForgeGraphVersion[] }>(brandId, assetId, 'graph', {
      limit: '200',
    }),
  staleTime: FORGE_STALE_MS.active,
  retry: (failures: number, error: Error) => failures < 1 && !SETTLED_NO.has(error.message),
});

// Reads keyed by two version ids: a version never changes, so neither does their compare.
const SETTLED_PAIRS = new Set(['diff', 'part-names', 'search-diff']);

/**
 * The template's History query keys, and a refresh after a write: it reads again what the open
 * sections show (closed ones read when opened), except compares of two versions, which a write
 * cannot change.
 */
export function useHistoryKeys({ brandId, assetId }: HistoryScope) {
  const queryClient = useQueryClient();
  const key = (action: string, ...rest: string[]) =>
    forgeQueryKeys.forgeHistory(brandId, assetId, action, ...rest);
  const refresh = () =>
    queryClient.invalidateQueries({
      queryKey: forgeQueryKeys.forgeHistory(brandId, assetId, '').slice(0, 4),
      predicate: (query) => !SETTLED_PAIRS.has(String(query.queryKey[4])),
    });
  return { key, refresh };
}

/** How a refused merge gets past its refusal: read the state again, or preview the merge again. */
export type RefusalWay = 'refresh' | 'preview';
// forge-store's merge refusals: what each means and the way past it. Guards (403/409) wait on
// someone else, so the way is to refresh once they act; a moved or unresolved merge is previewed
// again so the picker shows the parts as they are now.
export const MERGE_REFUSALS = {
  APPROVAL_REQUIRED: { key: 'this_proposal_needs_an_approving_re_2e1bdec0', way: 'refresh' },
  PROTECTED_REF: { key: 'this_branch_is_protected_so_it_can_363c4769', way: 'refresh' },
  template_protected_ref: { key: 'this_branch_is_protected_so_it_can_363c4769', way: 'refresh' },
  TRACKING_REF: { key: 'this_branch_follows_another_templat_531658b5', way: 'refresh' },
  RELEASE_REQUIRED: { key: 'this_branch_is_a_release_so_it_only_8072ae12', way: 'refresh' },
  FORBIDDEN: { key: 'only_the_brand_s_editors_can_merge_41ea06ae', way: 'refresh' },
  REF_CONFLICT: { key: 'this_proposal_or_the_branch_it_merg_bfc19869', way: 'preview' },
  REF_MOVED: { key: 'this_proposal_or_the_branch_it_merg_bfc19869', way: 'preview' },
  PROPOSAL_MOVED: { key: 'this_proposal_or_the_branch_it_merg_bfc19869', way: 'preview' },
  MERGE_PREVIEW_STALE: { key: 'this_proposal_or_the_branch_it_merg_bfc19869', way: 'preview' },
  NOT_FAST_FORWARD: { key: 'this_proposal_or_the_branch_it_merg_bfc19869', way: 'preview' },
  MERGE_UNRESOLVED: { key: 'both_sides_changed_the_same_part_pr_6d9b7d15', way: 'preview' },
  MERGE_CONFLICTS: { key: 'both_sides_changed_the_same_part_pr_6d9b7d15', way: 'preview' },
} as const satisfies Record<string, { key: string; way: RefusalWay }>;
export type MergeRefusalCode = keyof typeof MERGE_REFUSALS;

/** A refusal's code: the error's `code` when the client kept it, else a message that is one. */
export const refusalCode = (error: Error) =>
  (error as Error & { code?: string | null }).code ??
  (/^[A-Za-z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)+$/.test(error.message) ? error.message : null);
