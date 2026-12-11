'use client';

// Family "inbox" (L20): a fork's parent has a newer version; take it (pull), decline this one, or
// stop being asked (pin). A refused take says why and offers the way past it (fork.tsx).
import { useMutation } from '@tanstack/react-query';
import { useTranslations as useUiTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { writeForgeHistory } from '@/lib/library/templateSources';
import { PullOutcome, usePull, useUpstream } from './fork';
import { type HistoryScope, useHistoryKeys } from './shared';

/** The banner a fork shows while its parent's newest version is neither taken nor declined. */
export function UpstreamInbox({ brandId, assetId, ready }: HistoryScope & { ready: boolean }) {
  const translateUi = useUiTranslations('forge');
  const scope = { brandId, assetId };
  const { refresh } = useHistoryKeys(scope);
  // Only a fork has an upstream; the forge answers NOT_A_FORK otherwise, which hides the banner.
  const upstream = useUpstream(scope, ready);
  const puller = usePull(scope);
  const answer = useMutation({
    mutationFn: (body: { decline: string | null } | { policy: 'pinned' }) =>
      writeForgeHistory(brandId, assetId, 'PUT', 'upstream', body),
    onSettled: refresh,
  });
  if (upstream.data?.state !== 'available') return null;
  const busy = puller.pull.isPending || answer.isPending;
  return (
    <div role="status" className="flex flex-col gap-2 rounded-md border p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex-1">{translateUi('the_template_you_forked_from_has_a_4aea593f')}</span>
        <Button size="sm" onClick={() => puller.pull.mutate({ mode: 'ff-only' })} disabled={busy}>
          {translateUi('take_the_update_aeb54cb1')}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => answer.mutate({ decline: upstream.data?.latest ?? null })}
          disabled={busy}
        >
          {translateUi('not_now_a0e63d7c')}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => answer.mutate({ policy: 'pinned' })}
          disabled={busy}
        >
          {translateUi('don_t_ask_again_1a6eb57d')}
        </Button>
      </div>
      <PullOutcome
        scope={scope}
        puller={puller}
        others={[
          {
            error: answer.error,
            reset: answer.reset,
            retry: () => answer.variables && answer.mutate(answer.variables),
          },
        ]}
      />
    </div>
  );
}
