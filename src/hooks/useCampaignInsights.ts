'use client';

import { useLocale, useTranslations } from 'next-intl';
import * as React from 'react';
import type { PaidMediaTimeRange } from '@/components/paid-media/dashboard/timeRange';
import { type LoadFailureCause, loadFailureCause } from '@/lib/api/loadFailure';
import { intlNumberLocale } from '@/lib/format/numberLocale';
import type {
  CampaignInsightsResponse,
  ComputedInsight,
} from '@/lib/paid-media/account-insights.types';
import { paidMediaRouteFetch } from '@/lib/paid-media/routeFetch';
import type { BudgetPacingEntry } from '@/lib/schemas/budgetPacing';

type UseCampaignInsightsParams = {
  brandId: string;
  adAccountId: string | null;
  campaignId: string | null;
  campaignName?: string;
  campaignObjective?: string;
  timeRange: PaidMediaTimeRange;
  enabled?: boolean;
};

type UseCampaignInsightsReturn = {
  insights: ComputedInsight[];
  generatedAt: string | null;
  expiresAt: string | null;
  pacing: BudgetPacingEntry | null;
  isLoading: boolean;
  error: string | null;
  refresh: () => void;
};

function buildRequestBody(params: UseCampaignInsightsParams) {
  const range =
    params.timeRange.preset === 'custom'
      ? {
          preset: 'custom' as const,
          since: params.timeRange.since,
          until: params.timeRange.until,
        }
      : { preset: params.timeRange.preset };

  return {
    brandId: params.brandId,
    adAccountId: params.adAccountId,
    campaignId: params.campaignId,
    campaignName: params.campaignName,
    campaignObjective: params.campaignObjective,
    range,
  };
}

type ScaleCopy = ReturnType<typeof useTranslations<'scale'>>;

function money(n: number, uiLocale: string): string {
  return `$${n.toLocaleString(intlNumberLocale(uiLocale), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function deriveBudgetInsights(
  pacing: BudgetPacingEntry,
  uiText: ScaleCopy,
  uiLocale: string,
): ComputedInsight[] {
  const insights: ComputedInsight[] = [];
  const pct = pacing.pacePct.toFixed(0);
  const budget = pacing.budgetType === 'daily' ? 'daily' : 'lifetime';
  const remaining = money(pacing.budgetRemaining, uiLocale);

  if (pacing.paceStatus === 'overspending') {
    insights.push({
      category: 'budget',
      text: uiText('insightCampaignPace', {
        status: 'over',
        pct,
        remaining,
        budget,
        hasDays: 'no',
        days: 0,
      }),
      severity: 'negative',
      source: 'computed',
      metric: 'pace',
      value: pacing.pacePct,
      recommendation: uiText('insightBudgetRecommendation', { kind: 'reduce' }),
    });

    const overspendAmt = pacing.projectedEndSpend - pacing.totalBudget;
    if (overspendAmt > 0) {
      insights.push({
        category: 'budget',
        text: uiText('insightCampaignOverspendProjected', {
          amount: money(overspendAmt, uiLocale),
        }),
        severity: 'negative',
        source: 'computed',
        metric: 'spend',
        value: overspendAmt,
      });
    }
  } else if (pacing.paceStatus === 'underspending') {
    insights.push({
      category: 'budget',
      text: uiText('insightCampaignPace', {
        status: 'under',
        pct,
        remaining,
        budget,
        hasDays: pacing.daysRemaining !== null ? 'yes' : 'no',
        days: pacing.daysRemaining ?? 0,
      }),
      severity: 'neutral',
      source: 'computed',
      metric: 'pace',
      value: pacing.pacePct,
      recommendation: uiText('insightBudgetRecommendation', { kind: 'improve' }),
    });
  } else {
    insights.push({
      category: 'budget',
      text: uiText('insightCampaignPace', {
        status: 'on',
        pct,
        remaining,
        budget,
        hasDays: 'no',
        days: 0,
      }),
      severity: 'positive',
      source: 'computed',
      metric: 'pace',
      value: pacing.pacePct,
    });
  }

  return insights;
}

export function useCampaignInsights(params: UseCampaignInsightsParams): UseCampaignInsightsReturn {
  const uiText = useTranslations('scale');
  const uiLocale = useLocale();
  const { brandId, adAccountId, campaignId, timeRange, enabled = true } = params;

  const [data, setData] = React.useState<CampaignInsightsResponse | null>(null);
  const [pacing, setPacing] = React.useState<BudgetPacingEntry | null>(null);
  const [isLoading, setIsLoading] = React.useState(false);
  const [errorCause, setError] = React.useState<LoadFailureCause | null>(null);
  const [refreshTick, setRefreshTick] = React.useState(0);

  const requestIdRef = React.useRef(0);

  const timeRangeKey =
    timeRange.preset === 'custom'
      ? `custom:${timeRange.since}:${timeRange.until}`
      : timeRange.preset;

  React.useEffect(() => {
    if (!enabled || !adAccountId || !campaignId) {
      setData(null);
      setPacing(null);
      setError(null);
      setIsLoading(false);
      return;
    }

    const requestId = ++requestIdRef.current;
    setIsLoading(true);
    setError(null);

    const insightsController = new AbortController();
    const pacingController = new AbortController();

    const insightsFetch = paidMediaRouteFetch('/api/paid-media/campaign-insights', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(buildRequestBody({ brandId, adAccountId, campaignId, timeRange })),
      signal: insightsController.signal,
    }).then(async (response) => {
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw Object.assign(
          new Error(
            (body as Record<string, string>).error ??
              `Request failed with status ${response.status}`,
          ),
          { status: response.status },
        );
      }
      return response.json() as Promise<CampaignInsightsResponse>;
    });

    const pacingFetch = paidMediaRouteFetch('/api/paid-media/budget-pacing', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ brandId, adAccountId }),
      signal: pacingController.signal,
    })
      .then(async (r) => {
        if (!r.ok) return null;
        const body = await r.json();
        const campaigns = (body?.campaigns ?? []) as BudgetPacingEntry[];
        return campaigns.find((c) => c.campaignId === campaignId) ?? null;
      })
      .catch(() => null);

    Promise.all([insightsFetch, pacingFetch])
      .then(([insightsResp, pacingEntry]) => {
        if (requestId !== requestIdRef.current) return;
        const stampedInsights = insightsResp.insights.map((i) =>
          i.campaign_id ? i : { ...i, campaign_id: campaignId ?? undefined },
        );
        setData({ ...insightsResp, insights: stampedInsights });
        setPacing(pacingEntry);
        setError(null);
      })
      .catch((err: unknown) => {
        if (requestId !== requestIdRef.current) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setError(loadFailureCause(err));
      })
      .finally(() => {
        if (requestId === requestIdRef.current) {
          setIsLoading(false);
        }
      });

    return () => {
      insightsController.abort();
      pacingController.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [brandId, adAccountId, campaignId, timeRangeKey, enabled, refreshTick]);

  const refresh = React.useCallback(() => {
    setRefreshTick((t) => t + 1);
  }, []);

  // The pacing lines are worded here, at render, so they follow the page's language.
  const insights = React.useMemo(() => {
    if (!data) return [];
    const budgetInsights = pacing
      ? deriveBudgetInsights(pacing, uiText, uiLocale).map((i) => ({
          ...i,
          campaign_id: campaignId ?? undefined,
        }))
      : [];
    return [...budgetInsights, ...data.insights];
  }, [data, pacing, uiText, uiLocale, campaignId]);

  return {
    insights,
    generatedAt: data?.generated_at ?? null,
    expiresAt: data?.expires_at ?? null,
    pacing,
    isLoading,
    error: errorCause
      ? uiText('cause_select_timeout_couldn_t_load_campaign_i_b8eb493', { cause: errorCause })
      : null,
    refresh,
  };
}
