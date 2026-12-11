'use client';

// Family "proposals" (L21): open proposals, each merged through a preview (and the conflict
// picker when both sides changed a part), then named by what the merge changed or why it was refused.
import { useMutation, useQuery } from '@tanstack/react-query';
import { useTranslations as useUiTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { readForgeHistory, writeForgeHistory } from '@/lib/library/templateSources';
import { FORGE_STALE_MS } from '../queryKeys';
import { useForgeBranches } from './branches';
import { ChangeList, changesOf, useBranchChanges } from './changes';
import { ConflictPicker, MergeRefusal, valueOf } from './merge-revert';
import {
  type ForgeChange,
  type ForgeConflict,
  type ForgeOp,
  type ForgeProposal,
  type ForgeResolution,
  type HistoryScope,
  useHistoryKeys,
} from './shared';

type PendingMerge = { proposal: ForgeProposal; previewToken: string; conflicts: ForgeConflict[] };
type MergePreview = {
  previewToken: string;
  conflicts: ForgeConflict[];
  changes?: ForgeChange[] | null;
  ops?: ForgeOp[];
};
/** The merge last asked for: its proposal and what its preview said it would change. */
type MergeAttempt = { proposal: ForgeProposal; changes: ForgeChange[] };

/** A branch with no open proposal, and what it would bring into published; nothing when it brings none. */
function Unproposed({
  scope,
  name,
  head,
  branchRef,
}: {
  scope: HistoryScope;
  name: string;
  head: string;
  branchRef: string;
}) {
  const changes = useBranchChanges(scope, branchRef, head);
  return changes.length ? (
    <li className="flex flex-col gap-1 px-3 py-2 text-sm">
      <span>{name}</span>
      <ChangeList changes={changes} />
    </li>
  ) : null;
}

export function ProposalList({ brandId, assetId, ready }: HistoryScope & { ready: boolean }) {
  const translateUi = useUiTranslations('forge');
  const { key, refresh } = useHistoryKeys({ brandId, assetId });
  const proposals = useQuery({
    queryKey: key('proposals'),
    queryFn: () =>
      readForgeHistory<{ proposals: ForgeProposal[] }>(brandId, assetId, 'proposals', {
        state: 'open',
      }),
    staleTime: FORGE_STALE_MS.active,
    enabled: ready,
  });
  // A conflicting proposal waits here, with its preview, until each part has a side.
  // Branches someone could still propose: live, with a head, and not already the source of one.
  const branches = useForgeBranches({ brandId, assetId }, ready);
  const proposed = new Set(
    (proposals.data?.proposals ?? []).map((p) => (typeof p.from === 'string' ? p.from : null)),
  );
  const unproposed = (branches.data?.branches ?? []).filter(
    (row) => !row.branch.archivedAt && row.draft && !proposed.has(`draft.${row.branch.id}`),
  );
  const [pending, setPending] = useState<PendingMerge | null>(null);
  const [attempt, setAttempt] = useState<MergeAttempt | null>(null);
  const merge = useMutation({
    mutationFn: async ({
      p,
      resolutions,
    }: {
      p: ForgeProposal;
      resolutions?: ForgeResolution[];
    }) => {
      if (resolutions && pending) {
        // A part merged with the proposal's side changes from the current value to the proposal's.
        const resolved = pending.conflicts.flatMap((c) =>
          resolutions.some((r) => r.target === c.target && r.choice === 'theirs')
            ? [{ ...c, before: valueOf(c, 'ours'), after: valueOf(c, 'theirs') }]
            : [],
        );
        setAttempt((now) => now && { ...now, changes: [...now.changes, ...resolved] });
        return writeForgeHistory(brandId, assetId, 'POST', `proposals/${p.id}/merge`, {
          previewToken: pending.previewToken,
          resolutions,
        });
      }
      const from = typeof p.from === 'string' ? p.from : p.from.ref;
      setAttempt({ proposal: p, changes: [] });
      const preview = await writeForgeHistory<MergePreview>(
        brandId,
        assetId,
        'POST',
        'merges/preview',
        { into: p.into, from },
      );
      setAttempt({ proposal: p, changes: changesOf(preview) });
      if (preview.conflicts.length) {
        setPending({
          proposal: p,
          previewToken: preview.previewToken,
          conflicts: preview.conflicts,
        });
        return null;
      }
      return writeForgeHistory(brandId, assetId, 'POST', `proposals/${p.id}/merge`, {
        previewToken: preview.previewToken,
      });
    },
    onSuccess: (merged) => {
      if (merged) setPending(null);
    },
    onSettled: refresh,
  });

  return (
    <section aria-label={translateUi('proposals_834cfc1e')} className="flex flex-col gap-1">
      <h3 className="font-medium text-sm">{translateUi('proposals_834cfc1e')}</h3>
      {proposals.data?.proposals.length ? (
        <ul className="flex flex-col divide-y rounded-md border">
          {proposals.data.proposals.map((p) => (
            <li key={p.id} className="flex items-center gap-2 px-3 py-2 text-sm">
              <span className="flex-1">{p.title}</span>
              <code className="text-xs">
                {typeof p.from === 'string' ? p.from : p.from.ref} → {p.into}
              </code>
              <Button size="sm" onClick={() => merge.mutate({ p })} disabled={merge.isPending}>
                {translateUi('merge_8851aaa7')}
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground text-sm">{translateUi('no_open_proposals_539a08fd')}</p>
      )}
      {proposals.isSuccess && unproposed.length ? (
        <div className="flex flex-col gap-1">
          <h4 className="text-muted-foreground text-xs">
            {translateUi('not_proposed_yet_309674f8')}
          </h4>
          <ul className="flex flex-col divide-y rounded-md border">
            {unproposed.map((row) => (
              <Unproposed
                key={row.branch.id}
                scope={{ brandId, assetId }}
                name={row.branch.name}
                head={row.draft as string}
                branchRef={`draft.${row.branch.id}`}
              />
            ))}
          </ul>
        </div>
      ) : null}
      {pending ? (
        <ConflictPicker
          conflicts={pending.conflicts}
          busy={merge.isPending}
          onMerge={(resolutions) => merge.mutate({ p: pending.proposal, resolutions })}
          onCancel={() => setPending(null)}
        />
      ) : null}
      {merge.error ? (
        <MergeRefusal
          error={merge.error}
          onRefresh={() => {
            merge.reset();
            refresh();
          }}
          onPreview={() => attempt && merge.mutate({ p: attempt.proposal })}
        />
      ) : null}
      {attempt && (merge.error || (merge.isSuccess && merge.data)) ? (
        <div className="flex flex-col gap-1 text-sm">
          <p>
            {translateUi(
              merge.error ? 'value0_was_not_merged_d442e391' : 'merged_value0_470bd1fe',
              {
                value0: attempt.proposal.title,
              },
            )}
          </p>
          <ChangeList changes={attempt.changes} />
        </div>
      ) : null}
    </section>
  );
}
