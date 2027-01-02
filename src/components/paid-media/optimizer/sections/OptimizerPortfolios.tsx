'use client';

import { useLocale, useTranslations } from 'next-intl';
import {
  accountDetectorComparison,
  accountDetectorLabel,
} from '@/lib/paid-media/accountPresentation';

// Portfolios sub-view — a live table, one ROW per portfolio (Performance+ one-bar redesign,
// unit L1). Each row is a single click target that navigates INTO the portfolio's dedicated
// detail workspace. Columns: the name with its badges and one muted line under it, cost per
// result against its target, daily budget, ad sets, decisions waiting, and the state in words.
// A "New portfolio" control opens the create page state, and a collapsed "Archived" section
// restores soft-deleted portfolios.
//
// A scope toggle switches between this account's portfolios (the default — the table below)
// and the brand-wide browser grouped by owning ad account. The toggle only appears when the
// account filter is actually hiding something.
//
// The muted line under each name is today's best finding INSIDE that portfolio, in the
// vocabulary the account read speaks — detector name, the detector's own figure. The cost
// column reads the same efficiency series the Overview's rows do. Both are the same React
// Query keys the Overview already warms, so arriving here from the Overview costs nothing.
//
// The brand-wide scope deliberately has NO finding line. Its rows span every ad account the
// brand owns, and an account read is per ACCOUNT — a line there would mean one read per account
// group to decorate a list whose entire job is to get you into a portfolio.

import type { AccountCandidate, CycleRunPacing, PortfolioListItem } from '@continuum/contracts';
import { ACCOUNT_DETECTOR_META, clipLine } from '@continuum/contracts';
import { useMemo, useState } from 'react';
import { ChevronRight, Plus, RotateCcw } from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { ApplyModePill } from '../ApplyModePill';
import {
  figureProps,
  formatCurrency,
  formatHeadline,
  formatPercent,
  humanize,
  portfolioLevelLabel,
} from '../format';
import { portfolioCurrency } from '../portfolioCurrency';
import { pendingWorkCount } from '../reportModel';
import {
  useOptimizerAccountRead,
  useOptimizerArchivedPortfolios,
  useOptimizerMutations,
  useOptimizerPortfolioEfficiency,
  useOptimizerPortfolioPacing,
} from '../useOptimizerData';
import { headlineFigureUnit } from './account/candidateHeadline';
import { GoalPill } from './goal/GoalPanel';
import type { GoalRead } from './goal/goalReadModel';
import { OptimizerPortfolioBrowser } from './OptimizerPortfolioBrowser';
import {
  CostVsTargetCell,
  FigureCell,
  memberCountLabel,
  memberNoun,
  PendingCell,
  PortfolioRow,
  PortfolioRowName,
  PortfolioTableHeader,
  portfolioLeads,
  portfolioTarget,
  type RowFigure,
  StalenessNote,
  StatusCell,
} from './PortfolioRowCard';
import { portfolioPlatforms } from './platforms/platformTabsModel';
import type { PortfolioAccountGroup, PortfolioOpenPlan } from './portfolioAccounts';
import { pacingSideLabel, portfolioPacingLine } from './portfolioPacingLine';
import { portfolioPlanPerDay } from './portfolioPlan';
import { usePortfolioFigures } from './usePortfolioFigures';

/** Which portfolios the sub-view is showing: only the selected ad account's (default), or
 *  every portfolio the brand owns, grouped by account. */
export type PortfolioBrowseScope = 'account' | 'brand';

type OptimizerPortfoliosProps = {
  brandId: string;
  adAccountId: string;
  portfolios: PortfolioListItem[];
  currency?: string | null;
  onCreate: () => void;
  onOpenDetail: (portfolioId: string) => void;
  /** Warm a portfolio's detail reads on card hover/focus so opening it paints from cache. */
  onPrefetchPortfolio?: (portfolioId: string) => void;
  /** Every portfolio the brand owns, grouped by owning ad account — powers the "All
   *  accounts" scope. Already fetched; no second read. */
  brandGroups: PortfolioAccountGroup[];
  brandPortfolioCount: number;
  planOpen: (portfolio: PortfolioListItem) => PortfolioOpenPlan;
  onOpenAcrossAccounts: (plan: PortfolioOpenPlan) => void;
};

/** The column labels over the rows, in the page's language. */
function tableLabels(
  uiText: ReturnType<typeof useTranslations<'scale'>>,
): readonly [string, string, string, string, string, string] {
  return [
    uiText('portfolio_1853eb2'),
    uiText('portfolioTableCostVsTarget'),
    uiText('per_day_5b9e193'),
    uiText('members_1044a4c'),
    uiText('pending_331551b'),
    uiText('status_920e413'),
  ];
}

/** Today's finding inside the portfolio, compressed to the one muted line under its name: the
 *  detector's name, then its own figure in its own words. Money stays on the Overview's card. */
function LeadLine({
  candidate,
  currency,
  figureKey,
}: {
  candidate: AccountCandidate;
  currency?: string | null;
  figureKey: string;
}) {
  const uiText = useTranslations('scale');
  const uiLocale = useLocale();
  const headline = candidate.headline;
  const lead = headline
    ? formatHeadline(headline, currency, uiLocale)
    : {
        figure: formatCurrency(candidate.impact_per_day, currency, uiLocale),
        label: uiText('day_ea30d1c'),
      };
  const provenance = headline
    ? figureProps(
        `${figureKey}.figure`,
        headline.value,
        currency,
        'none',
        headlineFigureUnit(headline.unit),
      )
    : figureProps(`${figureKey}.figure`, candidate.impact_per_day, currency);
  return (
    <p
      className="mt-0.5 truncate text-muted-foreground text-xs"
      data-detector={candidate.detector}
      data-testid="portfolio-lead"
    >
      {clipLine(accountDetectorLabel(candidate.detector, uiText))} ·{' '}
      <span className="font-mono text-foreground tabular-nums" {...provenance}>
        {lead.figure}
      </span>{' '}
      {lead.label}
    </p>
  );
}

/** The pacing verdict of THIS portfolio's latest run, in the account finding's own words: the
 *  reading, its drift from plan, and the result the portfolio buys. */
function PacingLine({
  line,
  figureKey,
}: {
  line: ReturnType<typeof portfolioPacingLine> & object;
  figureKey: string;
}) {
  const uiLocale = useLocale();
  const uiText = useTranslations('scale');
  return (
    <p
      className="mt-0.5 truncate text-muted-foreground text-xs"
      data-detector="account_pacing"
      data-testid="portfolio-lead"
    >
      {line.label} ·{' '}
      <span
        className="font-mono text-foreground tabular-nums"
        {...figureProps(`${figureKey}.figure`, line.pct, null, 'none', 'percent')}
      >
        {formatPercent(line.pct, {}, uiLocale)}
      </span>{' '}
      {pacingSideLabel(line, uiText)} · {line.noun}
    </p>
  );
}

function PortfolioTableRow({
  portfolio,
  currency,
  window,
  pacing = null,
  onOpenDetail,
  onPrefetch,
  lead = null,
  goal = null,
}: {
  portfolio: PortfolioListItem;
  currency?: string | null;
  /** Whether it will reach its goal, once its daily rows are read. */
  goal?: GoalRead | null;
  window: RowFigure | null;
  /** The latest run's pacing block, when read: the row labels a verdict about an earlier flight,
   *  and under an account-wide pacing finding it is the verdict the row prints as its own. */
  pacing?: CycleRunPacing | null;
  onOpenDetail: (portfolioId: string) => void;
  onPrefetch?: () => void;
  /** Today's best finding inside this portfolio. Absent, the line under the name says what the
   *  portfolio buys instead — a portfolio with nothing to say says nothing more. */
  lead?: AccountCandidate | null;
}) {
  const uiText = useTranslations('scale');

  const uiLocale = useLocale();
  const figureKey = (name: string) => `portfolios.${portfolio.id}.${name}`;
  // The account's pacing finding is about every flight at once; the row speaks for its own.
  const ownPacing = lead?.detector === 'account_pacing';
  const pacingLine = ownPacing ? portfolioPacingLine(portfolio, pacing, uiText) : null;
  return (
    <PortfolioRow
      aria-label={uiText('template_863533cb89d4', { v0: portfolio.name })}
      cells={
        <>
          <CostVsTargetCell
            currency={currency}
            figureKey={figureKey}
            target={window ? window.target : portfolioTarget(portfolio)}
            testId="portfolio-cost"
            window={window}
          />
          <FigureCell
            currency={currency}
            figureKey={figureKey('daily')}
            narrowSuffix={uiText('dailyNarrowSuffix')}
            raw={portfolioPlanPerDay(portfolio)}
            text={formatCurrency(portfolioPlanPerDay(portfolio), currency, uiLocale)}
          />
          <FigureCell
            narrowSuffix={` ${memberNoun(portfolio.adset_count, portfolioPlatforms(portfolio.platforms))}`}
            raw={portfolio.adset_count}
            text={String(portfolio.adset_count)}
            unit="count"
          />
          <PendingCell count={pendingWorkCount(portfolio)} />
          <StatusCell window={window} />
        </>
      }
      data-portfolio-id={portfolio.id}
      data-state={window?.state ?? 'none'}
      lead={
        <>
          <PortfolioRowName
            badges={
              <>
                <Badge variant="teal" className="text-xs">
                  {humanize(portfolio.mode, uiText)}
                </Badge>
                <Badge variant="muted" className="text-xs">
                  {portfolioLevelLabel(portfolio.level, uiText)}
                </Badge>
                <ApplyModePill
                  applyMode={portfolio.apply_mode}
                  autopilotPaused={portfolio.autopilot_paused}
                />
                <GoalPill read={goal} />
                <StalenessNote pacing={pacing} portfolio={portfolio} />
              </>
            }
            name={portfolio.name}
          />
          {pacingLine ? (
            <PacingLine figureKey={figureKey('pacing')} line={pacingLine} />
          ) : lead && !ownPacing ? (
            <LeadLine candidate={lead} currency={currency} figureKey={figureKey('lead')} />
          ) : (
            <p className="mt-0.5 truncate text-muted-foreground text-xs">
              {humanize(portfolio.objective, uiText)}
            </p>
          )}
        </>
      }
      onClick={() => onOpenDetail(portfolio.id)}
      onFocus={onPrefetch}
      onMouseEnter={onPrefetch}
    />
  );
}

function ArchivedPortfolios({
  brandId,
  adAccountId,
  currency,
}: {
  brandId: string;
  adAccountId: string;
  currency?: string | null;
}) {
  const uiText = useTranslations('scale');
  const uiLocale = useLocale();
  const archivedRead = useOptimizerArchivedPortfolios(brandId, adAccountId);
  const { restore } = useOptimizerMutations(brandId, adAccountId);
  const [open, setOpen] = useState(false);
  const archived = archivedRead.data;

  if (archived.length === 0) return null;

  return (
    <Collapsible open={open} onOpenChange={setOpen} className="border-border/60 border-t pt-2">
      <CollapsibleTrigger className="group flex items-center gap-1.5 rounded-md px-2 py-1.5 text-left font-medium text-muted-foreground text-xs outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
        {uiText.rich('sentence_978d1789748f', {
          v0: archived.length,
          v1: () => (
            <ChevronRight
              className="size-3.5 transition-transform group-data-[state=open]:rotate-90 motion-reduce:transition-none"
              aria-hidden
            />
          ),
        })}
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ul className="divide-y divide-border/60">
          {archived.map((portfolio) => (
            <li
              key={portfolio.id}
              className="flex items-center justify-between gap-3 px-2 py-2.5 text-muted-foreground"
            >
              <div className="min-w-0">
                <p className="truncate font-medium text-sm">{portfolio.name}</p>
                <p className="text-xs tabular-nums">
                  {uiText.rich('sentence_ca27bba1c113', {
                    v0: humanize(portfolio.objective, uiText),
                    v1: memberCountLabel(
                      portfolio.adset_count,
                      portfolioPlatforms(portfolio.platforms),
                    ),
                    v2: () => (
                      <span
                        {...figureProps(
                          `portfolios.archived.${portfolio.id}.daily`,
                          portfolioPlanPerDay(portfolio),
                          currency,
                        )}
                      >
                        {formatCurrency(portfolioPlanPerDay(portfolio), currency, uiLocale)}
                      </span>
                    ),
                  })}
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-7 shrink-0 gap-1.5 px-2 text-xs"
                disabled={restore.isPending}
                onClick={() => restore.mutate({ portfolio_id: portfolio.id, name: portfolio.name })}
              >
                <RotateCcw className="size-3.5" aria-hidden />
                {uiText('restore_a76e13b')}
              </Button>
            </li>
          ))}
        </ul>
        {restore.isError ? (
          <p className="px-2 pt-1 text-destructive text-xs">
            {restore.error instanceof Error
              ? restore.error.message
              : uiText('could_not_restore_ee97850')}
          </p>
        ) : null}
      </CollapsibleContent>
    </Collapsible>
  );
}

export function OptimizerPortfolios({
  brandId,
  adAccountId,
  portfolios,
  currency,
  onCreate,
  onOpenDetail,
  onPrefetchPortfolio,
  brandGroups,
  brandPortfolioCount,
  planOpen,
  onOpenAcrossAccounts,
}: OptimizerPortfoliosProps) {
  const uiText = useTranslations('scale');
  // An account with no portfolios while others hold some opens on the others: "Portfolios (0)"
  // with the rows one toggle away reads as "none". The person's own pick always wins.
  const [pickedScope, setScope] = useState<PortfolioBrowseScope | null>(null);
  const scope: PortfolioBrowseScope =
    pickedScope ?? (portfolios.length === 0 && brandPortfolioCount > 0 ? 'brand' : 'account');
  // The SAME query keys the Overview warms, so arriving from there is a cache hit and this
  // view never asks twice. No approvals read beside them: the lead line prints figures, and
  // only a candidate's STATE moves under an approval.
  const accountRead = useOptimizerAccountRead(brandId, adAccountId);
  const { leads } = useMemo(
    () => portfolioLeads(accountRead.data?.read?.candidates ?? []),
    [accountRead.data?.read?.candidates],
  );
  const portfolioIds = useMemo(() => portfolios.map((portfolio) => portfolio.id), [portfolios]);
  const efficiency = useOptimizerPortfolioEfficiency(portfolioIds);
  const pacingById = useOptimizerPortfolioPacing(portfolios);
  // The same headline figure the Overview rows and the portfolio hero print (portfolioFigure.ts).
  const {
    figures: windows,
    goals,
    pending: figuresPending,
  } = usePortfolioFigures({
    brandId,
    adAccountId,
    portfolios,
    series: efficiency.series,
  });
  // Offering "All accounts" when it shows exactly the same rows is noise, so the toggle
  // appears only once the account filter is genuinely holding portfolios back.
  const hasOtherAccountPortfolios = brandPortfolioCount > portfolios.length;
  const browsingBrand = scope === 'brand' && hasOtherAccountPortfolios;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <h3 className="font-semibold text-sm tracking-tight">
            {uiText.rich('sentence_1f16d9c87278', {
              v0: browsingBrand ? brandPortfolioCount : portfolios.length,
            })}
          </h3>
          {hasOtherAccountPortfolios ? (
            <ToggleGroup
              type="single"
              size="sm"
              variant="outline"
              value={scope}
              onValueChange={(value) => {
                if (value) setScope(value as PortfolioBrowseScope);
              }}
              aria-label={uiText('portfolio_scope_c53be86')}
            >
              <ToggleGroupItem value="account" className="h-7 px-2 text-xs">
                {uiText('this_account_7c18ebb')}
              </ToggleGroupItem>
              <ToggleGroupItem value="brand" className="h-7 px-2 text-xs">
                {uiText.rich('sentence_0eb23e66cb00', { v0: brandPortfolioCount })}
              </ToggleGroupItem>
            </ToggleGroup>
          ) : null}
        </div>
        <Button type="button" size="sm" variant="default" className="gap-1.5" onClick={onCreate}>
          <Plus className="size-4" aria-hidden />
          {uiText('new_portfolio_2ea4a33')}
        </Button>
      </div>

      {browsingBrand ? (
        <OptimizerPortfolioBrowser
          groups={brandGroups}
          planOpen={planOpen}
          onOpen={onOpenAcrossAccounts}
        />
      ) : (
        <>
          <div
            data-figures-pending={figuresPending || efficiency.pending ? 'true' : 'false'}
            data-testid="portfolio-table"
          >
            {portfolios.length > 0 ? <PortfolioTableHeader labels={tableLabels(uiText)} /> : null}
            {portfolios.map((portfolio) => (
              <PortfolioTableRow
                key={portfolio.id}
                portfolio={portfolio}
                currency={portfolioCurrency(portfolio, currency)}
                goal={goals.get(portfolio.id) ?? null}
                window={windows.get(portfolio.id) ?? null}
                pacing={pacingById.get(portfolio.id) ?? null}
                lead={leads.get(portfolio.id) ?? null}
                onOpenDetail={onOpenDetail}
                onPrefetch={
                  onPrefetchPortfolio ? () => onPrefetchPortfolio(portfolio.id) : undefined
                }
              />
            ))}
          </div>

          <ArchivedPortfolios brandId={brandId} adAccountId={adAccountId} currency={currency} />
        </>
      )}
    </div>
  );
}
