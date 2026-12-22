'use client';
import {
  type BulkContentPlan,
  type CalendarPlanProposeRequest,
  PUBLISH_PLATFORM_LABELS,
  type PublishPlatform,
} from '@continuum/contracts';
import { useLocale, useTranslations } from 'next-intl';
import { useCallback } from 'react';
import { formatPlanInstant } from '@/lib/organic/planSlots';
import { useCreativeWorkspace } from '../CreativeWorkspaceContext';
import { handOffCreativeBrief } from '../hooks/useAiStudioHandoff';

export type CalendarPlanState =
  | { phase: 'idle' }
  | { phase: 'proposing' }
  | { phase: 'proposed'; plan: BulkContentPlan }
  | { phase: 'approved'; plan: BulkContentPlan; runId: string };

export type PlanBriefContext = {
  intro: string;
  /** "Week of 22 – 28 Dec, times in Bogotá (GMT-5)" in the UI language. */
  weekLine: string;
  locale: string;
  timeZone: string;
  /** Account id → "@handle". The brief names accounts the way the person sees them. */
  accountLabels: Readonly<Record<string, string>>;
};

/**
 * The chat brief for a confirmed plan: one line per slot with its local date and time in the
 * brand's zone, the platform and the account by name. No ids and no UTC instants, so the
 * person reads exactly what they chose and can edit it before the agent proposes.
 */
export function composePlanBrief(
  { placements }: CalendarPlanProposeRequest,
  context: PlanBriefContext,
): string {
  const lines = placements.map(({ scheduledAt, platform, accountId, format }) =>
    [
      formatPlanInstant(scheduledAt, context.locale, context.timeZone),
      [
        PUBLISH_PLATFORM_LABELS[platform as PublishPlatform] ?? platform,
        accountId ? context.accountLabels[accountId] : null,
      ]
        .filter(Boolean)
        .join(' '),
      format,
    ]
      .filter(Boolean)
      .join(' · '),
  );
  return [context.intro, context.weekLine, ...lines].join('\n');
}

export function useCalendarPlan() {
  const workspace = useCreativeWorkspace();
  const t = useTranslations('organic');
  const locale = useLocale();
  return useCallback(
    (request: CalendarPlanProposeRequest, context: Omit<PlanBriefContext, 'intro' | 'locale'>) => {
      handOffCreativeBrief(
        composePlanBrief(request, {
          ...context,
          locale,
          intro: t('creativeHandoff.briefIntro', { count: request.placements.length }),
        }),
        workspace,
        (href) => window.location.assign(href),
      );
    },
    [workspace, t, locale],
  );
}
