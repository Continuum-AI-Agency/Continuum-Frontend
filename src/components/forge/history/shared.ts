import { useQueryClient } from '@tanstack/react-query';
import { getApiUrl } from '@/lib/api/config';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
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
/** One part both sides changed, as `merges/preview` names it. */
export type ForgeConflict = { target: string; base?: unknown; ours?: unknown; theirs?: unknown };
export type ForgeResolution = { target: string; choice: 'ours' | 'theirs' };
/** One recorded edit (an opset entry): `layer.edit` of `comp:<id>/layer:<n>/prop:<name>`. */
export type ForgeOp = {
  op?: string;
  target?: string;
  before?: unknown;
  after?: unknown;
  /** The layer's name, when the answer names it (the anchor table's slot). */
  layer?: string;
};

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

const quoted = (value: unknown) => (typeof value === 'string' ? `'${value}'` : shown(value));

/**
 * What an edit touched, in design terms: "Titular · Source Text" for a layer property, the target
 * as forge-store wrote it for anything else (a font, a slot). `layerLabel` names an unnamed layer
 * by its index.
 */
export function partOf(
  op: Pick<ForgeOp, 'target' | 'layer'>,
  layerLabel: (index: string) => string,
) {
  const at = (op.target ?? '').match(/\/layer:(\d+)(?:\/prop:(.+))?$/);
  if (!at) return op.target ?? '';
  const layer = op.layer ?? layerLabel(at[1] as string);
  return at[2] ? `${layer} · ${at[2]}` : layer;
}

/** One edit as a line: "Titular · Source Text: 'Hola' → 'Hola!'". */
export const changeLine = (op: ForgeOp, layerLabel: (index: string) => string) =>
  `${partOf(op, layerLabel)}: ${quoted(op.before)} → ${quoted(op.after)}`;

/**
 * A refusal from forge-store through the Backend's `/vcs/*` passthrough (`{ error, detail }`), with
 * its status and code kept: the History panel shows the code and offers the way through it.
 */
export class HistoryRefusal extends Error {
  constructor(
    readonly status: number,
    readonly code: string | null,
    message: string,
  ) {
    super(message);
    this.name = 'HistoryRefusal';
  }
}

// The Backend translates a few forge-store codes to its own (versioningForge.ts CODES) and spells
// the rest `template_forge_<code>`; its newer passthrough sends forge-store's code unchanged.
const BACKEND_SPELLINGS: Record<string, string> = {
  template_revision_head_conflict: 'REF_CONFLICT',
  template_merge_preview_stale: 'MERGE_PREVIEW_STALE',
  template_merge_conflicts_unresolved: 'MERGE_UNRESOLVED',
  template_protected_ref: 'PROTECTED_REF',
  template_forbidden: 'FORBIDDEN',
};
/** forge-store's name for a refusal code in any of the spellings the client may receive. */
export const forgeCode = (code: string | null): string | null =>
  !code
    ? null
    : (BACKEND_SPELLINGS[code] ??
      (code.startsWith('template_forge_')
        ? code.slice('template_forge_'.length).toUpperCase()
        : code));

// A guard is a rule that holds until someone with the say changes it; a conflict is the template
// moving under the client, which a refresh (and another try) gets through.
const GUARDS = new Set([
  'PROTECTED_REF',
  'TRACKING_REF',
  'APPROVAL_REQUIRED',
  'FORBIDDEN',
  'RELEASE_REQUIRED',
]);
const CONFLICTS = new Set([
  'REF_CONFLICT',
  'REF_MOVED',
  'MERGE_PREVIEW_STALE',
  'MERGE_UNRESOLVED',
  'MERGE_CONFLICTS',
  'NOT_FAST_FORWARD',
  'PROPOSAL_MOVED',
]);

export type Refusal = {
  /** The code as the answer spelled it, shown to the user. */
  code: string | null;
  /** forge-store's spelling, which the way through is chosen by. */
  forge: string | null;
  message: string;
  kind: 'guard' | 'conflict' | 'other';
};

/** Any History failure as a refusal to show: its code, the forge's message, and its kind. */
export function refusalOf(error: unknown): Refusal {
  const code = error instanceof HistoryRefusal ? error.code : null;
  const forge = forgeCode(code);
  const message = error instanceof Error ? error.message : String(error);
  const kind =
    forge && GUARDS.has(forge) ? 'guard' : forge && CONFLICTS.has(forge) ? 'conflict' : 'other';
  return { code, forge, message, kind };
}

/**
 * forge-store's history API for a template (Backend `/api/ai-studio/templates/:assetId/vcs/*`):
 * the graph, compare, proposals, merges and a fork's upstream. A refusal throws `HistoryRefusal`.
 */
export async function forgeHistory<T>(
  { brandId, assetId }: HistoryScope,
  method: 'GET' | 'POST' | 'PUT',
  action: string,
  payload: Record<string, unknown> = {},
): Promise<T> {
  const { data } = await createSupabaseBrowserClient().auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('A signed-in session is required');
  const path = `/api/ai-studio/templates/${encodeURIComponent(assetId)}/vcs/${action}`;
  const headers = { Authorization: `Bearer ${token}` };
  const response =
    method === 'GET'
      ? await fetch(
          getApiUrl(
            `${path}?${new URLSearchParams({ brandId, ...(payload as Record<string, string>) })}`,
          ),
          { headers },
        )
      : await fetch(getApiUrl(path), {
          method,
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({ brandId, ...payload }),
        });
  const answer = (await response.json().catch(() => ({}))) as {
    data?: T;
    error?: string;
    detail?: string;
  };
  if (!response.ok) {
    const code = typeof answer.error === 'string' ? answer.error : null;
    throw new HistoryRefusal(
      response.status,
      code,
      answer.detail ?? code ?? `Template history failed (${response.status})`,
    );
  }
  return (answer.data ?? answer) as T;
}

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
    forgeHistory<{ versions: ForgeGraphVersion[] }>({ brandId, assetId }, 'GET', 'graph', {
      limit: '200',
    }),
  staleTime: FORGE_STALE_MS.active,
  retry: (failures: number, error: Error) =>
    failures < 1 &&
    !SETTLED_NO.has((error instanceof HistoryRefusal && error.code) || error.message),
});

/** The template's History query keys, and a refresh that refetches all of them after a write. */
export function useHistoryKeys({ brandId, assetId }: HistoryScope) {
  const queryClient = useQueryClient();
  const key = (action: string, ...rest: string[]) =>
    forgeQueryKeys.forgeHistory(brandId, assetId, action, ...rest);
  const refresh = () =>
    queryClient.invalidateQueries({
      queryKey: forgeQueryKeys.forgeHistory(brandId, assetId, '').slice(0, 4),
    });
  return { key, refresh };
}
