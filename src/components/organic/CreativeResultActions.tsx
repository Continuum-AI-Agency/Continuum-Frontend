'use client';

import type { CreativeProposal } from '@continuum/contracts';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { canvasStage, resultMediaRefs, stepFailure } from './proposals/proposalModel';

export function CreativeResultActions({
  proposal,
  busy,
  onFocus,
  onPrepare,
}: {
  proposal: CreativeProposal;
  busy: boolean;
  onFocus: (ref: string, review?: boolean) => void;
  onPrepare: (text: string) => void;
}) {
  const t = useTranslations('organic');
  const stage = canvasStage(proposal);
  const failure = stepFailure(proposal);
  if (
    proposal.status === 'rejected' ||
    proposal.status === 'applying' ||
    proposal.status === 'proposed'
  )
    return null;
  if (!failure && stage !== 'done' && stage !== 'saved') return null;
  const { input } = proposal;
  const media = resultMediaRefs(proposal);
  const ref = media.at(-1) ?? input.edits?.at(-1)?.ref ?? input.nodes.at(-1)?.ref;
  if (!ref || !Object.hasOwn(proposal.refToId, ref)) return null;
  const unplanned = proposal.status === 'running' && !input.placements.length;
  // Campaign ads never go to the Planner: Live adds them to the campaign.
  const forPlanner = unplanned && !input.campaign;
  const canBranch =
    !failure && (unplanned || proposal.status === 'placed' || proposal.status === 'delivered');
  const options = { title: input.title, ref };
  return (
    <div className="flex max-w-full flex-wrap gap-1.5 [&_button]:h-auto [&_button]:max-w-full [&_button]:whitespace-normal [&_button]:py-1.5">
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={busy}
        onClick={() => onFocus(ref)}
      >
        {t('resultOpenCanvas')}
      </Button>
      {canBranch && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={() => onPrepare(t('resultVariationsBrief', options))}
        >
          {t('resultVariations')}
        </Button>
      )}
      {forPlanner && media.length > 0 && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={() => onFocus(ref, true)}
        >
          {t('resultSelectPlanner')}
        </Button>
      )}
      {failure?.retrySafe &&
        failure.kind !== 'placement_partial' &&
        failure.kind !== 'campaign_not_filed' && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={() =>
            onPrepare(
              failure.kind === 'run_interrupted'
                ? t('resultRetryRunBrief', options)
                : t('resultRetryCheckBrief', options),
            )
          }
        >
          {t('resultReviewRetry')}
        </Button>
      )}
    </div>
  );
}
