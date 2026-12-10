'use client';

// Family "proposals" (L21): open proposals, each merged through a preview (and the conflict
// picker when both sides changed a part).
import { useMutation, useQuery } from '@tanstack/react-query';
import { useTranslations as useUiTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { readForgeHistory, writeForgeHistory } from '@/lib/library/templateSources';
import { FORGE_STALE_MS } from '../queryKeys';
import { ConflictPicker } from './merge-revert';
import {
  type ForgeConflict,
  type ForgeProposal,
  type ForgeResolution,
  type HistoryScope,
  useHistoryKeys,
} from './shared';

type PendingMerge = { proposal: ForgeProposal; previewToken: string; conflicts: ForgeConflict[] };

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
        return writeForgeHistory(brandId, assetId, 'POST', `proposals/${p.id}/merge`, {
          previewToken: pending.previewToken,
          resolutions,
        });
      const from = typeof p.from === 'string' ? p.from : p.from.ref;
      const preview = await writeForgeHistory<{ previewToken: string; conflicts: ForgeConflict[] }>(
        brandId,
        assetId,
        'POST',
        'merges/preview',
        { into: p.into, from },
      );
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
      {pending ? (
        <ConflictPicker
          conflicts={pending.conflicts}
          busy={merge.isPending}
          onMerge={(resolutions) => merge.mutate({ p: pending.proposal, resolutions })}
          onCancel={() => setPending(null)}
        />
      ) : null}
      {merge.error ? (
        <p role="alert" className="text-destructive text-sm">
          {merge.error.message}
        </p>
      ) : null}
    </section>
  );
}
