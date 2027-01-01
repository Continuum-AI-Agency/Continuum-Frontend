'use client';

import type { IntegrationErrorCode } from '@continuum/contracts';
import { useLocale, useTranslations } from 'next-intl';
import * as React from 'react';
import { Megaphone, RotateCw } from '@/components/icons';
import { EmptyState } from '@/components/shared/state';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { Badge } from '@/components/ui/badge';
import { IntegrationErrorBanner } from '@/components/ui/IntegrationErrorBanner';
import type { UiLocale } from '@/i18n/config';
import { useUiErrorMessage } from '@/i18n/errors';
import { formatDecimal } from '@/lib/format/decimal';
import { intlNumberLocale } from '@/lib/format/numberLocale';
import type { PaidMediaPlatform } from '@/lib/paid-media/performance-types';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { humanizeStatus } from '../campaigns/EntityStatusPill';
import { type AdSet, type AdSetAdsLoadState, AdSetTable } from './AdSetTable';
import {
  type PaidMetricsComparison,
  type PaidMetricsTrendPoint,
  PerformanceDetails,
} from './PerformanceDetails';

type Campaign = {
  id: string;
  name: string;
  status: string;
  objective?: string;
  dailyBudget?: string;
  lifetimeBudget?: string;
  metrics?: {
    spend: number;
    roas: number;
    ctr: number;
    cpc: number;
    cpa: number;
    impressions: number;
    clicks: number;
  };
  comparison?: PaidMetricsComparison;
  trends?: PaidMetricsTrendPoint[];
};

type CampaignAccordionProps = {
  campaigns: Campaign[];
  brandId: string;
  accountId: string;
  timeRange: { preset: string };
  platform?: PaidMediaPlatform;
  resolution: 'daily' | 'hourly';
  activeOnly?: boolean;
  dcoManagedCampaignIds?: string[];
  onSelectedCampaignChange?: (campaignId: string | undefined) => void;
};

type AdSetLoadState = {
  [campaignId: string]: {
    status: 'idle' | 'loading' | 'success' | 'error';
    adSets: AdSet[];
    errorMessage?: string;
    errorCode?: IntegrationErrorCode;
    retryAfter?: number;
  };
};

const META_RATE_LIMIT_COOLDOWN_MS = 60000;

function formatCurrency(value: number, uiLocale: UiLocale = 'en'): string {
  return new Intl.NumberFormat(intlNumberLocale(uiLocale), {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
  }).format(value);
}

function getStatusColor(status: string): 'default' | 'secondary' | 'destructive' | 'outline' {
  switch (status.toUpperCase()) {
    case 'ACTIVE':
      return 'default';
    case 'PAUSED':
      return 'secondary';
    case 'ARCHIVED':
    case 'DELETED':
      return 'destructive';
    default:
      return 'outline';
  }
}

function getCampaignSeverityScore(campaign: Campaign): number {
  if (!campaign.comparison) return 0;

  return Object.values(campaign.comparison).reduce((max, item) => {
    const score = Math.abs(item.percentageChange);
    return score > max ? score : max;
  }, 0);
}

function isMetaRateLimitMessage(message: string): boolean {
  const normalized = message.toLowerCase();
  return (
    normalized.includes('user request limit reached') ||
    normalized.includes('code 17') ||
    normalized.includes('error_subcode: 2446079') ||
    normalized.includes('2446079')
  );
}

async function extractInvokeError(
  error: unknown,
): Promise<{ message: string; errorCode?: IntegrationErrorCode; retryAfter?: number }> {
  if (!(error instanceof Error)) {
    return { message: 'Edge function request failed' };
  }

  const baseMessage = error.message;
  const maybeContext = (
    error as { context?: { json?: () => Promise<unknown>; text?: () => Promise<string> } }
  ).context;
  if (!maybeContext) {
    return { message: baseMessage };
  }

  try {
    if (typeof maybeContext.json === 'function') {
      const payload = (await maybeContext.json()) as {
        error?: string;
        errorCode?: IntegrationErrorCode;
        retryAfter?: number;
      };
      return {
        message: typeof payload?.error === 'string' ? payload.error : baseMessage,
        errorCode: payload?.errorCode,
        retryAfter: payload?.retryAfter,
      };
    }
  } catch {
    // Ignore and fallback.
  }

  try {
    if (typeof maybeContext.text === 'function') {
      const text = await maybeContext.text();
      if (text) {
        return { message: text };
      }
    }
  } catch {
    // Ignore and return base message.
  }

  return { message: baseMessage };
}

export function CampaignAccordion({
  campaigns,
  brandId,
  accountId,
  timeRange,
  platform = 'meta',
  resolution,
  activeOnly = false,
  dcoManagedCampaignIds = [],
  onSelectedCampaignChange,
}: CampaignAccordionProps) {
  const formatUiError = useUiErrorMessage();
  const uiText = useTranslations('scale');
  // Locale changes update guidance without retriggering the data-read callback.
  const fetchCopyRef = React.useRef(uiText);
  fetchCopyRef.current = uiText;
  const uiLocale = useLocale();
  const [adSetState, setAdSetState] = React.useState<AdSetLoadState>({});
  const [adStateByAdSet, setAdStateByAdSet] = React.useState<Record<string, AdSetAdsLoadState>>({});
  const [openCampaignId, setOpenCampaignId] = React.useState<string | undefined>();
  const rateLimitedUntilRef = React.useRef<number>(0);
  const isLinkedIn = platform === 'linkedin';
  const segmentLabel = isLinkedIn ? 'segments' : 'ad sets';

  const filteredCampaigns = React.useMemo(() => {
    const dcoManagedIdSet = new Set(dcoManagedCampaignIds);
    const candidates = campaigns.filter((campaign) => {
      if (activeOnly && campaign.status.toUpperCase() !== 'ACTIVE') {
        return false;
      }

      if (resolution === 'hourly' && !dcoManagedIdSet.has(campaign.id)) {
        return false;
      }

      return true;
    });

    return candidates.sort((left, right) => {
      const severityDiff = getCampaignSeverityScore(right) - getCampaignSeverityScore(left);
      if (severityDiff !== 0) {
        return severityDiff;
      }

      const rightSpend = right.metrics?.spend ?? 0;
      const leftSpend = left.metrics?.spend ?? 0;
      return rightSpend - leftSpend;
    });
  }, [activeOnly, campaigns, dcoManagedCampaignIds, resolution]);

  React.useEffect(() => {
    setAdSetState({});
    setAdStateByAdSet({});
  }, [accountId, timeRange.preset]);

  const loadAdSets = React.useCallback(
    async (campaignId: string) => {
      if (
        adSetState[campaignId]?.status === 'loading' ||
        adSetState[campaignId]?.status === 'success'
      ) {
        return;
      }

      if (Date.now() < rateLimitedUntilRef.current) {
        const secondsLeft = Math.ceil((rateLimitedUntilRef.current - Date.now()) / 1000);
        setAdSetState((prev) => ({
          ...prev,
          [campaignId]: {
            status: 'error',
            adSets: prev[campaignId]?.adSets ?? [],
            errorMessage: fetchCopyRef.current('dashboardRateLimit', {
              platform: platform === 'linkedin' ? 'LinkedIn' : 'Meta',
              seconds: secondsLeft,
            }),
          },
        }));
        return;
      }

      setAdSetState((prev) => ({
        ...prev,
        [campaignId]: { status: 'loading', adSets: [] },
      }));

      try {
        const supabase = createSupabaseBrowserClient();

        const { data, error: fetchError } = await supabase.functions.invoke(
          `paid-media-reporting/adsets?brandId=${brandId}&adAccountId=${accountId}&campaignId=${campaignId}&platform=${platform}`,
          {
            method: 'POST',
            body: {
              platform,
              brandId,
              adAccountId: accountId,
              campaignId,
              range: timeRange,
            },
          },
        );

        if (fetchError) {
          const { message, errorCode, retryAfter } = await extractInvokeError(fetchError);
          const err = Object.assign(new Error(message), { errorCode, retryAfter });
          throw err;
        }

        const rawAdSets = data?.adsets ?? [];

        const adSetsWithMetrics = await Promise.all(
          rawAdSets.map(async (adSet: AdSet) => {
            try {
              const metricsResponse = await fetch('/api/paid-metrics', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  platform,
                  ...(isLinkedIn ? { scope: 'campaign', campaignId } : {}),
                  brandId,
                  accountId,
                  adsetId: adSet.id,
                  range: timeRange,
                }),
              });

              if (metricsResponse.ok) {
                const metricsData = await metricsResponse.json();
                return {
                  ...adSet,
                  metrics: metricsData.metrics,
                  comparison: metricsData.comparison,
                  trends: metricsData.trends,
                };
              }
            } catch (err) {
              console.error(`Failed to load metrics for ad set ${adSet.id}`, err);
            }

            return adSet;
          }),
        );

        setAdSetState((prev) => ({
          ...prev,
          [campaignId]: { status: 'success', adSets: adSetsWithMetrics },
        }));
      } catch (error) {
        const errorCode = (error as { errorCode?: IntegrationErrorCode }).errorCode;
        const retryAfter = (error as { retryAfter?: number }).retryAfter;
        const message = formatUiError(errorCode ? { code: errorCode } : error);

        if (
          errorCode === 'RATE_LIMITED' ||
          isMetaRateLimitMessage(error instanceof Error ? error.message : '')
        ) {
          rateLimitedUntilRef.current = Date.now() + META_RATE_LIMIT_COOLDOWN_MS;
        }

        console.error(`Failed to load ${segmentLabel}:`, error);
        setAdSetState((prev) => ({
          ...prev,
          [campaignId]: {
            status: 'error',
            adSets: [],
            errorMessage: message,
            errorCode,
            retryAfter,
          },
        }));
      }
    },
    [accountId, adSetState, brandId, isLinkedIn, platform, segmentLabel, timeRange, formatUiError],
  );

  React.useEffect(() => {
    if (filteredCampaigns.length === 0) {
      setOpenCampaignId(undefined);
      onSelectedCampaignChange?.(undefined);
      return;
    }

    const isOpenCampaignValid = openCampaignId
      ? filteredCampaigns.some((campaign) => campaign.id === openCampaignId)
      : false;

    if (!isOpenCampaignValid) {
      const nextCampaignId = filteredCampaigns[0].id;
      setOpenCampaignId(nextCampaignId);
      onSelectedCampaignChange?.(nextCampaignId);
      void loadAdSets(nextCampaignId);
      return;
    }

    onSelectedCampaignChange?.(openCampaignId);
  }, [filteredCampaigns, loadAdSets, onSelectedCampaignChange, openCampaignId]);

  const loadAdsForAdSet = React.useCallback(
    async (adSetId: string) => {
      let shouldLoad = true;

      setAdStateByAdSet((prev) => {
        const currentState = prev[adSetId];

        if (currentState?.status === 'loading' || currentState?.status === 'success') {
          shouldLoad = false;
          return prev;
        }

        return {
          ...prev,
          [adSetId]: { status: 'loading', ads: [] },
        };
      });

      if (!shouldLoad) {
        return;
      }

      try {
        const supabase = createSupabaseBrowserClient();

        const { data, error: fetchError } = await supabase.functions.invoke(
          `paid-media-reporting/ads?brandId=${brandId}&adAccountId=${accountId}&adSetId=${adSetId}&datePreset=${timeRange.preset}&platform=${platform}`,
          {
            method: 'POST',
            body: {
              platform,
              brandId,
              adAccountId: accountId,
              adSetId,
              datePreset: timeRange.preset,
            },
          },
        );

        if (fetchError) {
          throw new Error(`Failed to fetch ads: ${fetchError.message}`);
        }

        setAdStateByAdSet((prev) => ({
          ...prev,
          [adSetId]: {
            status: 'success',
            ads: data?.ads ?? [],
          },
        }));
      } catch (error) {
        console.error(`Failed to load creatives for ${segmentLabel}:`, error);
        setAdStateByAdSet((prev) => ({
          ...prev,
          [adSetId]: {
            status: 'error',
            ads: [],
            errorMessage: formatUiError(error),
          },
        }));
      }
    },
    [accountId, brandId, platform, segmentLabel, timeRange.preset, formatUiError],
  );

  if (filteredCampaigns.length === 0) {
    return (
      <EmptyState
        className="py-8"
        media={<Megaphone aria-hidden="true" className="size-5" />}
        headline={uiText('no_campaigns_found_1b93a5e')}
      />
    );
  }

  return (
    <Accordion
      key={`${accountId}-${timeRange.preset}-${resolution}-${activeOnly ? 'active' : 'all'}`}
      type="single"
      value={openCampaignId ?? ''}
      collapsible
      onValueChange={(value) => {
        const nextValue = value || undefined;
        setOpenCampaignId(nextValue);
        onSelectedCampaignChange?.(nextValue);

        if (nextValue) {
          void loadAdSets(nextValue);
        }
      }}
      className="w-full"
    >
      {filteredCampaigns.map((campaign) => {
        const state = adSetState[campaign.id] || { status: 'idle', adSets: [] };

        return (
          <AccordionItem key={campaign.id} value={campaign.id}>
            <AccordionTrigger className="hover:no-underline">
              <div className="flex w-full items-center justify-between pr-4">
                <div className="flex items-center gap-3">
                  <span className="font-medium">{campaign.name}</span>
                  <Badge variant={getStatusColor(campaign.status)}>
                    {humanizeStatus(campaign.status, uiText)}
                  </Badge>
                </div>
                <div className="flex items-center gap-4 text-sm text-muted-foreground">
                  {campaign.metrics ? (
                    <>
                      <span>
                        {uiText.rich('sentence_650accb8f7ee', {
                          v0: formatCurrency(campaign.metrics.spend, uiLocale),
                        })}
                      </span>
                      <span>
                        {uiText.rich('sentence_572a3757f7d4', {
                          v0: formatDecimal(campaign.metrics.roas, 2, uiLocale),
                        })}
                      </span>
                    </>
                  ) : null}
                </div>
              </div>
            </AccordionTrigger>
            <AccordionContent>
              <div className="px-2 pt-4">
                <PerformanceDetails
                  comparison={campaign.comparison}
                  trends={campaign.trends}
                  className="mb-4"
                />
                {state.status === 'loading' ? (
                  <div className="flex items-center justify-center py-8 text-muted-foreground">
                    {uiText.rich('sentence_87137bcc6b57', {
                      v0: () => <RotateCw className="mr-2 h-4 w-4 animate-spin" />,
                      v1: segmentLabel,
                    })}
                  </div>
                ) : null}
                {state.status === 'error' ? (
                  <div className="py-4">
                    <IntegrationErrorBanner
                      errorCode={state.errorCode}
                      message={state.errorMessage}
                      platform={platform}
                      retryAfter={state.retryAfter}
                    />
                  </div>
                ) : null}
                {state.status === 'success' ? (
                  <AdSetTable
                    adSets={state.adSets}
                    segmentLabel={segmentLabel}
                    adsByAdSet={adStateByAdSet}
                    onAdSetToggle={(adSetId, expanded) => {
                      if (expanded) {
                        void loadAdsForAdSet(adSetId);
                      }
                    }}
                  />
                ) : null}
              </div>
            </AccordionContent>
          </AccordionItem>
        );
      })}
    </Accordion>
  );
}
