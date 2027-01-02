'use client';

import { useLocale, useTranslations } from 'next-intl';
import * as React from 'react';
import type { PaidMediaTimeRange } from '@/components/paid-media/dashboard/timeRange';
import { type LoadFailureCause, loadFailureCause } from '@/lib/api/loadFailure';
import { intlNumberLocale } from '@/lib/format/numberLocale';
import type {
  AccountInsightsResponse,
  ComputedInsight,
} from '@/lib/paid-media/account-insights.types';
import { paidMediaRouteFetch } from '@/lib/paid-media/routeFetch';
import type { BudgetPacingResponse } from '@/lib/schemas/budgetPacing';

type UseAccountInsightsParams = {
  brandId: string;
  adAccountId: string | null;
  timeRange: PaidMediaTimeRange;
  enabled?: boolean;
};

type UseAccountInsightsReturn = {
  insights: ComputedInsight[];
  generatedAt: string | null;
  expiresAt: string | null;
  isLoading: boolean;
  error: string | null;
  refresh: () => void;
};

function buildRequestBody(params: UseAccountInsightsParams) {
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
    range,
  };
}

type ScaleCopy = ReturnType<typeof useTranslations<'scale'>>;

function money(n: number, uiLocale: string): string {
  return `$${n.toLocaleString(intlNumberLocale(uiLocale), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function deriveBudgetInsights(
  pacing: BudgetPacingResponse,
  uiText: ScaleCopy,
  uiLocale: string,
): ComputedInsight[] {
  const insights: ComputedInsight[] = [];
  const { summary, campaigns } = pacing;

  insights.push({
    category: 'budget',
    text: uiText('insightAccountPace', {
      status: summary.paceStatus,
      pct: summary.overallPacePct.toFixed(0),
      remaining: money(summary.totalBudgetRemaining, uiLocale),
      total: money(summary.totalBudget, uiLocale),
    }),
    severity:
      summary.paceStatus === 'on_pace'
        ? 'positive'
        : summary.paceStatus === 'overspending'
          ? 'negative'
          : 'neutral',
    source: 'computed',
    metric: 'pace',
    value: summary.overallPacePct,
  });

  const overspending = campaigns.filter((c) => c.paceStatus === 'overspending');
  if (overspending.length > 0) {
    const names = overspending
      .slice(0, 3)
      .map((c) => c.campaignName)
      .join(', ');
    insights.push({
      category: 'budget',
      text: uiText('insightAccountCampaigns', {
        status: 'over',
        count: overspending.length,
        names,
        extra: Math.max(0, overspending.length - 3),
      }),
      severity: 'negative',
      source: 'computed',
      metric: 'spend',
      recommendation: uiText('insightBudgetRecommendation', { kind: 'review' }),
    });
  }

  const underspending = campaigns.filter((c) => c.paceStatus === 'underspending');
  if (underspending.length > 0) {
    insights.push({
      category: 'budget',
      text: uiText('insightAccountCampaigns', {
        status: 'under',
        count: underspending.length,
        names: '',
        extra: 0,
      }),
      severity: 'neutral',
      source: 'computed',
      metric: 'spend',
      recommendation: uiText('insightBudgetRecommendation', { kind: 'underdelivering' }),
    });
  }

  return insights;
}

export function useAccountInsights(params: UseAccountInsightsParams): UseAccountInsightsReturn {
  const uiText = useTranslations('scale');
  const uiLocale = useLocale();
  const { brandId, adAccountId, timeRange, enabled = true } = params;

  const [data, setData] = React.useState<AccountInsightsResponse | null>(null);
  const [pacing, setPacing] = React.useState<BudgetPacingResponse | null>(null);
  const [isLoading, setIsLoading] = React.useState(false);
  const [errorCause, setError] = React.useState<LoadFailureCause | null>(null);
  const [refreshTick, setRefreshTick] = React.useState(0);

  const requestIdRef = React.useRef(0);

  const timeRangeKey =
    timeRange.preset === 'custom'
      ? `custom:${timeRange.since}:${timeRange.until}`
      : timeRange.preset;

  React.useEffect(() => {
    if (!enabled || !adAccountId) {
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

    const insightsFetch = paidMediaRouteFetch('/api/paid-media/account-insights', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(buildRequestBody({ brandId, adAccountId, timeRange })),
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
      return response.json() as Promise<AccountInsightsResponse>;
    });

    const pacingFetch = paidMediaRouteFetch('/api/paid-media/budget-pacing', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ brandId, adAccountId }),
      signal: pacingController.signal,
    })
      .then(async (r) => {
        if (!r.ok) return null;
        return r.json() as Promise<BudgetPacingResponse>;
      })
      .catch(() => null);

    Promise.all([insightsFetch, pacingFetch])
      .then(([insightsResp, pacingResp]) => {
        if (requestId !== requestIdRef.current) return;
        setData(insightsResp);
        setPacing(pacingResp);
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
  }, [brandId, adAccountId, timeRangeKey, enabled, refreshTick]);

  const refresh = React.useCallback(() => {
    setRefreshTick((t) => t + 1);
  }, []);

  // The pacing lines are worded here, at render, so they follow the page's language.
  const insights = React.useMemo(() => {
    if (!data) return [];
    const budgetInsights = pacing ? deriveBudgetInsights(pacing, uiText, uiLocale) : [];
    return [...data.insights, ...budgetInsights];
  }, [data, pacing, uiText, uiLocale]);

  return {
    insights,
    generatedAt: data?.generated_at ?? null,
    expiresAt: data?.expires_at ?? null,
    isLoading,
    error: errorCause
      ? uiText('cause_select_timeout_couldn_t_load_account_in_da460a3', { cause: errorCause })
      : null,
    refresh,
  };
}
