'use client';

// The changes a compare, merge preview or merge carries, named as a designer reads them: the comp,
// the layer and the property, then the value before and after.
import { useQuery } from '@tanstack/react-query';
import { readForgeHistory } from '@/lib/library/templateSources';
import { FORGE_STALE_MS } from '../queryKeys';
import { type ForgeChange, type ForgeOp, type HistoryScope, shown, useHistoryKeys } from './shared';

type FilePath = { path?: string };
/** forge-store's compare of two versions (`GET …/diff`). */
export type ForgeDiff = {
  // forge-store lists files by kind of change; older answers sent one flat list.
  files:
    | FilePath[]
    | { added?: FilePath[]; removed?: FilePath[]; changed?: FilePath[]; renamed?: FilePath[] }
    | null;
  changes?: ForgeChange[] | null;
  ops?: ForgeOp[];
  semantic?: { ops?: ForgeOp[] } | null;
};

export const filePaths = (files: ForgeDiff['files'] | undefined) =>
  (Array.isArray(files)
    ? files
    : [
        ...(files?.added ?? []),
        ...(files?.removed ?? []),
        ...(files?.changed ?? []),
        ...(files?.renamed ?? []),
      ]
  ).flatMap((f) => (f.path ? [f.path] : []));

/** The compare of two versions. A pair never changes its answer, so it is read once. */
export function useForgeDiff(scope: HistoryScope, from: string | null, to: string | null) {
  const { key } = useHistoryKeys(scope);
  return useQuery({
    queryKey: key('diff', from ?? '', to ?? ''),
    queryFn: () =>
      readForgeHistory<ForgeDiff>(scope.brandId, scope.assetId, 'diff', {
        from: from ?? '',
        to: to ?? '',
      }),
    enabled: Boolean(from && to),
    staleTime: Number.POSITIVE_INFINITY,
  });
}

/** A diff's changes, from `changes[]` or, in older answers, its semantic or raw ops. */
export const diffChanges = (diff: ForgeDiff | undefined) =>
  changesOf({ changes: diff?.changes, ops: diff?.semantic?.ops ?? diff?.ops });

/**
 * What a branch would bring into published: the diff from where the two last met (forge-store's
 * merge base) to the branch's head. Empty while either read is on its way.
 */
export function useBranchChanges(scope: HistoryScope, branchRef: string, head: string) {
  const { key } = useHistoryKeys(scope);
  const base = useQuery({
    queryKey: key('merge-base', 'published', branchRef),
    queryFn: () =>
      readForgeHistory<{ base: string | null }>(scope.brandId, scope.assetId, 'merge-base', {
        a: 'published',
        b: branchRef,
      }),
    staleTime: FORGE_STALE_MS.active,
  });
  return diffChanges(useForgeDiff(scope, base.data?.base ?? null, head).data);
}

/** A part's address: forge-store's target, else the names it is shown by. */
const partOf = (change: ForgeChange) =>
  change.target ?? [change.comp, change.layer, change.property].join('/');

/**
 * What a diff or preview changed, one entry per part: its `changes[]` when it has them, else the ops
 * that name a target (older answers). A part changed more than once reads first before → last after,
 * and a part put back as it was is dropped, so a compare shows the net change between its two ends.
 */
export function changesOf(
  answer: { changes?: ForgeChange[] | null; ops?: ForgeOp[] | null } | null | undefined,
): ForgeChange[] {
  const raw = answer?.changes?.length
    ? answer.changes
    : (answer?.ops ?? []).filter((op) => typeof op.target === 'string');
  const byPart = new Map<string, ForgeChange>();
  for (const change of raw) {
    const part = partOf(change);
    const earlier = byPart.get(part);
    byPart.set(part, earlier ? { ...change, before: earlier.before } : change);
  }
  return [...byPart.values()].filter((c) => shown(c.before) !== shown(c.after));
}

/** A part by layer and property when the answer names them, else by its target. */
export function PartName({ part }: { part: ForgeChange }) {
  return part.layer ? (
    <span>
      <span className="font-medium">{part.layer}</span> ›{' '}
      <span className="text-muted-foreground">{part.property ?? part.target}</span>
    </span>
  ) : (
    <code>{part.target ?? part.op}</code>
  );
}

/** The changes grouped by comp, each as layer › property: before → after. */
export function ChangeList({ changes }: { changes: ForgeChange[] }) {
  const byComp = new Map<string, ForgeChange[]>();
  for (const change of changes) {
    const comp = change.comp ?? '';
    byComp.set(comp, [...(byComp.get(comp) ?? []), change]);
  }
  if (!changes.length) return null;
  return (
    <ul className="flex flex-col gap-1 text-xs">
      {[...byComp].map(([comp, parts]) => (
        <li key={comp} className="flex flex-col gap-0.5">
          {comp ? <span className="text-muted-foreground">{comp}</span> : null}
          <ul className={comp ? 'flex flex-col gap-0.5 pl-3' : 'flex flex-col gap-0.5'}>
            {parts.map((change) => (
              <li key={partOf(change)} className="whitespace-pre-line">
                <PartName part={change} />: {shown(change.before)} → {shown(change.after)}
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}
