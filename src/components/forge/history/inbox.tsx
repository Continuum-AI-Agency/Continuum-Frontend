'use client';

// Family "inbox" (L20): a fork's parent has a newer version; take it (pull) or decline it.
import { useMutation, useQuery } from '@tanstack/react-query';
import { useTranslations as useUiTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { readForgeHistory, writeForgeHistory } from '@/lib/library/templateSources';
import { FORGE_STALE_MS } from '../queryKeys';
import { type HistoryScope, useHistoryKeys } from './shared';

type ForgeUpstream = {
  state: 'current' | 'available' | 'declined' | 'pinned';
  latest: string | null;
};

/** The banner a fork shows while its parent's newest version is neither taken nor declined. */
export function UpstreamInbox({ brandId, assetId, ready }: HistoryScope & { ready: boolean }) {
  const translateUi = useUiTranslations('forge');
  const { key, refresh } = useHistoryKeys({ brandId, assetId });
  // Only a fork has an upstream; the forge answers NOT_A_FORK otherwise, which hides the banner.
  const upstream = useQuery({
    queryKey: key('upstream'),
    queryFn: () => readForgeHistory<ForgeUpstream>(brandId, assetId, 'upstream'),
    staleTime: FORGE_STALE_MS.active,
    enabled: ready,
    retry: false,
  });
  const take = useMutation({
    mutationFn: () => writeForgeHistory(brandId, assetId, 'POST', 'pull', {}),
    onSettled: refresh,
  });
  const decline = useMutation({
    mutationFn: () =>
      writeForgeHistory(brandId, assetId, 'PUT', 'upstream', {
        decline: upstream.data?.latest ?? null,
      }),
    onSettled: refresh,
  });
  if (upstream.data?.state !== 'available') return null;
  return (
    <div role="status" className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
      <span className="flex-1">{translateUi('the_template_you_forked_from_has_a_4aea593f')}</span>
      <Button size="sm" onClick={() => take.mutate()} disabled={take.isPending}>
        {translateUi('take_the_update_aeb54cb1')}
      </Button>
      <Button
        size="sm"
        variant="ghost"
        onClick={() => decline.mutate()}
        disabled={decline.isPending}
      >
        {translateUi('not_now_a0e63d7c')}
      </Button>
    </div>
  );
}
