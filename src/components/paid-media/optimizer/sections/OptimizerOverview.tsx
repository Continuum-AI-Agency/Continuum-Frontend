'use client';

import type { useTranslations as ScaleTranslationHook } from 'next-intl';
import type { UiLocale } from '@/i18n/config';

type ScaleCopy = ReturnType<typeof ScaleTranslationHook<'scale'>>;

import { useLocale, useTranslations } from 'next-intl';

// Overview — the optimizer's front page, as the Performance+ redesign orders it (proposal O1,
// docs/performance-plus-redesign/overview.html). Above the fold, in this order and nothing
// else: one sentence with figures (what the account spent over the window and how many
// decisions wait; what each result kind cost against its target is on its tile); a meta
// line with the window, the book and when the read was taken; the band that asks Jaina; one editorial row of four to six
// figures with no boxes, spend as the hero; the recommendation cards in impact order with the lead marked; and the portfolios as
// one-line rows, sortable by distance to target.
//
// Nothing here is a chart and nothing is prose written by a model. The sentence and the tiles
// are composed from the same typed rows — the portfolio list and the optimizer's own
// efficiency series per portfolio — in ./account/overviewModel.ts, so a figure in the sentence
// is always one the reader can find again in a tile or a row. The cards come from today's
// account read; the read's own narrative, its footnotes and its charts are not shown.
//
// Above all of it sits the platform tab row (All · Meta · Google · TikTok, kept in ?platform=,
// docs/optimizer-multiplatform/frontend.html §2) and the toolbar, unless the page shell draws
// both in its own top bar (`chromeInShell`). "All" is the MP1 frame: its sentence and
// tiles come from ONE producer, public.optimizer_get_account_platform_metrics, so they span the
// three platforms without adding two currencies or two result kinds together. "Meta" is the O1
// above, unchanged. Google and TikTok lead with their own rows of the same producer, then what
// only that platform's own read holds (Google's campaign types, TikTok's snapshots and top ad
// groups). Until that RPC is deployed every tab says so plainly, and "All" falls back to today's
// Meta O1. Under its tiles "All" may show the platforms side by side (MP3), which a viewer can
// hide; each portfolio row carries one chip per platform it holds members on.
//
// Google's tab then takes the Meta tab's structure under its read (G2, google-ads plan): its
// recommendation cards with their controls, the links to Actions and Activity, and its
// portfolio rows — the same components, fed the brand's Google portfolios and cards whichever
// ad account the page has selected.
//
// The Meta and Google tabs open on the adaptive board (O01, docs/optimizer-redesign/adaptive-15):
// the account read into a mode, the result that counts and the modules the reading puts first.
// "Adaptive · Today" switches a viewer back to the layout above, which renders exactly as it did
// (board/BoardSwitch); the choice is remembered per viewer. "All" and "TikTok" stay as they are.

import type { CycleRunPacing, PortfolioListItem } from '@continuum/contracts';
import { applyApprovals } from '@continuum/contracts';
import { type ComponentProps, type ReactNode, useMemo, useState } from 'react';
import { ArrowDown, ArrowRight, ArrowUp, FileText, Plus, Sparkles } from '@/components/icons';

import { Button, buttonVariants } from '@/components/ui/button';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { intlNumberLocale } from '@/lib/format/numberLocale';
import { jainaPromptHref } from '@/lib/jaina/deepLink';
import { bareAccountId } from '@/lib/paid-media/accountId';
import { cn } from '@/lib/utils';
import { KpiDelta, KpiRow, KpiTile } from '../components/KpiTile';
import { figureProps, formatCpa, formatCurrency } from '../format';
import { portfolioCurrency } from '../portfolioCurrency';
import { pendingWorkCount } from '../reportModel';
import * as typeScale from '../typeScale';
import {
  useAccountApprovals,
  useOptimizerAccountRead,
  useOptimizerAdAccounts,
  useOptimizerPlatformCards,
  useOptimizerPlatformPortfolios,
  useOptimizerPortfolioEfficiency,
  useOptimizerPortfolioPacing,
  useRequestAccountRead,
} from '../useOptimizerData';
import { useOptimizerUrlState } from '../useOptimizerUrlState';
import { AccountRead } from './account/AccountRead';
import { AccountReadFreshness } from './account/AccountReadFreshness';
import { HeadlineSentence } from './account/HeadlineSentence';
import {
  accountHeadlineSegments,
  accountSpend,
  autopilotSummary,
  decisionsLabel,
  latestCycle,
  type PortfolioWindow,
  type ResultKind,
  type RowSortDir,
  type RowSortKey,
  resultKinds,
  sortPortfolioRows,
  spendState,
  spendVsPriorPct,
  targetSide,
  vsTargetLabel,
  WINDOW_DAYS,
  windowLabel,
} from './account/overviewModel';
import { BoardSwitch } from './board/BoardSwitch';
import { GoogleRecentChanges } from './google/GoogleRecentChanges';
import { JainaEntryChips } from './JainaEntryChips';
import { type JainaEntry, jainaTabEntryPrompts, jainaWeeklyReportPrompt } from './jainaEntryModel';
import {
  AccountReadFreshnessSkeleton,
  HeadlineSkeleton,
  OverviewTilesSkeleton,
  PlatformComparisonSkeleton,
  RecommendationsSkeleton,
  SublineFactsSkeleton,
} from './OverviewSkeletons';
import { PortfolioRowCard } from './PortfolioRowCard';
import { cardActionsOf } from './platformCards/platformCardActionModel';
import {
  AllPlatformsHeadline,
  AllPlatformsSubline,
  AllPlatformsTiles,
  PlatformMetricsSection,
} from './platforms/AccountPlatformsOverview';
import { connectedFromMetrics, platformTotals } from './platforms/accountPlatformMetricsModel';
import { readComparisonHidden } from './platforms/comparisonPreference';
import { GoogleAdsTab } from './platforms/GoogleAdsTab';
import { GoogleDeliveryStatus } from './platforms/GoogleDeliveryStatus';
import { MultiPlatformUnavailable } from './platforms/MultiPlatformUnavailable';
import { pausedMetaPortfolios } from './platforms/metaAccountRead';
import { PlatformComparisonRow } from './platforms/PlatformComparisonRow';
import { PlatformTabs } from './platforms/PlatformTabs';
import {
  type AdPlatform,
  accountsOn,
  connectedPlatforms,
  OPTIMIZER_MANAGED_PLATFORM,
  PLATFORM_NAMES,
  rendersManagedOverview,
} from './platforms/platformTabsModel';
import { memberPlatforms, usePortfolioMemberStates } from './platforms/portfolioPlatforms';
import { TikTokAdsTab } from './platforms/TikTokAdsTab';
import {
  type AccountPlatformMetricsState,
  useOverviewPlatformMetrics,
} from './platforms/useAccountPlatformMetrics';
import { type PortfolioFigure, portfolioFigureFromReads } from './portfolioFigure';
import { portfolioPlanPerDay } from './portfolioPlan';
import { underManagement } from './portfolioStaleness';
import { usePortfolioFigures } from './usePortfolioFigures';

/** Room for six tiles: spend, up to three result kinds, decisions, autopilot. */
const MAX_KIND_TILES = 3;

type OptimizerOverviewProps = {
  brandId: string;
  /** The account the read is about. Null while no account is selected. */
  adAccountId: string | null;
  portfolios: PortfolioListItem[];
  pendingCount: number;
  currency?: string | null;
  onOpenActions: () => void;
  /** Opens the Activity view, where every write the optimizer made is logged. */
  onOpenActivity: () => void;
  onSelectPortfolio: (portfolioId: string) => void;
  onCreatePortfolio: () => void;
  onPrefetchPortfolio?: (portfolioId: string) => void;
  /** The page shell draws the platform tabs and the toolbar (Review pending, Weekly report,
   *  New portfolio) in its own top bar, so the Overview leaves them out. */
  chromeInShell?: boolean;
};

/** The tile's second line for one result kind: cost and target — or why not. The move against
 *  last week is its own element (KindPriorDelta), the one place the row spends colour. */
export function kindTileSub(
  kind: ResultKind,
  currency: string | null | undefined,
  uiTranslate?: ScaleCopy,
  uiLocale: UiLocale = 'en',
): string {
  if (kind.costPerResult == null) {
    if (uiTranslate)
      return uiTranslate('overviewKindCost', {
        state: kind.spend > 0 ? 'noResults' : 'noSpend',
        amount: formatCurrency(kind.spend, currency, uiLocale),
      });
    return kind.spend > 0
      ? `${formatCurrency(kind.spend, currency, uiLocale)} no results`
      : 'no spend';
  }
  const parts = [
    uiTranslate
      ? uiTranslate('overviewKindCost', {
          state: 'ready',
          amount: formatCpa(kind.costPerResult, currency, uiLocale),
        })
      : `${formatCpa(kind.costPerResult, currency, uiLocale)} each`,
  ];
  if (kind.targetRange == null)
    parts.push(uiTranslate ? uiTranslate('no_target_8581bd7') : 'no target');
  else if (kind.targetRange.min === kind.targetRange.max)
    parts.push(
      uiTranslate
        ? uiTranslate('helper_4ab023dac333', {
            v0: formatCpa(kind.targetRange.min, currency, uiLocale),
          })
        : `target ${formatCpa(kind.targetRange.min, currency, uiLocale)}`,
    );
  else
    parts.push(
      uiTranslate
        ? uiTranslate('helper_0f0bc36d7d35', {
            v0: formatCpa(kind.targetRange.min, currency, uiLocale),
            v1: formatCpa(kind.targetRange.max, currency, uiLocale),
          })
        : `target ${formatCpa(kind.targetRange.min, currency, uiLocale)}–${formatCpa(kind.targetRange.max, currency, uiLocale)}`,
    );
  return parts.join(' · ');
}

/** A cost's move against last week: cheaper is green, dearer is red. Nothing when the kind has
 *  no prior cost to compare with. */
export function KindPriorDelta({
  kind,
  currency,
}: {
  kind: ResultKind;
  currency: string | null | undefined;
}) {
  const uiText = useTranslations('scale');

  const uiLocale = useLocale();
  if (kind.vsPriorPct == null || kind.priorCostPerResult == null) return null;
  return (
    <KpiDelta
      better="down"
      pct={kind.vsPriorPct}
      testId="cost-prior-delta"
      title={uiText('template_5b033c9787e6', {
        v0: formatCpa(kind.priorCostPerResult, currency, uiLocale),
      })}
    />
  );
}

/** A cost's distance to its target, coloured by side: under is green, over is red. Nothing
 *  when the kind has no target or no cost to measure against one. */
export function KindTargetDistance({ kind }: { kind: ResultKind }) {
  const uiText = useTranslations('scale');
  const side = targetSide(kind.vsTargetPct);
  if (side === 'none' || kind.costPerResult == null) return null;
  return (
    <span
      className={cn(
        'tabular-nums',
        side === 'under' && 'text-success',
        side === 'over' && 'text-destructive',
      )}
      data-side={side}
      data-testid="cost-target-distance"
    >
      {vsTargetLabel(kind.vsTargetPct, uiText)}
    </span>
  );
}

/** The tile's second line for autopilot: who only recommends, or what is stopped. */
export function autopilotTileSub(
  summary: ReturnType<typeof autopilotSummary>,
  uiTranslate?: ScaleCopy,
  uiLocale: string = 'en',
): string {
  if (summary.paused > 0)
    return uiTranslate
      ? uiTranslate('helper_b6968c9bb359', { v0: summary.paused })
      : `${summary.paused} paused`;
  if (summary.recommending.length === 0)
    return uiTranslate ? uiTranslate('platformAllAutopilot') : 'all apply on their own';
  if (summary.recommending.length <= 2)
    return uiTranslate
      ? uiTranslate('overviewAutopilotRecommendNamed', {
          names: new Intl.ListFormat(uiLocale, { style: 'long', type: 'conjunction' }).format(
            summary.recommending,
          ),
          count: summary.recommending.length,
        })
      : `${summary.recommending.join(' and ')} ${summary.recommending.length === 1 ? 'recommends, does not apply' : 'recommend, do not apply'}`;
  return uiTranslate
    ? uiTranslate('helper_ad155f8a02cf', { v0: summary.recommending.length })
    : `${summary.recommending.length} recommend, do not apply`;
}

function capitalise(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

export function OptimizerOverview({
  brandId,
  adAccountId,
  portfolios,
  pendingCount,
  currency,
  onOpenActions,
  onOpenActivity,
  onSelectPortfolio,
  onCreatePortfolio,
  onPrefetchPortfolio,
  chromeInShell = false,
}: OptimizerOverviewProps) {
  const uiLocale = useLocale();
  const uiText = useTranslations('scale');
  const portfolioIds = useMemo(() => portfolios.map((portfolio) => portfolio.id), [portfolios]);
  const efficiency = useOptimizerPortfolioEfficiency(portfolioIds);
  const pacingById = useOptimizerPortfolioPacing(portfolios);
  const memberStates = usePortfolioMemberStates(portfolioIds);
  // The account read opens the cards when the worker has written one. Absent is absent:
  // no spinner, no empty shell — the sentence and the tiles stand on their own.
  const accountRead = useOptimizerAccountRead(brandId, adAccountId);
  const approvalMaps = useAccountApprovals(brandId, adAccountId);
  const requestRead = useRequestAccountRead(brandId, adAccountId);
  const { platform: platformTab, setPlatform } = useOptimizerUrlState();
  const adAccounts = useOptimizerAdAccounts(brandId);
  const platformMetrics = useOverviewPlatformMetrics(brandId, portfolios);
  const pausedMeta = useMemo(() => pausedMetaPortfolios(portfolios), [portfolios]);
  const connected = useMemo(() => {
    const granted = connectedPlatforms(adAccounts.data);
    // The producer knows TikTok too; the grant list does not. Either one saying "connected"
    // is enough — a tab never says "Connect" for an account the page is already reading.
    const read =
      platformMetrics.status === 'ready' ? connectedFromMetrics(platformMetrics.metrics) : null;
    return {
      // The selected account is a Meta account the brand already reads: Meta is connected even
      // while the account list is still loading or failed.
      meta: granted.meta || adAccountId != null || Boolean(read?.meta),
      google_ads: granted.google_ads || Boolean(read?.google_ads),
      tiktok_ads: granted.tiktok_ads || Boolean(read?.tiktok_ads),
    };
  }, [adAccounts.data, adAccountId, platformMetrics]);

  // Each row's headline figure, from the ONE function the portfolio hero uses too
  // (portfolioFigure.ts): the live 7 complete days first, the last cycle's window only when
  // the live read cannot see the portfolio — and then dated.
  const { figures: windows, pending: figuresPending } = usePortfolioFigures({
    brandId,
    adAccountId,
    portfolios,
    series: efficiency.series,
  });
  const readingFigures = efficiency.pending || figuresPending;
  const names = useMemo(
    () => new Map(portfolios.map((portfolio) => [portfolio.id, portfolio.name])),
    [portfolios],
  );

  const spend = accountSpend(windows);
  const spendDelta = spendVsPriorPct(spend);
  // A sum over the portfolios that answered is not the account's spend.
  const complete = efficiency.failed === 0;
  const kinds = useMemo(
    () => resultKinds(portfolios, windows, uiText),
    [portfolios, windows, uiText],
  );
  const autopilot = autopilotSummary(portfolios);
  const book = underManagement(portfolios);
  const dailyTotal = portfolios.reduce(
    (sum, portfolio) => sum + (portfolioPlanPerDay(portfolio) ?? 0),
    0,
  );
  const portfoliosWithDecisions = portfolios.filter(
    (portfolio) => pendingWorkCount(portfolio) > 0,
  ).length;
  const window = windowLabel(latestCycle(windows), undefined, uiLocale);

  const read = accountRead.data?.read ?? null;
  // The stored read is a nightly snapshot, so the state baked into it is last night's. Apply
  // what has been approved SINCE, against the very ceilings that read was composed under.
  const shown = useMemo(() => {
    if (!read) return null;
    const maps = approvalMaps.data;
    if (!maps) return read;
    const defaults = read.ceiling_defaults as never;
    return {
      ...read,
      candidates: applyApprovals(read.candidates, { ...maps, defaults }),
      guards: applyApprovals(read.guards, { ...maps, defaults }),
    };
  }, [read, approvalMaps.data]);
  const cardActions = useMemo(() => cardActionsOf(shown?.candidates ?? []), [shown]);

  const jainaEntries = useMemo(() => {
    let worst: { name: string; pct: number } | null = null;
    let silent: string | null = null;
    for (const portfolio of portfolios) {
      const row = windows.get(portfolio.id);
      if (!row) continue;
      if (row.vsTargetPct != null && row.vsTargetPct > 0 && (!worst || row.vsTargetPct > worst.pct))
        worst = { name: portfolio.name, pct: row.vsTargetPct };
      if (silent == null && row.spend > 0 && row.results === 0) silent = portfolio.name;
    }
    return jainaTabEntryPrompts(
      platformTab,
      {
        accountLabel: adAccountId,
        portfolios: portfolios.map((portfolio) => ({
          name: portfolio.name,
          objective: portfolio.objective,
        })),
        worstOverTarget: worst?.name ?? null,
        noResults: silent,
      },
      uiText,
    );
  }, [platformTab, portfolios, windows, adAccountId, uiText]);
  // "All" spans every platform, so its questions carry none; a platform's tab carries its own.
  const jainaPlatform = platformTab === 'all' ? null : platformTab;
  // An unconnected tab is its empty state and nothing else: a question that deep-links to a
  // TikTok Ads prompt implies ads data the account does not have.
  const tabConnected = platformTab === 'all' || connected[platformTab];
  const jainaBand = !tabConnected ? null : (
    <div className="rounded-lg bg-primary/5 px-3 py-2">
      <JainaEntryChips
        entries={jainaEntries}
        frame={false}
        label={uiText('ask_jaina_0d70d16')}
        platform={jainaPlatform}
      />
    </div>
  );

  // Every brand gets the four tabs: a missing Google or TikTok tab reads as "we don't do
  // Google", where a tab that says Connect reads as "you haven't connected it yet".
  const tabs = chromeInShell ? null : (
    <PlatformTabs connected={connected} onChange={setPlatform} value={platformTab} />
  );
  if (!rendersManagedOverview(platformTab)) {
    const platformBody = (
      <>
        {jainaBand}
        <PlatformTab brandId={brandId} metrics={platformMetrics} platform={platformTab}>
          {platformTab === 'google_ads' && tabConnected ? (
            <PlatformPortfolioSections
              brandId={brandId}
              onCreatePortfolio={onCreatePortfolio}
              onOpenActions={onOpenActions}
              onOpenActivity={onOpenActivity}
              onPrefetchPortfolio={onPrefetchPortfolio}
              onSelectPortfolio={onSelectPortfolio}
              platform={platformTab}
            />
          ) : null}
        </PlatformTab>
      </>
    );
    return (
      <div className="space-y-3" data-platform-tab={platformTab} data-testid="optimizer-overview">
        {tabs}
        {platformTab === 'google_ads' && tabConnected ? (
          <GoogleBoardSwitch
            asks={jainaEntries}
            brandId={brandId}
            onCreatePortfolio={onCreatePortfolio}
            onOpenActions={onOpenActions}
            onOpenActivity={onOpenActivity}
            onSelectPortfolio={onSelectPortfolio}
            today={platformBody}
          />
        ) : (
          platformBody
        )}
      </div>
    );
  }

  // "All" reads the producer; "Meta" is today's O1 whatever the producer says.
  const allFrame = platformTab === 'all' ? platformMetrics : null;
  const multiplatform = allFrame?.status === 'ready' ? allFrame.metrics : null;
  // While the producer reads, its blocks are held open at their own size (OverviewSkeletons):
  // inserting them when the read lands pushed the portfolio rows down the page.
  const producerLoading = allFrame?.status === 'loading';
  const connectedCount = Object.values(connected).filter(Boolean).length;

  const managedBody = (
    <>
      {allFrame?.status === 'error' ? (
        <p
          className="px-1 text-muted-foreground text-xs"
          data-testid="multiplatform-error"
          role="status"
        >
          {uiText.rich('sentence_d4314e2d640c', { v0: allFrame.message })}
        </p>
      ) : null}

      {/* 1 — the sentence. Every figure in it is one of the tiles below, said in a row. */}
      <section className="space-y-1.5 px-1" data-testid="overview-hero">
        {multiplatform ? (
          <AllPlatformsHeadline metrics={multiplatform} pendingCount={pendingCount} />
        ) : producerLoading ? (
          <HeadlineSkeleton
            label={uiText('reading_the_account_across_platforms_af2a3ba')}
            platforms={connectedCount}
          />
        ) : efficiency.failed > 0 && !efficiency.pending ? (
          <p
            className={`${typeScale.headline} text-muted-foreground`}
            data-incomplete="true"
            data-testid="overview-headline"
          >
            {uiText.rich('sentence_47d46ed27997', {
              count: efficiency.failed,
              retry: () => (
                <button
                  className="text-primary-ink underline-offset-2 hover:underline"
                  data-testid="overview-retry"
                  onClick={efficiency.retryFailed}
                  type="button"
                >
                  {uiText('retry_942087c')}
                </button>
              ),
            })}
          </p>
        ) : spend && !readingFigures ? (
          <HeadlineSentence
            segments={accountHeadlineSegments(
              {
                spends: [
                  {
                    text: formatCurrency(spend.spend, currency, uiLocale),
                    figure: figureProps('overview.spend', spend.spend, currency, 'd7'),
                  },
                ],
                span: uiText('overviewDaySpan', { count: WINDOW_DAYS }),
                decisions: pendingCount,
              },
              uiLocale,
              uiText,
            )}
          />
        ) : (
          <p
            className={`${typeScale.headline} text-muted-foreground`}
            data-pending={readingFigures ? 'true' : undefined}
            data-testid="overview-headline"
          >
            {readingFigures
              ? uiText('reading_the_account_s_last_7_days_998f327')
              : uiText('template_211e5613fd6d', {
                  v0: capitalise(decisionsLabel(pendingCount, uiText)),
                })}
          </p>
        )}
        {/* 2 — the meta line: the window the figures cover, what they cover, and when the read
         *  was taken, with the way to ask for another as a text link. */}
        <div
          className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground"
          data-testid="overview-subline"
        >
          {multiplatform ? (
            <AllPlatformsSubline metrics={multiplatform} pausedPortfolios={pausedMeta} />
          ) : producerLoading ? (
            <SublineFactsSkeleton platforms={connectedCount} />
          ) : window ? (
            <span data-testid="overview-window">{window}</span>
          ) : null}
          {multiplatform || producerLoading || window ? <span aria-hidden="true">·</span> : null}
          <span data-testid="book-line">
            {uiText('portfolio_count', { count: portfolios.length })} ·{' '}
            {uiText('adset_count', { count: book.managed })}
            {book.gone > 0 ? uiText('template_de46bef41bdb', { v0: book.gone }) : null}
          </span>
          {accountRead.data ? (
            <>
              <span aria-hidden="true">·</span>
              <AccountReadFreshness
                error={requestRead.error instanceof Error ? requestRead.error.message : null}
                onRequest={() => requestRead.mutate()}
                readyAt={accountRead.data.ready_at}
                refresh={accountRead.data.refresh}
                requesting={requestRead.isPending}
                utcDay={accountRead.data.utc_day}
              />
            </>
          ) : accountRead.isLoading ? (
            <>
              <span aria-hidden="true">·</span>
              <AccountReadFreshnessSkeleton />
            </>
          ) : null}
        </div>
      </section>

      {/* 3 — the band that asks Jaina, with the questions of the tab a person is on. */}
      {jainaBand}

      {/* 4 — the editorial row: spend as the hero, then each result kind with its cost, the
       *  decisions waiting and autopilot — no boxes, a hairline between cells. Colour goes only
       *  to a cost that moved against last week, and to the decisions that ask for a person. */}
      {multiplatform ? (
        <AllPlatformsTiles
          metrics={multiplatform}
          onOpenActions={onOpenActions}
          pendingCount={pendingCount}
        />
      ) : producerLoading ? (
        <>
          <OverviewTilesSkeleton
            cells={5}
            platforms={connectedCount}
            withAction={pendingCount > 0}
          />
          {connectedCount >= 2 ? (
            <PlatformComparisonSkeleton
              hidden={readComparisonHidden()}
              platforms={connectedCount}
            />
          ) : null}
        </>
      ) : (
        <KpiRow testId="account-tiles">
          <KpiTile
            emphasis="hero"
            figure={figureProps('tiles.spend', spend?.spend ?? null, currency, 'd7')}
            label={uiText('template_1507d20c1b93', { v0: WINDOW_DAYS })}
            state={complete && spend ? spendState(spend.spend / WINDOW_DAYS, dailyTotal) : 'none'}
            sub={
              !complete ? (
                uiText('overviewPlanSpend', {
                  incomplete: 'yes',
                  amount: formatCurrency(dailyTotal, currency, uiLocale),
                })
              ) : spend ? (
                <>
                  {uiText.rich('sentence_bb014a412db3', {
                    v0: () =>
                      spendDelta != null ? (
                        <>
                          {uiText.rich('sentence_bb66b1a3757b', {
                            v0: () => (
                              <KpiDelta
                                better="neutral"
                                pct={spendDelta}
                                testId="spend-prior-delta"
                                title={uiText('template_5b033c9787e6', {
                                  v0: formatCurrency(spend.priorSpend, currency, uiLocale),
                                })}
                              />
                            ),
                          })}
                        </>
                      ) : null,
                    v1: formatCurrency(spend.spend / WINDOW_DAYS, currency, uiLocale),
                    v2: formatCurrency(dailyTotal, currency, uiLocale),
                  })}
                </>
              ) : (
                uiText('overviewPlanSpend', {
                  incomplete: 'no',
                  amount: formatCurrency(dailyTotal, currency, uiLocale),
                })
              )
            }
            testId="tile-spend"
            value={complete && spend ? formatCurrency(spend.spend, currency, uiLocale) : '—'}
            variant="inline"
          />
          {kinds.slice(0, MAX_KIND_TILES).map((kind) => (
            <KpiTile
              figure={figureProps(`tiles.kind.${kind.kind}`, kind.results, null, 'd7', 'count')}
              key={kind.kind}
              label={capitalise(kind.words.many)}
              state={kind.state}
              sub={
                <>
                  {kindTileSub(kind, currency, uiText, uiLocale)}
                  {targetSide(kind.vsTargetPct) !== 'none' && kind.costPerResult != null
                    ? ' · '
                    : null}
                  <KindTargetDistance kind={kind} />
                  {kind.vsPriorPct != null && kind.priorCostPerResult != null ? ' · ' : null}
                  <KindPriorDelta currency={currency} kind={kind} />
                </>
              }
              testId={`tile-kind-${kind.kind}`}
              value={kind.results.toLocaleString(intlNumberLocale(uiLocale))}
              variant="inline"
            />
          ))}
          <KpiTile
            action={
              pendingCount > 0 ? (
                <button
                  className="hit-area font-semibold text-primary-ink text-xs hover:underline"
                  onClick={onOpenActions}
                  type="button"
                >
                  {uiText('review_ab7681e')}
                </button>
              ) : null
            }
            emphasis={pendingCount > 0 ? 'decision' : undefined}
            figure={figureProps('tiles.decisions-waiting', pendingCount, null, 'none', 'count')}
            label={uiText('decisions_cfa6a08')}
            sub={uiText('overviewDecisionPortfolios', {
              count: pendingCount > 0 ? portfoliosWithDecisions : 0,
            })}
            testId="tile-decisions"
            value={pendingCount.toLocaleString(intlNumberLocale(uiLocale))}
            variant="inline"
          />
          <KpiTile
            figure={figureProps('tiles.on-autopilot', autopilot.autopilot, null, 'none', 'count')}
            label={uiText('autopilot_0c62cfc')}
            state={autopilot.paused > 0 ? 'warn' : 'none'}
            sub={autopilotTileSub(autopilot, uiText, uiLocale)}
            testId="tile-autopilot"
            value={String(autopilot.autopilot)}
            valueSuffix={`/${autopilot.total}`}
            variant="inline"
          />
        </KpiRow>
      )}

      {/* 4b — the platforms side by side (MP3): optional, hidden per viewer. */}
      {multiplatform ? <PlatformComparisonRow metrics={multiplatform} /> : null}

      {/* 5 — the recommendation cards, in impact order, the lead marked. */}
      {shown ? (
        <Recommendations
          candidates={[...shown.candidates, ...shown.guards]}
          cardActions={cardActions}
          currency={shown.currency ?? currency ?? null}
          dailySpend={shown.scale_per_day ?? dailyTotal}
          onOpenPortfolio={onSelectPortfolio}
          platform={OPTIMIZER_MANAGED_PLATFORM}
          portfolioNames={names}
        />
      ) : accountRead.isLoading ? (
        <RecommendationsSkeleton />
      ) : null}

      <OverviewLinks onOpenActions={onOpenActions} onOpenActivity={onOpenActivity} />

      {/* 6 — the portfolios, one line each, sortable by distance to target. Held back until
       *  the account read and the cycles have landed: the cards above open to as many as four
       *  (no placeholder can know how many) and the cycles re-sort the rows, so rows painted
       *  earlier were pushed and reordered on every load (768 CLS 0.065 + 2 × 0.019). Arriving
       *  last, at the bottom, they move nothing. */}
      {accountRead.isLoading || readingFigures ? null : (
        <PortfolioRows
          empty={
            <p className="text-xs text-muted-foreground">{uiText('no_portfolios_yet_1fd0b5f')}</p>
          }
          onPrefetchPortfolio={onPrefetchPortfolio}
          onSelectPortfolio={onSelectPortfolio}
          pacingById={pacingById}
          portfolios={portfolios}
          rowCurrency={(portfolio) => portfolioCurrency(portfolio, currency)}
          rowPlatforms={(portfolio) =>
            memberPlatforms(memberStates.get(portfolio.id), OPTIMIZER_MANAGED_PLATFORM)
          }
          windows={windows}
        />
      )}
    </>
  );

  return (
    <div className="space-y-3" data-platform-tab={platformTab} data-testid="optimizer-overview">
      {tabs}
      {chromeInShell ? null : (
        <div className="flex flex-wrap items-center justify-end gap-2 px-1">
          {pendingCount > 0 ? (
            <Button
              className="h-7 gap-1.5 px-2 text-xs"
              onClick={onOpenActions}
              size="sm"
              type="button"
              variant="secondary"
            >
              {uiText.rich('sentence_21f8da9b3ff1', {
                v0: pendingCount,
                v1: () => <ArrowRight aria-hidden="true" className="size-3.5" />,
              })}
            </Button>
          ) : null}
          {/* The weekly report is a Jaina answer, not a page: the link opens Jaina with the
           *  prepared ask for this account, the way the band's questions do. */}
          {adAccountId ? (
            <a
              className={cn(
                buttonVariants({ size: 'sm', variant: 'outline' }),
                'h-7 gap-1.5 px-2 text-xs',
              )}
              data-testid="overview-weekly-report"
              href={jainaPromptHref(jainaWeeklyReportPrompt(adAccountId))}
            >
              <FileText aria-hidden="true" className="size-3.5" />
              {uiText('weekly_report_53f750c')}
            </a>
          ) : null}
          <Button
            className="h-7 gap-1.5 px-2 text-xs"
            onClick={onCreatePortfolio}
            size="sm"
            type="button"
          >
            <Plus aria-hidden="true" className="size-3.5" />
            {uiText('new_portfolio_2ea4a33')}
          </Button>
        </div>
      )}

      {platformTab === 'meta' && tabConnected ? (
        <BoardSwitch
          asks={jainaEntries}
          base={{
            brandId,
            platform: 'meta',
            adAccountId,
            currency: currency ?? null,
            portfolios,
            onOpenActions,
            onOpenActivity,
            onSelectPortfolio,
            onCreatePortfolio,
          }}
          today={managedBody}
        />
      ) : (
        managedBody
      )}
    </div>
  );
}

/** The recommendation cards under their heading, as every tab with cards shows them. */
function Recommendations(props: ComponentProps<typeof AccountRead>) {
  const uiText = useTranslations('scale');
  return (
    <section className="space-y-2" data-testid="overview-recommendations">
      <h2
        className={`${typeScale.label} flex items-center gap-1.5 px-1 font-semibold text-muted-foreground`}
      >
        <Sparkles aria-hidden="true" className="size-3.5 text-primary-ink" />
        {uiText('what_jaina_recommends_865694a')}
      </h2>
      <AccountRead {...props} />
    </section>
  );
}

/** Where the cards' decisions go next: the Actions queue to approve them, Activity to see what
 *  was written. */
function OverviewLinks({
  onOpenActions,
  onOpenActivity,
}: {
  onOpenActions: () => void;
  onOpenActivity: () => void;
}) {
  const uiText = useTranslations('scale');
  const link =
    'hit-area inline-flex items-center gap-1 font-semibold text-primary-ink hover:underline';
  return (
    <nav
      aria-label={uiText('optimizer_views_dc2cfe3')}
      className="flex flex-wrap items-center gap-x-4 gap-y-1 px-1 text-xs"
      data-testid="overview-links"
    >
      <button
        className={link}
        data-testid="overview-link-actions"
        onClick={onOpenActions}
        type="button"
      >
        {uiText('review_in_actions_74ef371')}
        <ArrowRight aria-hidden="true" className="size-3.5" />
      </button>
      <button
        className={link}
        data-testid="overview-link-activity"
        onClick={onOpenActivity}
        type="button"
      >
        {uiText('activity_38da150')}
        <ArrowRight aria-hidden="true" className="size-3.5" />
      </button>
    </nav>
  );
}

/** The portfolios, one line each, sortable by distance to target, as every tab with portfolios
 *  lists them. */
function PortfolioRows({
  portfolios,
  windows,
  pacingById,
  rowPlatforms,
  rowCurrency,
  onSelectPortfolio,
  onPrefetchPortfolio,
  empty,
}: {
  portfolios: readonly PortfolioListItem[];
  windows: ReadonlyMap<string, PortfolioWindow>;
  pacingById: ReadonlyMap<string, CycleRunPacing | null>;
  rowPlatforms: (portfolio: PortfolioListItem) => AdPlatform[];
  rowCurrency: (portfolio: PortfolioListItem) => string | null | undefined;
  onSelectPortfolio: (portfolioId: string) => void;
  onPrefetchPortfolio?: (portfolioId: string) => void;
  /** What the section says when there is no portfolio to list. */
  empty: ReactNode;
}) {
  const uiText = useTranslations('scale');
  const [sortKey, setSortKey] = useState<RowSortKey>('distance');
  const [sortDir, setSortDir] = useState<RowSortDir>('asc');
  const sorted = sortPortfolioRows(portfolios, windows, sortKey, sortDir);
  return (
    <section className="space-y-2" data-testid="portfolio-rows">
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <p className={`${typeScale.label} font-semibold text-muted-foreground`}>
          {uiText('portfolios_e8af9d8')}
        </p>
        {sorted.length === 0 ? null : (
          // On touch the direction button's 44px hit area would reach the last sort chip.
          <div className="flex items-center gap-1.5 pointer-coarse:gap-[12px]">
            <ToggleGroup
              aria-label={uiText('sort_portfolios_by_703463b')}
              className="flex-wrap"
              onValueChange={(value) => {
                if (value) setSortKey(value as RowSortKey);
              }}
              size="sm"
              type="single"
              value={sortKey}
              variant="outline"
            >
              <ToggleGroupItem className="h-7 px-2 text-xs" value="distance">
                {uiText('distance_to_target_e5a5f0f')}
              </ToggleGroupItem>
              <ToggleGroupItem className="h-7 px-2 text-xs" value="name">
                {uiText('name_dcd1d52')}
              </ToggleGroupItem>
              <ToggleGroupItem className="h-7 px-2 text-xs" value="daily">
                {uiText('budget_1c6225e')}
              </ToggleGroupItem>
              <ToggleGroupItem className="h-7 px-2 text-xs" value="pending">
                {uiText('pending_331551b')}
              </ToggleGroupItem>
            </ToggleGroup>
            <Button
              aria-label={
                sortDir === 'asc' ? uiText('ascending_7718459') : uiText('descending_79479a6')
              }
              className="size-7 p-0"
              onClick={() => setSortDir((current) => (current === 'asc' ? 'desc' : 'asc'))}
              size="sm"
              type="button"
              variant="ghost"
            >
              {sortDir === 'asc' ? (
                <ArrowUp aria-hidden="true" className="size-3.5" />
              ) : (
                <ArrowDown aria-hidden="true" className="size-3.5" />
              )}
            </Button>
          </div>
        )}
      </div>
      <div className="space-y-1.5">
        {sorted.map((portfolio) => (
          <PortfolioRowCard
            currency={rowCurrency(portfolio)}
            key={portfolio.id}
            onPrefetch={onPrefetchPortfolio ? () => onPrefetchPortfolio(portfolio.id) : undefined}
            onSelect={() => onSelectPortfolio(portfolio.id)}
            pacing={pacingById.get(portfolio.id) ?? null}
            platforms={rowPlatforms(portfolio)}
            portfolio={portfolio}
            window={windows.get(portfolio.id) ?? null}
          />
        ))}
        {sorted.length === 0 ? empty : null}
      </div>
    </section>
  );
}

/** The one currency a set of codes agrees on, or null when they carry none or several. */
function oneCurrency(codes: readonly (string | null | undefined)[]): string | null {
  const distinct = new Set(codes.filter(Boolean));
  return distinct.size === 1 ? ([...distinct][0] ?? null) : null;
}

/**
 * The Google tab's board: the brand's Google portfolios, whichever ad account the page has
 * selected (the Google tab's rows read the same list), in the granted Google account's currency.
 * Today's tab for Google is `today`, rendered as it was.
 */
function GoogleBoardSwitch({
  brandId,
  asks,
  today,
  onOpenActions,
  onOpenActivity,
  onSelectPortfolio,
  onCreatePortfolio,
}: {
  brandId: string;
  asks: readonly JainaEntry[];
  today: ReactNode;
  onOpenActions: () => void;
  onOpenActivity: () => void;
  onSelectPortfolio: (portfolioId: string) => void;
  onCreatePortfolio: () => void;
}) {
  const portfoliosQuery = useOptimizerPlatformPortfolios(brandId, 'google_ads');
  const portfolios = portfoliosQuery.data;
  const accounts = useOptimizerAdAccounts(brandId).data;
  const currency =
    accountsOn(accounts, 'google_ads')[0]?.currency ??
    oneCurrency(portfolios.map((portfolio) => portfolio.currency));
  return (
    <BoardSwitch
      asks={asks}
      base={{
        brandId,
        platform: 'google_ads',
        adAccountId: null,
        currency,
        portfolios,
        onOpenActions,
        onOpenActivity,
        onSelectPortfolio,
        onCreatePortfolio,
      }}
      pending={portfoliosQuery.isPending}
      today={today}
    />
  );
}

/**
 * A platform tab's Optimizer half, under the platform's read: its pending cards with their
 * controls (optimizer_get_platform_cards), the links to Actions and Activity, and its portfolio
 * rows — every one of the brand's portfolios on the platform, not only those of the selected ad
 * account. A failed card read says so; it never reads as "nothing to decide".
 */
function PlatformPortfolioSections({
  brandId,
  platform,
  onOpenActions,
  onOpenActivity,
  onSelectPortfolio,
  onCreatePortfolio,
  onPrefetchPortfolio,
}: {
  brandId: string;
  platform: Exclude<AdPlatform, 'meta'>;
  onOpenActions: () => void;
  onOpenActivity: () => void;
  onSelectPortfolio: (portfolioId: string) => void;
  onCreatePortfolio: () => void;
  onPrefetchPortfolio?: (portfolioId: string) => void;
}) {
  const uiLocale = useLocale();
  const uiText = useTranslations('scale');
  const portfoliosQuery = useOptimizerPlatformPortfolios(brandId, platform);
  const portfolios = portfoliosQuery.data;
  const cards = useOptimizerPlatformCards(brandId, platform);
  const accounts = useOptimizerAdAccounts(brandId).data;
  const portfolioIds = useMemo(() => portfolios.map((portfolio) => portfolio.id), [portfolios]);
  const efficiency = useOptimizerPortfolioEfficiency(portfolioIds);
  const pacingById = useOptimizerPortfolioPacing(portfolios);
  // A row's figure and currency come from its metrics read: the efficiency series sums Meta
  // ad-set snapshots, which a Google portfolio never writes ("no cycle yet" beside 218 leads),
  // and a mixed one's would price its Meta half as the whole. The figure is the ONE function the
  // portfolio hero prints (portfolioFigure.ts): the stored read, dated "as of", never live.
  const metricsById = usePortfolioMemberStates(portfolioIds);
  const metricsOf = (portfolio: PortfolioListItem) => {
    const state = metricsById.get(portfolio.id);
    return state?.status === 'ready' ? state.metrics : null;
  };
  const windows = new Map<string, PortfolioFigure>();
  portfolios.forEach((portfolio, index) => {
    const figure = portfolioFigureFromReads(
      {
        portfolio,
        snapshots: null,
        readAt: null,
        memberIds: null,
        series: efficiency.series[index] ?? [],
        metrics: metricsOf(portfolio),
      },
      uiLocale,
      uiText,
    );
    if (figure) windows.set(portfolio.id, figure);
  });
  const names = useMemo(
    () => new Map(portfolios.map((portfolio) => [portfolio.id, portfolio.name])),
    [portfolios],
  );
  const cardActions = useMemo(
    () => cardActionsOf(cards.status === 'ready' ? cards.cards : []),
    [cards],
  );
  const name = PLATFORM_NAMES[platform];
  // A row's figures are in its portfolio's currency (a Google account's asset row carries
  // none); the cards, spread over the platform's portfolios, in theirs when they share one.
  const rowCurrency = (portfolio: PortfolioListItem) =>
    portfolio.currency ??
    metricsOf(portfolio)?.currency ??
    accounts.find(
      (account) =>
        portfolio.ad_account_id != null &&
        bareAccountId(account.account_id) === bareAccountId(portfolio.ad_account_id),
    )?.currency ??
    null;
  const dailyTotal = portfolios.reduce(
    (sum, portfolio) => sum + (portfolioPlanPerDay(portfolio) ?? 0),
    0,
  );

  // One paint once every read below has settled: a skeleton that collapses to nothing, or
  // rows that land before the cards, pushed what was already on screen (CLS 0.25 at 375).
  const metricsPending = portfolioIds.some((id) => metricsById.get(id)?.status === 'loading');
  if (
    cards.status === 'loading' ||
    portfoliosQuery.isPending ||
    efficiency.pending ||
    metricsPending
  )
    return null;

  return (
    <>
      {cards.status === 'error' ? (
        <p
          className="px-1 text-muted-foreground text-xs"
          data-testid="platform-cards-error"
          role="status"
        >
          {uiText.rich('sentence_0f21c6664557', { v0: name })}
        </p>
      ) : cards.status === 'ready' && cards.cards.length > 0 ? (
        <Recommendations
          candidates={cards.cards}
          cardActions={cardActions}
          currency={oneCurrency(portfolios.map(rowCurrency))}
          dailySpend={dailyTotal}
          onOpenPortfolio={onSelectPortfolio}
          platform={platform}
          portfolioNames={names}
        />
      ) : null}

      <OverviewLinks onOpenActions={onOpenActions} onOpenActivity={onOpenActivity} />

      <PortfolioRows
        empty={
          <p className="text-xs text-muted-foreground" data-testid="platform-portfolios-empty">
            {uiText.rich('sentence_bf00dc992a72', {
              v0: name,
              v1: () => (
                <button
                  className="text-primary-ink hover:underline"
                  onClick={onCreatePortfolio}
                  type="button"
                >
                  {uiText('create_a_portfolio_2283fad')}
                </button>
              ),
            })}
          </p>
        }
        onPrefetchPortfolio={onPrefetchPortfolio}
        onSelectPortfolio={onSelectPortfolio}
        pacingById={pacingById}
        portfolios={portfolios}
        rowCurrency={rowCurrency}
        rowPlatforms={(portfolio) => portfolio.platforms}
        windows={windows}
      />

      {platform === 'google_ads' ? (
        <GoogleRecentChanges brandId={brandId} onOpenActivity={onOpenActivity} />
      ) : null}
    </>
  );
}

/** A platform's own tab: its rows of the producer first, then what only that platform's
 *  edge read holds (Google's campaign types, TikTok's snapshots). Before the producer is
 *  deployed, the tab says so and shows today's screen for that platform. TikTok's advertiser
 *  is known only from the producer, so without it the TikTok tab stays "not connected". */
function PlatformTab({
  brandId,
  metrics,
  platform,
  children,
}: {
  brandId: string;
  metrics: AccountPlatformMetricsState;
  platform: Exclude<AdPlatform, 'meta'>;
  /** The tab's Optimizer half: it paints under the read once the read has settled, so the
   *  read landing above it never pushes it down. */
  children?: ReactNode;
}) {
  // When Google shows no ad anywhere in the account, that leads the tab — before any figure,
  // every one of which assumes the account serves. The same cards read the sections below hold
  // (one query); nothing renders while they load or when the account serves.
  const uiText = useTranslations('scale');
  const cards = useOptimizerPlatformCards(brandId, platform);
  const status =
    platform === 'google_ads' && cards.status === 'ready' ? (
      <GoogleDeliveryStatus cards={cards.cards} />
    ) : null;
  const withStatus = (body: ReactNode) => (
    <>
      {status}
      {body}
    </>
  );
  // One window on the tab: the producer's when it answered, nothing while it is answering, else
  // the same 7 complete days ending yesterday the producer would read.
  const window =
    metrics.status === 'ready'
      ? { since: metrics.metrics.window.since, until: metrics.metrics.window.until }
      : metrics.status === 'loading'
        ? ('pending' as const)
        : null;
  const fallback =
    platform === 'google_ads' ? (
      <GoogleAdsTab brandId={brandId} window={window}>
        {metrics.status === 'loading' ? null : children}
      </GoogleAdsTab>
    ) : (
      <TikTokAdsTab advertiserId={null} brandId={brandId} />
    );
  if (metrics.status === 'unavailable') {
    return withStatus(
      <>
        <MultiPlatformUnavailable
          detail={platform === 'google_ads' ? uiText('overviewGoogleOwnReadBelow') : undefined}
        />
        {fallback}
      </>,
    );
  }
  const row = metrics.status === 'ready' ? platformTotals(metrics.metrics, platform) : null;
  if (metrics.status === 'ready' && row?.connected) {
    // Google connected but not yet read by the Optimizer: Google's own read leads in full,
    // under a note that says what it is.
    const googleUnread = platform === 'google_ads' && row.spend == null;
    return withStatus(
      <>
        <PlatformMetricsSection
          liveBelow={googleUnread}
          metrics={metrics.metrics}
          platform={platform}
        />
        {platform === 'google_ads' ? (
          <GoogleAdsTab
            brandId={brandId}
            mode={googleUnread ? 'full' : 'breakdown'}
            readingNote={false}
            window={window}
          >
            {children}
          </GoogleAdsTab>
        ) : (
          <TikTokAdsTab advertiserId={row.accounts[0]?.account_id ?? null} brandId={brandId} />
        )}
      </>,
    );
  }
  if (metrics.status === 'error') {
    return withStatus(
      <>
        <p
          className="px-1 text-muted-foreground text-xs"
          data-testid="multiplatform-error"
          role="status"
        >
          {metrics.message}
        </p>
        {fallback}
      </>,
    );
  }
  return withStatus(fallback);
}
