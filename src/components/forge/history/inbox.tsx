'use client';

// Family "inbox" (L20): a fork's parent has a newer version; take it (pull) or decline it.
import { useMutation, useQuery } from '@tanstack/react-query';
import { useTranslations as useUiTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { FORGE_STALE_MS } from '../queryKeys';
import { RefusalNotice, type WayThrough } from './merge-revert';
import { forgeHistory, type HistoryScope, type Refusal, useHistoryKeys } from './shared';

type ForgeUpstream = {
  state: 'current' | 'available' | 'declined' | 'pinned';
  latest: string | null;
};
type PullMode = 'ff-only' | 'merge';

/** The banner a fork shows while its parent's newest version is neither taken nor declined. */
export function UpstreamInbox({ brandId, assetId, ready }: HistoryScope & { ready: boolean }) {
  const translateUi = useUiTranslations('forge');
  const scope = { brandId, assetId };
  const { key, refresh } = useHistoryKeys(scope);
  // Only a fork has an upstream; the forge answers NOT_A_FORK otherwise, which hides the banner.
  const upstream = useQuery({
    queryKey: key('upstream'),
    queryFn: () => forgeHistory<ForgeUpstream>(scope, 'GET', 'upstream'),
    staleTime: FORGE_STALE_MS.active,
    enabled: ready,
    retry: false,
  });
  const take = useMutation({
    mutationFn: (mode: PullMode) =>
      forgeHistory(scope, 'POST', 'pull', mode === 'ff-only' ? {} : { mode }),
    onSettled: refresh,
  });
  const decline = useMutation({
    mutationFn: () =>
      forgeHistory(scope, 'PUT', 'upstream', { decline: upstream.data?.latest ?? null }),
    onSettled: refresh,
  });
  // A protected `published` moves only by an approved proposal, so the update goes in as one.
  const propose = useMutation({
    mutationFn: () =>
      forgeHistory(scope, 'POST', 'proposals', {
        title: translateUi('take_the_update_from_the_template_t_6f0b48fd'),
        from: 'upstream.published',
        into: 'published',
      }),
    onSuccess: () => take.reset(),
    onSettled: refresh,
  });
  const refused = [take, decline, propose].find((m) => m.isError);
  const clear = () => {
    for (const m of [take, decline, propose]) m.reset();
    refresh();
  };
  const ways = (refusal: Refusal): WayThrough[] =>
    refused !== take
      ? []
      : refusal.forge === 'NOT_FAST_FORWARD'
        ? [{ label: translateUi('take_it_with_a_merge_78379fb9'), run: () => take.mutate('merge') }]
        : refusal.forge === 'PROTECTED_REF' || refusal.forge === 'TRACKING_REF'
          ? [{ label: translateUi('propose_it_instead_5d7160b8'), run: () => propose.mutate() }]
          : [];
  const busy = take.isPending || decline.isPending || propose.isPending;
  if (upstream.data?.state !== 'available') return null;
  return (
    <div role="status" className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
      <span className="flex-1">{translateUi('the_template_you_forked_from_has_a_4aea593f')}</span>
      <Button size="sm" onClick={() => take.mutate('ff-only')} disabled={busy}>
        {translateUi('take_the_update_aeb54cb1')}
      </Button>
      <Button size="sm" variant="ghost" onClick={() => decline.mutate()} disabled={busy}>
        {translateUi('not_now_a0e63d7c')}
      </Button>
      {refused ? <RefusalNotice error={refused.error} onRefresh={clear} ways={ways} /> : null}
    </div>
  );
}
