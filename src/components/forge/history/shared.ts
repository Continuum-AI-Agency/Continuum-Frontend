import { useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useRef } from 'react';
import { readForgeHistory } from '@/lib/library/templateSources';
import { FORGE_STALE_MS, forgeQueryKeys } from '../queryKeys';

export type HistoryAccess = 'owner' | 'admin' | 'editor' | 'commenter' | 'viewer';
/** What the Backend says this person may do; it decides every write itself, so this only hides controls. */
export const HistoryAccessContext = createContext<HistoryAccess>('owner');

export function useHistoryAccess() {
  const access = useContext(HistoryAccessContext);
  const canRelease = access === 'owner' || access === 'admin';
  const canEdit = canRelease || access === 'editor';
  return { access, canRelease, canEdit, canComment: canEdit || access === 'commenter' };
}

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
  paths?: string[];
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
    readForgeHistory<{ versions: ForgeGraphVersion[]; access?: HistoryAccess }>(
      brandId,
      assetId,
      'graph',
      {
        limit: '200',
      },
    ),
  staleTime: FORGE_STALE_MS.active,
  retry: (failures: number, error: Error) => failures < 1 && !SETTLED_NO.has(error.message),
});

// Reads keyed by two version ids: a version never changes, so neither does their compare.
const SETTLED_PAIRS = new Set(['diff', 'part-names']);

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

/** A refusal's code: the error's `code` when the client kept it, else a message that is one. */
export const refusalCode = (error: Error) =>
  (error as Error & { code?: string | null }).code ??
  (/^[A-Za-z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)+$/.test(error.message) ? error.message : null);

/**
 * A row's control named by its own label and then the row's (`nameIds`): "Archive climb-draft", so
 * every Archive in a list is one control a screen reader or a role query can tell apart, and the
 * visible label still starts its name.
 */
export const rowControl = (id: string, ...nameIds: string[]) => ({
  id,
  'aria-labelledby': [id, ...nameIds].join(' '),
});

/**
 * A person's outstanding request for an answer: the element that had focus when they asked, or
 * undefined once it is answered (or nobody asked). `ask` arms it from the control's handler.
 */
export type FocusRequest = { current: Element | null | undefined };
export const useFocusRequest = (): FocusRequest => useRef<Element | null | undefined>(undefined);
export const ask = (request: FocusRequest) => {
  request.current = document.activeElement;
};

/** The ring a focused answer or refusal shows (it takes focus by script, so it has no outline). */
export const FOCUS_RING = 'rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring';

/**
 * Moves focus to the returned element when `settled` becomes a new truthy value (an operation's
 * answer or refusal), so a keyboard or screen-reader user lands on what they came to instead of on a
 * control that is gone. With a `request`, only to answer it: once, and only while focus is still on
 * the control that asked (or was dropped with it), so a background read, a poll or an answer that
 * comes after the person moved on moves nothing. `null`: never. Omitted: every new value, for a
 * refused write, which always answers the press that sent it. The element takes `tabIndex={-1}`
 * and FOCUS_RING.
 */
export function useFocusOn<T extends HTMLElement>(settled: unknown, request?: FocusRequest | null) {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (!settled || request === null) return;
    if (request) {
      const asker = request.current;
      if (asker === undefined) return;
      request.current = undefined;
      const now = document.activeElement;
      // Body or nothing: only because the asking control was removed, not because the person clicked away.
      if (
        now !== asker &&
        !(asker && !asker.isConnected && (now === document.body || now === null))
      )
        return;
    }
    ref.current?.focus();
  }, [settled, request]);
  return ref;
}
