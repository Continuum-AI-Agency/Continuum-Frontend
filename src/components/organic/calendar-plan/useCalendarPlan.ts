'use client';
import type { BulkContentPlan, CalendarPlanProposeRequest } from '@continuum/contracts';
import { useTranslations } from 'next-intl';
import { useCallback } from 'react';
import { useCreativeWorkspace } from '../CreativeWorkspaceContext';
import { handOffCreativeBrief } from '../hooks/useAiStudioHandoff';

export type CalendarPlanState =
  | { phase: 'idle' }
  | { phase: 'proposing' }
  | { phase: 'proposed'; plan: BulkContentPlan }
  | { phase: 'approved'; plan: BulkContentPlan; runId: string };

export function useCalendarPlan() {
  const workspace = useCreativeWorkspace();
  const t = useTranslations('organic');
  return useCallback(
    ({ placements }: CalendarPlanProposeRequest) => {
      const slots = placements.map(
        ({ scheduledAt, platform, accountId, format, trendId, objective, guidancePrompt }) =>
          [scheduledAt, platform, accountId, format, trendId, objective, guidancePrompt]
            .filter(Boolean)
            .join(' · '),
      );
      handOffCreativeBrief(
        [t('creativeHandoff.briefIntro', { count: slots.length }), ...slots].join('\n'),
        workspace,
        (href) => window.location.assign(href),
      );
    },
    [workspace, t],
  );
}
