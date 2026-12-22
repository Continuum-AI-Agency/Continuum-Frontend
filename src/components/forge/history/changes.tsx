'use client';

// The changes a compare, merge preview or merge carries, named as a designer reads them: the comp,
// the layer and the property, then the value before and after.
import { useQuery } from '@tanstack/react-query';
import { readForgeHistory } from '@/lib/library/templateSources';
import { FORGE_STALE_MS } from '../queryKeys';
import {
  type ForgeChange,
  type ForgeGraphVersion,
  type ForgeOp,
  type HistoryScope,
  shown,
  useHistoryKeys,
} from './shared';
import type { VisualDiff } from './visual';

type FilePath = { path?: string };
/** forge-store's compare of two versions (`GET …/diff`), with its visual part. */
export type ForgeDiff = VisualDiff & {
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
        preview: 'inline',
      }),
    enabled: Boolean(from && to),
    staleTime: Number.POSITIVE_INFINITY,
  });
}

/** A diff's changes, from `changes[]` or, in older answers, its semantic or raw ops. */
export const diffChanges = (diff: ForgeDiff | undefined) =>
  changesOf({ changes: diff?.changes, ops: diff?.semantic?.ops ?? diff?.ops });

const FROM_A = 1;
const FROM_B = 2;
const BOTH = FROM_A | FROM_B;
const PAST_A_BASE = 4;

/**
 * Where two heads last met, from the graph already read: the version both reach that no other
 * version both reach descends from. A version is newer than its parents and ids sort by time, so the
 * walk goes newest first and stops once every version left is below a meeting point (git's
 * paint-down). `undefined` when the graph cannot tell: a head or a needed parent is past its window,
 * the histories never meet in it, or two meeting points tie. The merge base read then answers.
 */
export function mergeBaseIn(
  versions: ForgeGraphVersion[],
  a: string | null,
  b: string | null,
): string | undefined {
  const byId = new Map(versions.map((v) => [v.id, v]));
  if (!a || !b || !byId.has(a) || !byId.has(b)) return undefined;
  const marks = new Map<string, number>();
  const waiting = new Set<string>();
  const mark = (id: string, add: number) => {
    const had = marks.get(id) ?? 0;
    if ((had | add) === had) return;
    marks.set(id, had | add);
    waiting.add(id);
  };
  mark(a, FROM_A);
  mark(b, FROM_B);
  const bases: string[] = [];
  while ([...waiting].some((id) => !((marks.get(id) as number) & PAST_A_BASE))) {
    const id = [...waiting].reduce((newest, next) => (next > newest ? next : newest));
    waiting.delete(id);
    let flags = marks.get(id) as number;
    if ((flags & BOTH) === BOTH && !(flags & PAST_A_BASE)) {
      bases.push(id);
      flags |= PAST_A_BASE;
    }
    const version = byId.get(id) as ForgeGraphVersion;
    for (const parent of [version.parent, version.merge]) {
      if (!parent) continue;
      if (!byId.has(parent)) {
        if (!(flags & PAST_A_BASE)) return undefined;
        continue;
      }
      mark(parent, flags);
    }
  }
  return bases.length === 1 ? bases[0] : undefined;
}

/** A ref by its name (as forge-store's merge base takes it) and the version it points at. */
export type RefHead = { ref: string; head: string | null };

/**
 * Where two refs last met: from the graph when it can tell (mergeBaseIn), else forge-store's merge
 * base, read only then.
 */
export function useMergeBase(
  scope: HistoryScope,
  versions: ForgeGraphVersion[],
  a: RefHead,
  b: RefHead,
  enabled = true,
) {
  const { key } = useHistoryKeys(scope);
  const local = enabled ? mergeBaseIn(versions, a.head, b.head) : undefined;
  const read = useQuery({
    queryKey: key('merge-base', a.ref, b.ref),
    queryFn: () =>
      readForgeHistory<{ base: string | null }>(scope.brandId, scope.assetId, 'merge-base', {
        a: a.ref,
        b: b.ref,
      }),
    enabled: enabled && local === undefined,
    staleTime: FORGE_STALE_MS.active,
  });
  return local ?? read.data?.base ?? null;
}

const PUBLISHED = 'published';
export const publishedHeadOf = (versions: ForgeGraphVersion[]) =>
  versions.find((v) => v.refs.includes(PUBLISHED))?.id ?? null;

/**
 * What a branch would bring into published: the diff from where the two last met (the merge base)
 * to the branch's head. Empty while a read is on its way.
 */
export function useBranchChanges(
  scope: HistoryScope,
  versions: ForgeGraphVersion[],
  branchRef: string,
  head: string,
) {
  const base = useMergeBase(
    scope,
    versions,
    { ref: PUBLISHED, head: publishedHeadOf(versions) },
    { ref: branchRef, head },
  );
  return diffChanges(useForgeDiff(scope, base, head).data);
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
    const comp = change.paths?.length ? change.paths.join(' · ') : (change.comp ?? '');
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
