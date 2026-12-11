'use client';

// Family "proposals" (L21): open proposals, each merged through a preview (and the conflict
// picker when both sides changed a part).
import { useMutation, useQuery } from '@tanstack/react-query';
import { useTranslations as useUiTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { FORGE_STALE_MS } from '../queryKeys';
import { ConflictPicker, RefusalNotice, type WayThrough } from './merge-revert';
import {
  type ForgeConflict,
  type ForgeProposal,
  type ForgeResolution,
  forgeHistory,
  type HistoryScope,
  type Refusal,
  useHistoryKeys,
} from './shared';

type PendingMerge = { proposal: ForgeProposal; previewToken: string; conflicts: ForgeConflict[] };

/**
 * The ref a proposal merges from, in this template's refs: its own branch, or for a proposal from
 * another template (a fork) the `proposal.<id>` ref forge-store keeps at that template's head.
 */
export const proposalSource = (p: ForgeProposal) =>
  typeof p.from === 'string' ? p.from : `proposal.${p.id}`;

const fromLabel = (p: ForgeProposal) =>
  typeof p.from === 'string' ? p.from : `${p.from.templateId.slice(0, 8)} · ${p.from.ref}`;

export function ProposalList({ brandId, assetId, ready }: HistoryScope & { ready: boolean }) {
  const translateUi = useUiTranslations('forge');
  const scope = { brandId, assetId };
  const { key, refresh } = useHistoryKeys(scope);
  const proposals = useQuery({
    queryKey: key('proposals'),
    queryFn: () =>
      forgeHistory<{ proposals: ForgeProposal[] }>(scope, 'GET', 'proposals', { state: 'open' }),
    staleTime: FORGE_STALE_MS.active,
    enabled: ready,
  });
  // A conflicting proposal waits here, with its preview, until each part has a side.
  const [pending, setPending] = useState<PendingMerge | null>(null);
  const merge = useMutation({
    mutationFn: async ({
      p,
      resolutions,
    }: {
      p: ForgeProposal;
      resolutions?: ForgeResolution[];
    }) => {
      if (resolutions && pending)
        return forgeHistory(scope, 'POST', `proposals/${p.id}/merge`, {
          previewToken: pending.previewToken,
          resolutions,
        });
      const preview = await forgeHistory<{ previewToken: string; conflicts: ForgeConflict[] }>(
        scope,
        'POST',
        'merges/preview',
        { into: p.into, from: proposalSource(p) },
      );
      if (preview.conflicts.length) {
        setPending({
          proposal: p,
          previewToken: preview.previewToken,
          conflicts: preview.conflicts,
        });
        return null;
      }
      return forgeHistory(scope, 'POST', `proposals/${p.id}/merge`, {
        previewToken: preview.previewToken,
      });
    },
    onSuccess: (merged) => {
      if (merged) setPending(null);
    },
    onSettled: refresh,
  });
  // An unapproved proposal into a protected ref waits on a review; the reviewer here can give it.
  const approve = useMutation({
    mutationFn: (p: ForgeProposal) =>
      forgeHistory(scope, 'POST', `proposals/${p.id}/reviews`, { verdict: 'approve' }),
    onSuccess: () => merge.reset(),
    onSettled: refresh,
  });
  const refused = merge.isError ? merge : approve.isError ? approve : null;
  const failed = merge.variables?.p;
  const ways = (refusal: Refusal): WayThrough[] => {
    if (!failed || refused !== merge) return [];
    if (refusal.forge === 'APPROVAL_REQUIRED')
      return [{ label: translateUi('approve_6007acbe'), run: () => approve.mutate(failed) }];
    // A stale preview or a moved head: preview again against what the template holds now.
    if (refusal.kind === 'conflict')
      return [
        {
          label: translateUi('try_again_d8b8392e'),
          run: () => {
            setPending(null);
            merge.mutate({ p: failed });
          },
        },
      ];
    return [];
  };
  const clear = () => {
    merge.reset();
    approve.reset();
    setPending(null);
    refresh();
  };

  return (
    <section aria-label={translateUi('proposals_834cfc1e')} className="flex flex-col gap-1">
      <h3 className="font-medium text-sm">{translateUi('proposals_834cfc1e')}</h3>
      {proposals.data?.proposals.length ? (
        <ul className="flex flex-col divide-y rounded-md border">
          {proposals.data.proposals.map((p) => (
            <li key={p.id} className="flex items-center gap-2 px-3 py-2 text-sm">
              <span className="flex-1">{p.title}</span>
              <code className="text-xs">
                {fromLabel(p)} → {p.into}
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
      {pending ? (
        <ConflictPicker
          conflicts={pending.conflicts}
          busy={merge.isPending}
          onMerge={(resolutions) => merge.mutate({ p: pending.proposal, resolutions })}
          onCancel={() => setPending(null)}
        />
      ) : null}
      {refused ? <RefusalNotice error={refused.error} onRefresh={clear} ways={ways} /> : null}
    </section>
  );
}
