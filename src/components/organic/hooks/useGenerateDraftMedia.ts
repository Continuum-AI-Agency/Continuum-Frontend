'use client';

import { useTranslations } from 'next-intl';
import * as React from 'react';
import { useToast } from '@/components/ui/ToastProvider';
import { openClientRenderInbox } from '@/lib/client-render/ClientRenderProvider';
export type StitchPlannerDraftTarget = {
  feId: string;
  backendDraftId: string;
  durationSec: number;
};

export type UseGenerateDraftMediaResult = {
  /** Opens the shared render inbox where this prepared reel can be claimed. */
  stitchDraftReel: (brandId: string, draft: StitchPlannerDraftTarget) => Promise<void>;
  stitchingDraftIds: ReadonlySet<string>;
};

export function useGenerateDraftMedia(): UseGenerateDraftMediaResult {
  const uiText = useTranslations('organic');
  const { show } = useToast();
  const stitchingDraftIds = React.useMemo<ReadonlySet<string>>(() => new Set(), []);

  const stitchDraftReel = React.useCallback(
    async (brandId: string, target: StitchPlannerDraftTarget) => {
      if (!brandId || !target.backendDraftId) return;
      openClientRenderInbox();
      show({
        title: uiText('reel_ready_to_render_f66a974'),
        description: uiText('claim_it_from_the_shared_render_queue_to_use__c397223'),
        variant: 'success',
      });
    },
    [show, uiText],
  );

  return { stitchDraftReel, stitchingDraftIds };
}
