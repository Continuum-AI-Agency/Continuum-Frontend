'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useUiErrorMessage } from '@/i18n/errors';
import { localizeOptimizationMetricDefinition } from '@/lib/paid-media/optimizationMetricPresentation';
import { createOptimizerDisplayTranslate } from '@/lib/paid-media/optimizerTranslator';

// The full-screen Portfolio detail — the optimizer's command center for ONE
// portfolio. It composes the whole viz language against real reads: the hero CPA
// timeline with its projection + action pins, the confidence radar, the pacing
// gauge, the objective-aware conversion funnel, the reallocation flow, the
// audience × angle heatmap, per-ad-set CPA confidence intervals, and an ad-set
// drill-in that charts each creative (with hover cards) plus its ROAS
// profitability. Every panel degrades to its own empty state, so a portfolio with
// thin data still reads as one coherent instrument rather than blank space.
//
// Each ad-set row also expands in place to its own ads and their kill/scale/
// iterate verdicts, so the creative call sits next to the budget move being made
// on that ad set. The expansion is one ad set at a time — the ad-level read is
// lazy and a portfolio can hold dozens of ad sets.

import {
  ADHOC_IMPLEMENT_REFUSAL_COPY,
  type AdhocSuggestionCategory,
  adhocHandoffRowKey,
  getOptimizationMetricDefinition,
  type OptimizationObjective,
  type PortfolioLevel,
  type PortfolioListItem,
} from '@continuum/contracts';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { InsightDataTable } from '@/components/dashboard/datatable/InsightDataTable';
import { ArrowLeft, ChartLine, RefreshCw } from '@/components/icons';
import { DataState } from '@/components/shared/state/DataState';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { jainaPromptHref } from '@/lib/jaina/deepLink';
import { cn } from '@/lib/utils';
import { AdSetTimeline } from '../charts/AdSetTimeline';
import { AdsetActionMenu } from '../charts/AdsetActionMenu';
import { AdsetAngleStanding } from '../charts/AdsetAngleStanding';
import { buildAdsetAngleStanding } from '../charts/angleStanding';
import { ChartError, ChartSkeleton } from '../charts/ChartStates';
import { ConversionVolumeBadge } from '../charts/ConversionVolumeBadge';
import { ConversionVolumePanel } from '../charts/ConversionVolumePanel';
import { CpaHeroTimeline } from '../charts/CpaHeroTimeline';
import { splitReallocation } from '../charts/chartData';
import { maxCiUpperBound } from '../charts/chartScale';
import { chartStatus, combinedChartStatus } from '../charts/chartStatus';
import { FlightPacing } from '../charts/FlightPacing';
import { buildFlightPacing } from '../charts/flightPacingModel';
import { ReallocationFlow } from '../charts/ReallocationFlow';
import { ReallocationStory } from '../charts/ReallocationStory';
import { RoasProfitLine } from '../charts/RoasProfitLine';
import { defaultStoryLookback } from '../charts/reallocationStoryModel';
import { StepFunnel } from '../charts/StepFunnel';
import {
  adSetRoasSeries,
  bindTimelineEvents,
  sumFunnelRange,
  sumFunnelWindow,
} from '../charts/vizData';
import { DateRangeControl } from '../components/DateRangeControl';
import { TEXT_DISCLOSURE } from '../components/disclosure';
import { costCiLegend, kpiColumns } from '../kpiColumns';
import { itemWritable } from '../platformWrites';
import { portfolioCurrency } from '../portfolioCurrency';
import { applyModeExplainer, firstCycleState, parseReport, pendingWorkCount } from '../reportModel';
import {
  DEFAULT_CPA_SERIES_LIMIT,
  useAdAccountCurrency,
  useCurrentMoves,
  useHeroBriefWatch,
  useOptimizerAccountSnapshots,
  useOptimizerAdAngles,
  useOptimizerAdDailyTrends,
  useOptimizerAdsetAds,
  useOptimizerAdsetCreativeWinrates,
  useOptimizerAudienceProposals,
  useOptimizerBackfillAdsetNames,
  useOptimizerCpaSeries,
  useOptimizerEnrolledAdsets,
  useOptimizerFirstRunPoll,
  useOptimizerMutations,
  useOptimizerPerformance,
  useOptimizerTimelineEvents,
} from '../useOptimizerData';
import type { OptimizerAdMetric, WorkspaceSection } from '../useOptimizerUrlState';
import { AdsetCreativeVerdicts } from './AdsetCreativeVerdicts';
import { ApplyReallocationDialog } from './ApplyReallocationDialog';
import { resultWords } from './account/overviewModel';
import { carriedRecommendation, portfolioSpecsFrom } from './audienceCardModel';
import { AskedProposalPanel } from './detail/AskedProposalPanel';
import { adsetTableRows } from './detail/adsetTableRows';
import { askedRecommendationIds, buildAskedForRows } from './detail/askedForModel';
import { ByPlatform } from './detail/ByPlatform';
import { buildBeforeAfter } from './detail/beforeAfterModel';
import { DailyReadList } from './detail/DailyReadList';
import type { DailyReadRow } from './detail/dailyReadModel';
import { buildDailyRead } from './detail/dailyReadModel';
import { GooglePortfolioCampaigns } from './detail/google/GooglePortfolioCampaigns';
import { buildPortfolioHeadline } from './detail/headlineModel';
import { buildHeroHeader, type HeroSetting } from './detail/heroHeaderModel';
import {
  buildHeroView,
  crossPlatformRead,
  type HeroCta,
  heroMetricsWindow,
} from './detail/heroModel';
import { PortfolioHeaderBar } from './detail/PortfolioHeaderLine';
import { PortfolioHero } from './detail/PortfolioHero';
import {
  DEFAULT_RANGE,
  type RangeSpec,
  resolveRange,
  serializeRange,
  todayIso,
} from './detail/rangeModel';
import { buildRecap } from './detail/recapModel';
import { SuggestionAsk } from './detail/SuggestionAsk';
import { useAdhocSuggestionMutations, useAdhocSuggestions } from './detail/useAdhocSuggestions';
import { usePortfolioMetrics } from './detail/usePortfolioMetrics';
import { vsTargetColumn } from './detail/vsTargetColumn';
import { GoalPanel } from './goal/GoalPanel';
import { readPortfolioGoal } from './goal/goalReadModel';
import {
  OptimizerActionsPortfolioGroup,
  useAudienceCardActions,
} from './OptimizerActionsPortfolioGroup';
import { OptimizerPanel } from './OptimizerPanel';
import { OptimizerReadError } from './OptimizerReadError';
import { PortfolioManagePanel } from './PortfolioManagePanel';
import { portfolioPlatforms } from './platforms/platformTabsModel';
import { portfolioFigureFromReads } from './portfolioFigure';
import { portfolioPlanPerDay } from './portfolioPlan';
import { isStale, pacingStaleLine } from './portfolioStaleness';
import { RunOutcomeNotice } from './RunOutcomeNotice';
import { SignalReadinessCard } from './SignalReadinessCard';

type PortfolioDetailWorkspaceProps = {
  portfolio: PortfolioListItem;
  brandId: string;
  adAccountId: string;
  onClose: () => void;
  selectedAdsetId: string | null;
  onSelectAdset: (adsetId: string | null) => void;
  chartMetric: OptimizerAdMetric;
  onMetricChange: (metric: OptimizerAdMetric) => void;
  section: WorkspaceSection;
  onSectionChange: (section: WorkspaceSection) => void;
  /** The dashboard's one reporting range (URL-owned); every panel reads it. */
  range: RangeSpec;
  onRangeChange: (range: RangeSpec) => void;
};

export function PortfolioDetailWorkspace({
  portfolio,
  brandId,
  adAccountId,
  onClose,
  selectedAdsetId,
  onSelectAdset,
  chartMetric,
  onMetricChange,
  section,
  onSectionChange,
  range,
  onRangeChange,
}: PortfolioDetailWorkspaceProps) {
  const formatUiError = useUiErrorMessage();
  const uiLocale = useLocale();

  const uiText = useTranslations('scale');
  const optimizerText = useMemo(() => createOptimizerDisplayTranslate(uiText), [uiText]);
  // Campaign portfolios enroll campaigns: read the matching snapshot scope so the
  // conversion-funnel sum (keyed by the enrolled entity id) resolves. The cycle
  // charts are entity-agnostic (keyed by entity id) and need no level.
  const level = (portfolio.level as PortfolioLevel) ?? 'adset';
  // The portfolio names its own money. A Google portfolio opened beside a selected Meta account
  // printed its hero, tiles and findings bare: the screen handed it the Meta account's code, and
  // a Google customer's asset row carries none (deep test 2026-10-31).
  const accountCurrency = useAdAccountCurrency(brandId, portfolio.ad_account_id ?? adAccountId);
  const currency = portfolioCurrency(portfolio, accountCurrency);
  const performanceQuery = useOptimizerPerformance(portfolio.id);
  const timelineEventsQuery = useOptimizerTimelineEvents(portfolio.id);
  // ONE reporting range for every panel. Presets trail today; 'flight' is the portfolio's
  // own period. Read surfaces that only take d7/d14/d30 get the nearest window.
  const today = todayIso();
  const resolvedRange = resolveRange(range, portfolio, today);
  // One cycle a day: the series has to reach back as far as the range does, plus a few
  // days so event pins on the first shown cycle keep their history. 30 was a hard cap and
  // "30d", "Flight" and any longer custom range all drew the same picture.
  const cpaSeriesQuery = useOptimizerCpaSeries(
    portfolio.id,
    Math.max(DEFAULT_CPA_SERIES_LIMIT, resolvedRange.days + 5),
  );
  const hasFlight = Boolean(portfolio.period_start && portfolio.period_end);
  // The closed angle vocabulary: free-text angles hold ~1 ad per value, so no ad set ever
  // had two of the same to compare.
  const winratesQuery = useOptimizerAdsetCreativeWinrates(
    brandId,
    resolvedRange.lookback,
    'angle_id',
  );
  const enrolledQuery = useOptimizerEnrolledAdsets(portfolio.id);
  const nameById = useMemo(
    () => new Map(enrolledQuery.data.map((row) => [row.adset_id, row.adset_name ?? ''])),
    [enrolledQuery.data],
  );
  const snapshotsQuery = useOptimizerAccountSnapshots(brandId, adAccountId, level);
  const { run, archive, update, setPaused } = useOptimizerMutations(brandId, adAccountId);

  const report = parseReport(performanceQuery.data);
  const items = report?.latest_items ?? [];
  const latestRun = report?.latest_run ?? null;
  // The moves a person may still act on. A withdrawn cycle (the list read says it no longer
  // stands) or a move whose ad set left this portfolio is shown as history, never offered:
  // the Apply gate, the decision count and the hero's budget candidate read `currentReport`.
  const moves = useCurrentMoves(portfolio, brandId, adAccountId, items);
  const currentReport =
    report && moves.current !== items ? { ...report, latest_items: moves.current } : report;
  // A scored cycle that raised nothing is a legitimate outcome, not a blank page.
  // When a run landed but produced zero recommendations, explain why off the same
  // account snapshots the engine scores (frozen kpi_mismatch, too-young account,
  // no tracked events) rather than leaving the surface unexplained.
  const noRecommendations = Boolean(latestRun) && (report?.recommendations.length ?? 0) === 0;
  // A freshly-enrolled portfolio has no cycle yet. The create path kicked off a run and the
  // scheduler backstops it (next_realloc_at=now), so poll the performance read until the
  // first result lands rather than leaving the user on empty panels. firstCycleState keeps
  // the four outcomes apart — see its contract in reportModel.
  const pollExpired = useOptimizerFirstRunPoll(
    performanceQuery.isSuccess && !latestRun && run.data?.status !== 'skipped',
    performanceQuery.refetch,
  );
  const firstCycle = firstCycleState({
    isSuccess: performanceQuery.isSuccess,
    isError: performanceQuery.isError,
    hasRun: Boolean(latestRun),
    runStatus: run.data?.status,
    pollExpired,
  });
  // Offer the manual apply only when there are actual moves and the portfolio is in
  // recommend mode (observe hard-halts Meta writes; autopilot applies automatically).
  // runId pins the apply to this run.
  const reallocation = splitReallocation(moves.current);
  // ONE definition of "moved" — this used to be derived here as gaining+losing while the
  // card counted distinct ids, so the Apply gate and the copy could disagree.
  const movedCount = reallocation.movedCount;
  // …and only when every moved entity's platform may be written here: a Google move with
  // Google writes off is a proposal, and the service would refuse the apply (platformWrites.ts).
  const canApplyReallocation =
    portfolio.apply_mode === 'recommend' &&
    movedCount > 0 &&
    moves.current.every(
      (item) => Math.abs(item.change_abs ?? 0) < 1 || itemWritable(portfolio, item),
    );
  // Observe is only worth interrupting for once the engine has actually produced
  // moves it is being prevented from making. Before that it is just the mode.
  const isObserveWithMoves = portfolio.apply_mode === 'observe' && movedCount > 0;
  const latestRunId = (latestRun as { id?: string } | null)?.id;
  // Bind every observed event (cycles, applied budgets, pauses, config changes) to the cycle
  // it could have influenced. The old buildCycleActionMap read only latest_run.cycle_ts, so
  // by construction the chart could show exactly one flag no matter how much had happened.
  const eventsByTs = bindTimelineEvents(
    cpaSeriesQuery.data.map((point) => ({ ts: point.cycle_ts })),
    timelineEventsQuery.data,
  );
  const metric = localizeOptimizationMetricDefinition(
    getOptimizationMetricDefinition(portfolio.objective),
    optimizerText,
  );
  // The objective's result word for the volume read: leads, conversations, purchases.
  const resultWord = metric.resultLabel.toLowerCase();
  // Target in the metric's DISPLAY unit (CPM for awareness), like every cost it meets.
  const targetDisplay =
    portfolio.cpa_target != null && portfolio.cpa_target > 0
      ? portfolio.cpa_target * metric.denominatorMultiplier
      : null;
  // Human ad-set names for the action surface. The enrolled roster stores each name
  // at enroll time, so raw Meta ids never have to leak into the labels; falls back
  // to the id wherever a name is unknown.
  const adsetNameById = new Map(
    enrolledQuery.data.map((adset) => [adset.adset_id, adset.adset_name ?? '']),
  );

  // One executable row per enrolled ad set, from the within-ad-set creative win rates.
  const angleRows = buildAdsetAngleStanding(
    {
      winrateRows: winratesQuery.data,
      enrolledIds: enrolledQuery.data.map((adset) => adset.adset_id),
      nameById: adsetNameById,
    },
    uiText,
  );

  // Self-heal missing names: ad sets enrolled before the enroll path forwarded
  // names have a blank roster name and render as raw Meta ids. The account-snapshot
  // read carries the plain-text name, so fill the blanks once (per name signature)
  // and the RPC persists them — no raw id survives a second visit.
  const backfillNames = useOptimizerBackfillAdsetNames(portfolio.id);
  const healedSignatureRef = useRef<string | null>(null);
  useEffect(() => {
    if (enrolledQuery.isLoading || snapshotsQuery.isLoading) return;
    const snapshotNameById = new Map(snapshotsQuery.data.map((s) => [s.id, s.name]));
    const missing: Record<string, string> = {};
    for (const adset of enrolledQuery.data) {
      if ((adset.adset_name ?? '').trim().length > 0) continue;
      const name = snapshotNameById.get(adset.adset_id);
      if (name && name.trim().length > 0) missing[adset.adset_id] = name;
    }
    const ids = Object.keys(missing);
    if (ids.length === 0) return;
    const signature = `${portfolio.id}:${ids.sort().join(',')}`;
    if (healedSignatureRef.current === signature) return;
    healedSignatureRef.current = signature;
    backfillNames.mutate(missing);
  }, [
    portfolio.id,
    enrolledQuery.data,
    enrolledQuery.isLoading,
    snapshotsQuery.data,
    snapshotsQuery.isLoading,
    backfillNames,
  ]);

  const enrolledIds = enrolledQuery.data.map((adset) => adset.adset_id);
  // The funnel over the chosen range from the daily series; older snapshot rows without
  // one fall back to the engine's 7-day window, and the panel meta says which.
  const funnelRange = sumFunnelRange(
    snapshotsQuery.data,
    enrolledIds,
    resolvedRange.from,
    resolvedRange.to,
  );
  const funnelWindow = funnelRange ?? sumFunnelWindow(snapshotsQuery.data, enrolledIds);
  const funnelMeta = funnelRange ? resolvedRange.label.toLowerCase() : 'engine 7d window';
  // Pacing: the run's own verdict when it paced THIS flight, else derived from the daily
  // spend of the enrolled ad sets — never a green gauge off the engine's flat fallback.
  const flightPacing = buildFlightPacing({
    portfolio,
    runPacing: latestRun?.pacing ?? null,
    snapshots: snapshotsQuery.data,
    enrolledIds,
    today,
  });
  // Where the goal (dates, budget, cost per result) will land, from the same daily rows.
  const goalRead = readPortfolioGoal({
    portfolio,
    costTarget: portfolio.cpa_target ?? null,
    metric,
    snapshots: snapshotsQuery.data,
    enrolledIds,
    today,
  });
  // The run's verdict beside the flight the row holds now: stale after a rebase, and said so.
  const pacingStale = pacingStaleLine(latestRun?.pacing ?? null, portfolio, uiText, uiLocale);
  const recap = buildRecap({
    snapshots: snapshotsQuery.data,
    enrolledIds,
    range: resolvedRange,
    metric,
    target: targetDisplay,
  });
  // At the default range the hero prints the portfolio's headline figure — the same
  // `portfolioFigure()` over the same reads (account snapshots, roster, cycle series, and for a
  // Google, TikTok or mixed portfolio its metrics read) its list or tab row prints — so opening
  // a portfolio never changes its number. Any other range the reader picks keeps the hero's
  // range read (buildHeroView without a figure) — except on a Google, TikTok or mixed
  // portfolio, whose recap sums its Meta half only: there the figure is the metrics read at the
  // range's window, and where no window covers the range the hero says so (HeroView.unread).
  const heroWindow = heroMetricsWindow(resolvedRange);
  const metricsState = usePortfolioMetrics(portfolio.id, heroWindow ?? 'd7');
  const crossPlatform = crossPlatformRead({ portfolio, window: heroWindow, metrics: metricsState });
  const headlineFigure =
    serializeRange(range) === serializeRange(DEFAULT_RANGE) || (crossPlatform && heroWindow)
      ? portfolioFigureFromReads(
          {
            portfolio,
            snapshots: snapshotsQuery.isSuccess ? snapshotsQuery.data : null,
            inactiveWindows: snapshotsQuery.inactiveWindows,
            readAt: snapshotsQuery.fetchedAt,
            memberIds: enrolledQuery.isSuccess ? enrolledIds : null,
            series: cpaSeriesQuery.data,
            metrics: metricsState.status === 'ready' ? metricsState.metrics : null,
          },
          uiLocale,
          uiText,
        )
      : null;
  // A figure from the metrics read is in the portfolio's currency; a read that names none is in
  // the portfolio's all the same, never another account's.
  const heroCurrency = headlineFigure?.currency ?? currency;
  const heroView = buildHeroView(
    {
      locale: uiLocale,
      translate: optimizerText,
      report: currentReport,
      recap,
      figure: headlineFigure,
      flightPacing,
      metric,
      currency: heroCurrency,
      portfolio,
      target: targetDisplay ?? null,
      window: resolvedRange.window,
      firstCycle: !latestRun,
      crossPlatform,
    },
    uiText,
  );
  useHeroBriefWatch(portfolio.id, Boolean(latestRun) && heroView.source === 'fallback');
  const heroHeader = buildHeroHeader(
    {
      report,
      portfolio,
      lastCycleAt: latestRun?.cycle_ts ?? null,
      growth: heroView.brief.growth,
      metric,
      currency: heroCurrency,
    },
    uiText,
    uiLocale,
  );
  // The news in sentences and tiles, and the window before beside the window after — every
  // figure from the same growth read, the same engine series and the same cycle rows the
  // cards use.
  const headline = buildPortfolioHeadline(
    {
      locale: uiLocale,
      translate: optimizerText,
      view: heroView,
      report: currentReport,
      portfolio,
      metric,
      currency: heroCurrency,
      mismatch: heroHeader.mismatch,
    },
    uiText,
  );
  // The windows read the engine's cycle series, the read the cost timeline draws: the
  // account snapshots list ACTIVE ad sets only and can hold none of the portfolio's.
  const beforeAfter = buildBeforeAfter({
    locale: uiLocale,
    translate: optimizerText,
    report,
    series: cpaSeriesQuery.data,
    range: resolvedRange,
    events: timelineEventsQuery.data,
    metric,
    target: targetDisplay ?? null,
  });
  // A header chip opens its own field in Manage; the panel scrolls to it and clears this.
  const [manageFocus, setManageFocus] = useState<HeroSetting | null>(null);
  const clearManageFocus = useCallback(() => setManageFocus(null), []);
  const onEditSetting = (setting: HeroSetting) => {
    setManageFocus(setting);
    onSectionChange('manage');
  };
  const onSecondary = () => {
    if (heroHeader.secondary?.kind === 'review') {
      onSectionChange('activity');
      return;
    }
    const stopping = heroHeader.secondary?.kind === 'stop';
    setPaused.mutate({
      portfolio_id: portfolio.id,
      paused: stopping,
      reason: stopping ? 'Stopped from the portfolio header' : undefined,
    });
  };
  const plan = portfolioPlanPerDay(portfolio);
  const dailyRead = buildDailyRead(heroView, plan, optimizerText);
  const [focusRowKey, setFocusRowKey] = useState<string | null>(null);
  /** The asked-for row whose adopt/build/dismiss is mid-write. */
  const [activeSuggestionId, setActiveSuggestionId] = useState<string | null>(null);
  /** Why the last build did not happen, on the row that asked for it. */
  const [buildFailure, setBuildFailure] = useState<{ rowId: string; message: string } | null>(null);

  // Suggestions someone asked for, in this portfolio, per category. They are NOT a second
  // inbox: `buildAskedForRows` emits rows of the same shape the day's read does, and the
  // two are concatenated into the ONE list below. A suggestion whose plan names a queue row
  // focuses that row in the group underneath, exactly as a brief candidate does.
  const suggestionsQuery = useAdhocSuggestions(portfolio.id);
  const { ask, adopt, implement, dismiss } = useAdhocSuggestionMutations(portfolio.id, brandId);
  const [asking, setAsking] = useState<AdhocSuggestionCategory | null>(null);
  // The brand's audience proposals (the same read the queue's audience card uses): an
  // asked-for handoff that opened a proposal says on its own row what became of it.
  const audienceProposalsQuery = useOptimizerAudienceProposals(brandId);
  const askedRows = useMemo(
    () =>
      buildAskedForRows(
        suggestionsQuery.data.rows,
        plan,
        {
          proposals: audienceProposalsQuery.data,
        },
        uiText,
      ),
    [suggestionsQuery.data.rows, plan, audienceProposalsQuery.data, uiText],
  );
  const askedById = useMemo(() => new Map(askedRows.map((row) => [row.id, row])), [askedRows]);
  /** The asked-for row whose audience proposal is open under it. */
  const [expandedAskedRowId, setExpandedAskedRowId] = useState<string | null>(null);
  // The audience card's actions, wired once for the queue below and for the row that opens
  // its proposal in place; a request that fails prints on the row that asked for it.
  const noteAskedRow = useCallback(
    (recId: string, message: string) => {
      const asked = askedRows.find((row) => row.handoff?.recommendation_id === recId);
      if (asked) setBuildFailure({ rowId: asked.id, message });
    },
    [askedRows],
  );
  const audienceCard = useAudienceCardActions(brandId, adAccountId, noteAskedRow);
  // The recommendations those handoffs point at; the queue carries one the cycle report has
  // since dropped, so "Open the audience proposal" always has a row to land on.
  const askedRecIds = useMemo(() => askedRecommendationIds(askedRows), [askedRows]);
  // What you just asked for comes first, then the day's read. Sorting the two together by
  // money would bury the answer to the button somebody pressed eight seconds ago.
  // The brief half keeps its original gate: a portfolio on its first cycle has no read to
  // show yet. The asked-for half does not — asking is exactly what a person does when the
  // cycle has said nothing.
  const readRows: DailyReadRow[] = [...askedRows, ...(heroView.state === 'ready' ? dailyRead : [])];
  const busyRowId =
    adopt.isPending || implement.isPending || dismiss.isPending
      ? (activeSuggestionId ?? null)
      : null;

  const onAsk = (category: AdhocSuggestionCategory) => {
    setAsking(category);
    ask.mutate(category, { onSettled: () => setAsking(null) });
  };

  /**
   * A read row's action, in the order the row's own life runs.
   *
   *   TAKE IT ON — a live grant on an un-adopted row: a decision stamp, nothing written to
   *     Meta, exactly as before.
   *   BUILD IT — an ADOPTED row that proposed something new. One RPC mints the pending
   *     recommendation the plan names and, for audiences, calls the audience-proposal
   *     request that already exists; when it lands, the person is taken straight to the row
   *     it made. Nothing here writes to Meta either — the build feeds the approved path,
   *     which creates everything PAUSED and reads it back.
   *   Anything else falls through to the shared CTA, so a plan that named a queue row (or a
   *     build that already happened) lands on that row.
   */
  const onReadCta = (cta: HeroCta, row?: DailyReadRow) => {
    const asked = row ? askedById.get(row.id) : undefined;
    // Any new press retires the last refusal: a message about a press somebody has moved on
    // from is a figure with no date on it.
    setBuildFailure(null);
    if (asked?.adoptToken && asked.cta.kind === 'manage') {
      setActiveSuggestionId(asked.id);
      adopt.mutate(
        { id: asked.suggestionId, token: asked.adoptToken },
        {
          // A refused take-on (an expired grant, access) prints on its row like a refused build.
          onError: (error) =>
            setBuildFailure({
              rowId: asked.id,
              message: error instanceof Error ? error.message : 'That did not go through.',
            }),
          onSettled: () => setActiveSuggestionId(null),
        },
      );
      return;
    }
    if (asked && cta.kind === 'build') {
      setActiveSuggestionId(asked.id);
      implement.mutate(asked.suggestionId, {
        onSuccess: (result) => {
          if (!result.ok) {
            // A refusal is an answer and has to be printed on the row that asked for it.
            // Silence here would rebuild the dead end this press exists to close.
            setBuildFailure({
              rowId: asked.id,
              message: result.reason
                ? ADHOC_IMPLEMENT_REFUSAL_COPY[result.reason]
                : 'That did not go through.',
            });
            return;
          }
          const rowKey = adhocHandoffRowKey(result.handoff, null);
          if (rowKey) {
            setFocusRowKey(rowKey);
            onSectionChange('activity');
          }
        },
        onError: (error) =>
          setBuildFailure({
            rowId: asked.id,
            message: formatUiError(error),
          }),
        onSettled: () => setActiveSuggestionId(null),
      });
      return;
    }
    if (asked && cta.kind === 'audience_card' && asked.handoff?.proposal_id) {
      // The proposal opens on the row itself, and the same press closes it again. No tab
      // switch, no queue row to hunt for: the row that asked is where the answer shows.
      setExpandedAskedRowId((current) => (current === asked.id ? null : asked.id));
      return;
    }
    onHeroCta(cta);
  };

  const onReadDismiss = (row: DailyReadRow) => {
    const asked = askedById.get(row.id);
    if (!asked) return;
    setActiveSuggestionId(asked.id);
    setBuildFailure(null);
    dismiss.mutate(asked.suggestionId, {
      onError: (error) =>
        setBuildFailure({
          rowId: asked.id,
          message: error instanceof Error ? error.message : 'That did not go through.',
        }),
      onSettled: () => setActiveSuggestionId(null),
    });
  };

  const isReadRowWaiting = (row: DailyReadRow): boolean => {
    const asked = askedById.get(row.id);
    return asked ? asked.status === 'queued' || asked.status === 'proposing' : false;
  };
  const onHeroCta = (cta: HeroCta) => {
    // No row to land on is Manage, never a tab switch that focuses nothing. The resolvers
    // (heroModel.queueRowKeyFor) only hand out real keys, so this is the belt to their braces.
    if (cta.kind === 'manage' || !cta.rowKey) {
      onSectionChange('manage');
      return;
    }
    setFocusRowKey(cta.rowKey);
    onSectionChange('activity');
  };
  // The cost timeline is per cycle; keep the cycles inside the range (older ones still feed
  // the event binding above so a pin on the first shown cycle keeps its history).
  const cpaSeriesInRange = cpaSeriesQuery.data.filter(
    (point) => point.cycle_ts.slice(0, 10) >= resolvedRange.from,
  );
  const maxCiCpa = maxCiUpperBound(items, metric.denominatorMultiplier);

  // The KPI-adaptive cost-per-ad-set table: each cycle item joined to its account
  // snapshot for the objective's spend/results, resolved to a human name, and given
  // the shared CI scale so the cost cell's confidence bars line up across rows.
  const snapshotById = new Map(snapshotsQuery.data.map((snapshot) => [snapshot.id, snapshot]));
  const portfolioSpecs = useMemo(
    () =>
      portfolioSpecsFrom(
        snapshotsQuery.targeting,
        (adsetId) => snapshotsQuery.data.find((snapshot) => snapshot.id === adsetId)?.name ?? null,
      ),
    [snapshotsQuery.targeting, snapshotsQuery.data],
  );
  /** What an opened asked-for row shows: its proposal, on the recommendation the handoff
   *  minted — the report's row when it lists it, else the one rebuilt from the proposal. */
  const renderAskedExpansion = (row: DailyReadRow) => {
    const asked = askedById.get(row.id);
    if (!asked?.handoff?.proposal_id) return null;
    const recId = asked.handoff.recommendation_id;
    const rec =
      report?.recommendations.find((candidate) => candidate.id === recId) ??
      (asked.proposal ? carriedRecommendation(asked.proposal.row, asked.handoff.adset_name) : null);
    const adsetId = asked.handoff.adset_id;
    return (
      <AskedProposalPanel
        actions={audienceCard.actions}
        adAccountId={adAccountId}
        brandId={brandId}
        busy={audienceCard.busy}
        cboPreviewByCampaign={audienceCard.cboPreviewByCampaign}
        currency={currency}
        portfolioSpecs={portfolioSpecs}
        rec={rec}
        resultWord={resultWord}
        row={asked}
        snapshot={adsetId ? (snapshotById.get(adsetId) ?? null) : null}
      />
    );
  };
  // Leads and cost both off the engine's interval: the snapshot read lists ACTIVE ad sets
  // only, so a paused one would print "—" beside its measured cost (./detail/adsetTableRows).
  const adsetRows = adsetTableRows(items, { metric, snapshotById, nameById: adsetNameById });
  const holdsMeta = portfolioPlatforms(portfolio.platforms).includes('meta');
  // The table reads the distance to the target off a small bar per row, when there is one.
  const adsetColumns = [
    ...kpiColumns({ currency, maxCiCost: maxCiCpa, metric, locale: uiLocale, translate: uiText }),
    ...(targetDisplay != null
      ? [
          vsTargetColumn(
            {
              target: targetDisplay,
              metric,
              currency,
              locale: uiLocale,
              translate: uiText,
            },
            uiLocale,
          ),
        ]
      : []),
  ];

  const dailyTrendsQuery = useOptimizerAdDailyTrends(brandId, adAccountId, selectedAdsetId);
  const adsetAdsQuery = useOptimizerAdsetAds(brandId, adAccountId, selectedAdsetId);
  const adAnglesQuery = useOptimizerAdAngles(brandId, adAccountId, selectedAdsetId);

  return (
    // Internal sections — a shallow, instant swap (no server round-trip). Performance is the
    // whole cycle instrument; Manage edits config; Activity is the approvals slot. The tabs
    // sit in the portfolio's one bar, between its name and its controls.
    <Tabs
      className="flex h-full min-h-0 flex-col gap-0"
      onValueChange={(value) => onSectionChange(value as WorkspaceSection)}
      value={section}
    >
      <header className="border-border/70 border-b px-4 py-2">
        <PortfolioHeaderBar
          back={
            <>
              <Button
                aria-label={uiText('back_to_portfolios_94a4418')}
                className="h-7 gap-1 px-1.5 text-muted-foreground hover:text-foreground"
                onClick={onClose}
                size="sm"
                type="button"
                variant="ghost"
              >
                <ArrowLeft />
                {uiText('portfolios_e8af9d8')}
              </Button>
              <span aria-hidden className="text-muted-foreground">
                /
              </span>
            </>
          }
          header={heroHeader}
          name={
            <AdsetActionMenu
              label={portfolio.name}
              onArchive={() => {
                archive.mutate(portfolio.id);
                onClose();
              }}
              onRun={() => run.mutate(portfolio.id)}
            >
              <h2 className="min-w-0 truncate font-semibold text-sm tracking-tight">
                {portfolio.name}
              </h2>
            </AdsetActionMenu>
          }
          onRun={() => run.mutate(portfolio.id)}
          onSecondary={onSecondary}
          platforms={portfolioPlatforms(portfolio.platforms)}
          running={run.isPending}
          secondaryPending={setPaused.isPending}
          tabs={
            // px floors, not rem: the root font steps down to 13px on narrow screens and the
            // rem-sized triggers measured 22px tall, under the 24px target floor.
            <TabsList className="h-8 min-h-[30px] shrink-0" variant="line">
              <TabsTrigger className="min-h-[24px] px-2 text-sm" value="performance">
                {uiText('performance_442aded')}
              </TabsTrigger>
              <TabsTrigger className="min-h-[24px] px-2 text-sm" value="manage">
                {uiText('manage_5a23444')}
              </TabsTrigger>
              <TabsTrigger className="min-h-[24px] px-2 text-sm" value="activity">
                {uiText('activity_38da150')}
              </TabsTrigger>
            </TabsList>
          }
        />
      </header>

      <TabsContent
        className="min-h-0 space-y-8 overflow-y-auto px-4 py-5 md:px-6"
        value="performance"
      >
        {/* Both "Run now" triggers in this workspace used to fire into a void — no success,
          no skip reason, no error. */}
        <RunOutcomeNotice outcome={run.data} isPending={run.isPending} />

        {firstCycle === 'error' ? (
          <OptimizerReadError
            error={performanceQuery.error}
            onRetry={() => void performanceQuery.refetch()}
            subject={uiText('optimizerLoadSubject', { kind: 'cycle', name: '' })}
          />
        ) : null}

        {firstCycle === 'waiting' ? (
          <div
            role="status"
            aria-busy="true"
            className="flex items-center gap-2 rounded-lg bg-primary/5 px-4 py-3 text-foreground text-xs"
          >
            <RefreshCw className="size-4 shrink-0 animate-spin text-primary-ink" aria-hidden />
            <span>{uiText('scoring_your_first_cycle_this_can_take_up_to__bc23bbf')}</span>
          </div>
        ) : null}

        {/* The poll stops at two minutes. Past that the spinner would keep animating with
            nothing behind it, so hand the wait back to the user instead. */}
        {firstCycle === 'stalled' ? (
          <div className="flex flex-wrap items-center gap-2 rounded-lg bg-muted/40 px-4 py-3 text-foreground text-xs">
            <span className="flex-1">
              {uiText('the_first_cycle_hasn_t_landed_yet_it_normally_68945e5')}
            </span>
            <Button
              className="h-7 gap-1.5 px-2 text-xs"
              onClick={() => void performanceQuery.refetch()}
              size="sm"
              type="button"
              variant="secondary"
            >
              <RefreshCw aria-hidden className="size-3.5" />
              {uiText('check_again_fb7099a')}
            </Button>
          </div>
        ) : null}

        {enrolledQuery.isSuccess && snapshotsQuery.isSuccess ? (
          <GoalPanel
            currency={heroCurrency}
            onEditSetting={onEditSetting}
            read={goalRead}
            resultWord={resultWords(metric.kpiField, metric.resultLabel, uiText).many}
          />
        ) : null}

        <PortfolioHero
          beforeAfter={{
            model: beforeAfter,
            currency: heroCurrency,
            words: resultWords(metric.kpiField, metric.resultLabel, uiText),
            window: resolvedRange.window,
            target: targetDisplay ?? null,
          }}
          currency={heroCurrency}
          dailyTotal={plan}
          explainHref={jainaPromptHref(
            `Explain today's top recommendation for the portfolio "${portfolio.name}" and how it is growing.`,
          )}
          header={heroHeader}
          headline={headline}
          items={items}
          jaina={{ portfolio, read: headline.read }}
          nextCycleAt={portfolio.next_realloc_at ?? null}
          onCta={onHeroCta}
          onEditSetting={onEditSetting}
          onReviewDecisions={() => onSectionChange('activity')}
          stale={isStale(portfolio)}
          portfolioId={portfolio.id}
          view={heroView}
        />

        {/* One text row per platform, with the attribution source named once (frontend.html §3). */}
        <ByPlatform portfolioId={portfolio.id} />

        {/* Its Google campaigns against the goal, with G03/G07's proposals (P6 idea 8). */}
        <GooglePortfolioCampaigns
          brandId={brandId}
          lastCompleteDay={
            metricsState.status === 'ready' ? metricsState.metrics.window.until : null
          }
          portfolio={portfolio}
        />

        {/* The ad-set ranking is the first block of the body (portafolio.html, idea 04): the
            distance to the target is read off the bottom half of this table. A portfolio with
            no Meta member has no ad set to rank. */}
        <OptimizerPanel
          className={holdsMeta ? undefined : 'hidden'}
          meta={<>{uiText.rich('sentence_f65a8f29df72', { v0: costCiLegend(metric, uiText) })}</>}
          title={uiText('template_98b365f67cec', { v0: metric.costLabel })}
        >
          <InsightDataTable
            // The search sits in the section without a frame of its own: a muted fill, no border.
            className="[&_[data-slot=input]]:border-0 [&_[data-slot=input]]:bg-muted/60 [&_[data-slot=input]]:shadow-none"
            columns={adsetColumns}
            defaultSort={{ columnId: 'cost', direction: 'desc' }}
            emptyState={uiText('portfolioNoScoredAdsets')}
            searchable
            searchPlaceholder={uiText('search_ad_sets_by_name_or_id_aa6e06a')}
            searchValue={(row) => `${row.name ?? ''} ${row.adsetId}`}
            expandedContent={(row) => (
              <AdsetCreativeVerdicts
                accountId={adAccountId}
                adsetId={row.adsetId}
                brandId={brandId}
                currency={currency}
              />
            )}
            getRowId={(row) => row.adsetId}
            rowActions={(row) => (
              <Button
                aria-label={uiText('template_5606840871c8', { v0: row.name ?? row.adsetId })}
                aria-pressed={selectedAdsetId === row.adsetId}
                className={cn(
                  'size-7',
                  selectedAdsetId === row.adsetId && 'bg-muted text-primary-ink',
                )}
                onClick={() => onSelectAdset(selectedAdsetId === row.adsetId ? null : row.adsetId)}
                size="icon"
                type="button"
                variant="ghost"
              >
                <ChartLine className="size-3.5" />
              </Button>
            )}
            rows={adsetRows}
          />
        </OptimizerPanel>

        {/* The one period every panel below reports on, as a quiet line. The figures above are
            the brief's own window and are not repeated here: a second row of spend, results and
            cost read off a different source (the account snapshots) disagreed with them. */}
        <div className="flex flex-wrap items-center justify-between gap-2" data-testid="range-line">
          <p className="text-muted-foreground text-xs">
            <span className="font-semibold text-foreground">{resolvedRange.label}</span>
            {uiText('the_charts_below_a02e2ec')}
            {headline.days !== resolvedRange.days && !heroView.unread ? (
              <span data-testid="range-line-hero-window">
                {uiText('template_c73d69e1342e', { count: headline.days })}
              </span>
            ) : null}
            {resolvedRange.flightMissing ? (
              <span className="ml-2">
                {uiText('set_a_flight_in_manage_to_report_on_it_b76f106')}
              </span>
            ) : null}
          </p>
          <DateRangeControl hasFlight={hasFlight} onChange={onRangeChange} value={range} />
        </div>

        {noRecommendations ? (
          <SignalReadinessCard
            objective={portfolio.objective as OptimizationObjective}
            snapshots={snapshotsQuery.data}
          />
        ) : null}

        <OptimizerPanel
          meta={
            <span className="text-xs text-muted-foreground">
              {uiText('hover_a_cycle_for_its_metrics_actions_f9dc592')}
            </span>
          }
          title={uiText('template_ae3857e2c83a', { v0: metric.costLabel })}
        >
          <DataState
            error={
              <ChartError
                message={uiText('chartCostLoadFailed', { metric: metric.costLabel })}
                onRetry={cpaSeriesQuery.refetch}
              />
            }
            loading={<ChartSkeleton className="h-[180px]" />}
            status={chartStatus(cpaSeriesQuery)}
          >
            <CpaHeroTimeline
              eventsByTs={eventsByTs}
              confidenceBand={latestRun?.confidence?.band}
              currency={currency}
              objective={portfolio.objective}
              series={cpaSeriesInRange}
              targetCpa={targetDisplay}
            />
          </DataState>
        </OptimizerPanel>

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
          <OptimizerPanel
            meta={
              <ConversionVolumeBadge
                confidence={latestRun?.confidence ?? null}
                resultLabel={resultWord}
              />
            }
            title={uiText('conversion_volume_1e40634')}
          >
            <ConversionVolumePanel
              confidence={latestRun?.confidence ?? null}
              nameById={nameById}
              resultLabel={resultWord}
            />
          </OptimizerPanel>

          <OptimizerPanel
            meta={
              <span className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
                {flightPacing.kind === 'ready' ? (
                  <span>
                    {flightPacing.source === 'engine'
                      ? uiText('engine_verdict_66d7bee')
                      : uiText('from_daily_spend_9f97430')}
                  </span>
                ) : null}
                {pacingStale ? (
                  <span
                    className="text-warning"
                    data-testid="pacing-stale-chip"
                    title={pacingStale.title}
                  >
                    {pacingStale.text}
                  </span>
                ) : null}
              </span>
            }
            title={uiText('flight_pacing_7974f46')}
          >
            <FlightPacing
              currency={currency}
              model={flightPacing}
              onSetFlight={() => onSectionChange('manage')}
            />
          </OptimizerPanel>

          <OptimizerPanel
            meta={
              <span className="text-xs text-muted-foreground">
                {uiText.rich('sentence_c0e74bcd4c95', { v0: resolvedRange.lookback })}
              </span>
            }
            title={uiText('angle_to_run_next_1efda05')}
          >
            <DataState
              error={
                <ChartError
                  message={uiText('the_creative_angle_standing_could_not_load_a7e613b')}
                  onRetry={winratesQuery.refetch}
                />
              }
              loading={<ChartSkeleton className="h-32" />}
              status={chartStatus(winratesQuery)}
            >
              <AdsetAngleStanding currency={currency} rows={angleRows} />
            </DataState>
          </OptimizerPanel>
        </div>

        {/* The two red-to-green ramps — the step funnel and the reallocation flow — wait
            behind a disclosure: the news above already says where the cost comes from. */}
        <details className="group" data-testid="portfolio-detail-more">
          <summary className={TEXT_DISCLOSURE}>
            <span className="group-open:hidden">{uiText('show_detail_67c90da')}</span>
            <span className="hidden group-open:inline">{uiText('hide_detail_6c9aeec')}</span>
          </summary>
          <div className="mt-5 grid grid-cols-1 gap-8 lg:grid-cols-2">
            <OptimizerPanel
              meta={
                <span className="text-xs text-muted-foreground">
                  {uiText.rich('sentence_41976513999e', { v0: funnelMeta })}
                </span>
              }
              title={uiText('conversion_funnel_ade8269')}
            >
              <DataState
                error={
                  <ChartError
                    message={uiText('the_conversion_funnel_could_not_load_a2be08d')}
                    onRetry={snapshotsQuery.refetch}
                  />
                }
                loading={<ChartSkeleton className="h-32" />}
                status={combinedChartStatus(snapshotsQuery, enrolledQuery)}
              >
                <StepFunnel objective={portfolio.objective} window={funnelWindow} />
              </DataState>
            </OptimizerPanel>
            <OptimizerPanel
              action={
                canApplyReallocation ? (
                  <ApplyReallocationDialog
                    accountId={adAccountId}
                    brandId={brandId}
                    currency={currency}
                    portfolioId={portfolio.id}
                    runId={latestRunId}
                  />
                ) : null
              }
              bodyClassName="space-y-2"
              title={uiText('reallocation_0c79d0f')}
            >
              {/* Observe is where a suggestion-created portfolio silently lands. When
              the engine has actually scored moves and observe is the only reason
              none of them happened, that fact deserves the promotion control next
              to it — not a buried explainer and a trip to Manage. */}
              {isObserveWithMoves ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-warning/5 px-3 py-2">
                  <p className="min-w-0 text-warning text-xs">
                    {uiText.rich('sentence_58fb160748b8', { count: movedCount })}
                  </p>
                  <Button
                    className="h-6 shrink-0 px-2 text-xs"
                    disabled={update.isPending}
                    onClick={() =>
                      update.mutate({
                        portfolio_id: portfolio.id,
                        patch: { apply_mode: 'recommend' },
                      })
                    }
                    size="xs"
                    type="button"
                    variant="secondary"
                  >
                    {update.isPending
                      ? uiText('switching_b7b9fbf')
                      : uiText('switch_to_recommend_ea6903f')}
                  </Button>
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">
                  {applyModeExplainer(portfolio.apply_mode, undefined, optimizerText, uiLocale)}
                </p>
              )}
              {update.isError ? (
                <p className="text-xs text-destructive" role="status">
                  {uiText('could_not_change_the_mode_nothing_on_meta_was_87152ec')}
                </p>
              ) : null}
              {/* The move as a picture and a sentence first; the sortable table below stays
                for anyone who wants the exact numbers per row. */}
              <ReallocationStory
                currency={currency}
                defaultLookback={defaultStoryLookback(portfolio.lookback_window)}
                items={items}
                metric={metric}
                nameById={adsetNameById}
                snapshotById={snapshotById}
                target={targetDisplay}
                withdrawn={moves.line}
                withdrawnNotes={moves.notes}
              />
              <details className="group">
                <summary className="hit-area cursor-pointer text-xs text-muted-foreground hover:text-foreground">
                  {uiText('exact_figures_per_ad_set_e2dcd24')}
                </summary>
                <div className="pt-2">
                  <ReallocationFlow
                    budgetSource={portfolio.budget_source}
                    currency={currency}
                    items={items}
                    nameById={adsetNameById}
                    objective={portfolio.objective}
                    snapshotById={snapshotById}
                  />
                </div>
              </details>
              {/* Held/approved budget approve+execute now lives in the Activity tab's unified
                queue (it owns approval, the drain, and the receipts). This panel stays a
                read view of the proposed reallocation. */}
            </OptimizerPanel>
          </div>
        </details>

        {selectedAdsetId ? (
          <>
            <OptimizerPanel
              meta={
                <span className="text-xs text-muted-foreground">
                  {adsetNameById.get(selectedAdsetId) || selectedAdsetId}
                </span>
              }
              title={uiText('creatives_2eb70c5')}
            >
              <DataState
                error={
                  <ChartError
                    message={uiText('this_ad_set_s_creatives_could_not_load_b727c82')}
                    onRetry={dailyTrendsQuery.refetch}
                  />
                }
                loading={<ChartSkeleton className="h-40" />}
                status={combinedChartStatus(dailyTrendsQuery, adsetAdsQuery)}
              >
                <AdSetTimeline
                  ads={adsetAdsQuery.data}
                  angles={adAnglesQuery.data}
                  currency={currency}
                  metric={chartMetric}
                  onMetricChange={onMetricChange}
                  trends={dailyTrendsQuery.data}
                />
              </DataState>
            </OptimizerPanel>
            <OptimizerPanel
              meta={
                <span className="text-xs text-muted-foreground">
                  {uiText('roas_vs_break_even_7dfc61d')}
                </span>
              }
              title={uiText('ad_set_profitability_bbf63af')}
            >
              <DataState
                error={
                  <ChartError
                    message={uiText('ad_set_profitability_could_not_load_e538d4c')}
                    onRetry={dailyTrendsQuery.refetch}
                  />
                }
                loading={<ChartSkeleton className="h-24" />}
                status={chartStatus(dailyTrendsQuery)}
              >
                <RoasProfitLine points={adSetRoasSeries(dailyTrendsQuery.data)} />
              </DataState>
            </OptimizerPanel>
          </>
        ) : null}
      </TabsContent>

      <TabsContent value="manage" className="min-h-0 overflow-y-auto p-3">
        <PortfolioManagePanel
          adAccountId={adAccountId}
          brandId={brandId}
          currency={currency}
          focusSetting={manageFocus}
          onDone={() => onSectionChange('performance')}
          onFocusSettingDone={clearManageFocus}
          portfolio={portfolio}
        />
      </TabsContent>

      <TabsContent value="activity" className="min-h-0 overflow-y-auto p-3">
        {/* Asking is always available — it is the door that exists precisely BECAUSE the
            cycle raised nothing today, so gating it behind pending work would close it
            exactly when it is wanted. The server owns the floor (90s cooldown, four per
            category per UTC day); these controls read it rather than guess. */}
        <SuggestionAsk
          error={ask.error instanceof Error ? ask.error.message : null}
          gates={suggestionsQuery.data.gates}
          onAsk={onAsk}
          pending={asking}
        />
        {/* ONE list: every category the brief weighed, and the suggestions this person
            asked for, with one CTA handler between them. An asked row whose plan names a
            queue row focuses that row in the group below instead of duplicating it. */}
        {readRows.length > 0 ? (
          <DailyReadList
            busyRowId={busyRowId}
            currency={currency}
            expandedRowId={expandedAskedRowId}
            failure={buildFailure}
            isWaiting={isReadRowWaiting}
            onCta={onReadCta}
            onDismiss={onReadDismiss}
            renderExpansion={renderAskedExpansion}
            rows={readRows}
            source={heroView.source}
          />
        ) : null}
        {/* The same unified queue the account-wide Actions tab renders, scoped to THIS
            portfolio: budget moves + recommendations, approved and executed on Meta from
            here. The group carries its own search + approve/execute toolbar.
            pendingWorkCount comes from the LIST read, so a failed performance read (which
            zeroes movedCount) can no longer hide a portfolio's own actionable work. */}
        {pendingWorkCount(portfolio) > 0 ||
        movedCount > 0 ||
        askedRecIds.length > 0 ||
        focusRowKey !== null ? (
          <OptimizerActionsPortfolioGroup
            adAccountId={adAccountId}
            askedRecommendationIds={askedRecIds}
            brandId={brandId}
            focusRowKey={focusRowKey}
            onFocusRowConsumed={() => setFocusRowKey(null)}
            portfolio={portfolio}
          />
        ) : (
          <div className="border-border/60 border-t pt-3">
            <p className="font-medium text-sm">
              {uiText('no_pending_actions_for_this_portfolio_yet_7156624')}
            </p>
            <p className="text-muted-foreground text-xs">
              {uiText('budget_moves_and_recommendations_that_need_yo_c04bb8a')}
            </p>
          </div>
        )}
      </TabsContent>
    </Tabs>
  );
}
