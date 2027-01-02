import type { useTranslations as ScaleTranslationHook } from 'next-intl';
import type { UiLocale } from '@/i18n/config';

type ScaleCopy = ReturnType<typeof ScaleTranslationHook<'scale'>>;

// The line a portfolio opens on: its name, how it runs, when it was last read, how many ad
// sets it holds, and its fixed facts (objective, budget, target, window, strategy) as chips
// that open Manage. Everything the line says is decided here so it is testable against the
// real optimizer-status bodies (heroHeaderModel.test.ts); the component only draws it.
//
// This file used to be vitalsModel.ts and also decided six vital-sign rows, each a full-width
// green/red band. Performance+ redesign, stage 2 (docs/performance-plus-redesign/index.html):
// the bands are gone and the figures they carried now live in the headline sentences and the
// four tiles (./headlineModel). The header is what survived.

import type {
  BriefGrowth,
  OptimizationMetricDefinition,
  ParsedCycleRunReport,
  PortfolioListItem,
} from '@continuum/contracts';
import { formatCurrency, humanize } from '../../format';
import { resultWords } from '../account/overviewModel';
import { portfolioPlanPerDay } from '../portfolioPlan';
import { rosterLine, rosterTone, staleLine } from '../portfolioStaleness';
import { type GoalMismatch, goalMismatchOf } from './goalMismatch';

/** What the header opens in Manage: the five settings its chips name, and the ad-set roster. */
export type HeroSetting = 'strategy' | 'objective' | 'target' | 'budget' | 'window' | 'roster';

/**
 * Ad sets bidding for a different result than the portfolio measures. All of them → the
 * portfolio moves nothing, and the fix is its objective; some → the fix is the roster
 * (changing the objective would strand the rest).
 */
export type HeroMismatch = Pick<
  GoalMismatch,
  'scope' | 'mismatched' | 'total' | 'bought' | 'measures'
> & {
  actions: Array<{ setting: HeroSetting; label: string; primary: boolean }>;
};

export type HeroHeader = {
  name: string;
  mode: { label: string; tone: 'good' | 'warn' | 'line' | 'idle' } | null;
  freshness: { text: string; stale: boolean } | null;
  roster: { text: string; tone: 'bad' | 'warn' } | null;
  /** "9 conjuntos" — null when the roster is unknown. */
  adsets: string | null;
  chips: Array<{ setting: HeroSetting; label: string; value: string }>;
  mismatch: HeroMismatch | null;
  secondary: { kind: 'stop' | 'resume' | 'review'; label: string } | null;
};

export type HeroPortfolio = Pick<
  PortfolioListItem,
  | 'name'
  | 'mode'
  | 'objective'
  | 'apply_mode'
  | 'autopilot_paused'
  | 'cpa_target'
  | 'daily_total'
  | 'budget_source'
  | 'conserved_daily_total'
  | 'lookback_window'
  | 'next_realloc_at'
  | 'stale_for_days'
  | 'last_actual_cycle_at'
  | 'roster_state'
  | 'roster_absent_since'
  | 'roster_missing_count'
  | 'adset_count'
>;

const count = (n: number): string =>
  new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(n);

function singular(resultLabel: string): string {
  const word = resultLabel.toLowerCase();
  return word.endsWith('s') ? word.slice(0, -1) : word;
}

/** "Sep 26, 1:03 PM". Date and time are formatted apart: ICU joins them with " at " in
 *  some runtimes and ", " in others, and the line has to read the same everywhere. */
export function dateTime(
  iso: string | null | undefined,
  timeZone?: string,
  uiLocale: UiLocale = 'en',
): string | null {
  if (!iso) return null;
  const at = Date.parse(iso);
  if (Number.isNaN(at)) return null;
  const day = new Intl.DateTimeFormat(uiLocale, { month: 'short', day: 'numeric', timeZone });
  const time = new Intl.DateTimeFormat(uiLocale, { hour: 'numeric', minute: '2-digit', timeZone });
  return `${day.format(at)}, ${time.format(at)}`;
}

export const budgetSourceWords = (
  source: string | null | undefined,
  uiTranslate?: ScaleCopy,
): string =>
  uiTranslate
    ? uiTranslate('portfolioBudgetSource', { source: source ?? 'other' })
    : source === 'fixed'
      ? 'fixed'
      : 'follows spend';

function modeOf(portfolio: HeroPortfolio, uiTranslate?: ScaleCopy): HeroHeader['mode'] {
  switch ((portfolio.apply_mode ?? '').toLowerCase()) {
    case 'autopilot':
      return portfolio.autopilot_paused
        ? {
            label: uiTranslate
              ? uiTranslate('portfolioHeaderMode', { mode: 'stopped' })
              : 'Stopped',
            tone: 'warn',
          }
        : {
            label: uiTranslate
              ? uiTranslate('portfolioHeaderMode', { mode: 'autopilot' })
              : 'Autopilot',
            tone: 'good',
          };
    case 'recommend':
      return {
        label: uiTranslate
          ? uiTranslate('portfolioHeaderMode', { mode: 'recommend' })
          : 'Recommend',
        tone: 'line',
      };
    case 'observe':
      return {
        label: uiTranslate ? uiTranslate('portfolioHeaderMode', { mode: 'observe' }) : 'Observe',
        tone: 'idle',
      };
    default:
      return null;
  }
}

function secondaryOf(portfolio: HeroPortfolio, uiTranslate?: ScaleCopy): HeroHeader['secondary'] {
  if (portfolio.apply_mode === 'autopilot') {
    return portfolio.autopilot_paused
      ? {
          kind: 'resume',
          label: uiTranslate ? uiTranslate('resume_autopilot_05810ef') : 'Resume autopilot',
        }
      : {
          kind: 'stop',
          label: uiTranslate ? uiTranslate('stop_autopilot_1971a79') : 'Stop autopilot',
        };
  }
  if (portfolio.apply_mode === 'recommend')
    return {
      kind: 'review',
      label: uiTranslate ? uiTranslate('review_moves_df726ba') : 'Review moves',
    };
  return null;
}

function mismatchOf(
  report: ParsedCycleRunReport | null,
  measures: string,
  uiTranslate?: ScaleCopy,
): HeroHeader['mismatch'] {
  const found = goalMismatchOf({ report, measures }, uiTranslate);
  if (!found) return null;
  const remove = {
    setting: 'roster',
    label: uiTranslate ? uiTranslate('remove_these_ad_sets_7837b56') : 'Remove these ad sets',
  } as const;
  return {
    scope: found.scope,
    mismatched: found.mismatched,
    total: found.total,
    bought: found.bought,
    measures: found.measures,
    actions:
      found.scope === 'all'
        ? [
            {
              setting: 'objective',
              label: uiTranslate ? uiTranslate('change_objective_224218f') : 'Change objective',
              primary: true,
            },
            { ...remove, primary: false },
          ]
        : [{ ...remove, primary: false }],
  };
}

/** The product's staleness line, in the header's language. */
function stalenessWords(portfolio: HeroPortfolio, uiTranslate?: ScaleCopy): string | null {
  const line = staleLine(portfolio, uiTranslate);
  if (uiTranslate) return line;
  if (!line) return null;
  const days = portfolio.stale_for_days ?? 0;
  const dayWord = days === 1 ? 'day' : 'days';
  if (portfolio.last_actual_cycle_at) {
    return days === 0 ? 'a cycle was missed today' : `last cycle ${count(days)} ${dayWord} ago`;
  }
  return days === 0 ? 'no cycle yet' : `no cycle in ${count(days)} ${dayWord}`;
}

export function buildHeroHeader(
  args: {
    /** The latest status body: what its cycle held and why. Absent before the first cycle. */
    report?: ParsedCycleRunReport | null;
    portfolio: HeroPortfolio;
    lastCycleAt: string | null;
    growth: BriefGrowth | null;
    metric: OptimizationMetricDefinition;
    currency: string | null;
    timeZone?: string;
  },
  uiTranslate?: ScaleCopy,
  uiLocale: UiLocale = 'en',
): HeroHeader {
  const { portfolio, metric, currency } = args;
  const stale = stalenessWords(portfolio, uiTranslate);
  const updated = dateTime(args.lastCycleAt, args.timeZone, uiLocale);
  const roster = rosterLine(portfolio, uiTranslate, uiLocale);
  const rosterColour = rosterTone(portfolio);
  // With a translator the metric's own result word leads: the growth read's `result_label` is
  // the English metric label ("Leads"), and "$35 / lead" on a Spanish screen is a leak.
  // resultWords answers a kind it has no word for with the label itself, which keeps the
  // growth read's label as before.
  const fallbackLabel = args.growth?.result_label ?? metric.resultLabel;
  const found = uiTranslate ? resultWords(metric.kpiField, fallbackLabel, uiTranslate) : null;
  const words = found && found.many !== fallbackLabel ? found : null;
  const resultLabel =
    words?.many ??
    args.growth?.result_label ??
    (found ? found.many : metric.resultLabel.toLowerCase());
  // A per-thousand kind's word already says so ("thousand impressions").
  const per = words
    ? words.one
    : metric.denominatorMultiplier === 1
      ? singular(resultLabel)
      : `${count(metric.denominatorMultiplier)} ${resultLabel}`;
  // The target is stored per result; the screen reads it in the metric's display unit.
  const target =
    portfolio.cpa_target != null && portfolio.cpa_target > 0
      ? portfolio.cpa_target * metric.denominatorMultiplier
      : null;
  const lookback = portfolio.lookback_window ?? 'd14';
  // The list read carries the roster size; a status body alone has the ad sets its cycle scored.
  const adsets =
    typeof portfolio.adset_count === 'number'
      ? portfolio.adset_count
      : (args.report?.latest_items.length ?? null);
  return {
    name: portfolio.name,
    mode: modeOf(portfolio, uiTranslate),
    freshness: stale
      ? { text: stale, stale: true }
      : updated
        ? {
            text: uiTranslate
              ? uiTranslate('helper_3f58a9be8386', { v0: updated })
              : `Updated ${updated}`,
            stale: false,
          }
        : null,
    roster:
      roster && rosterColour
        ? { text: roster, tone: rosterColour === 'danger' ? 'bad' : 'warn' }
        : null,
    adsets:
      adsets == null
        ? null
        : uiTranslate
          ? uiTranslate('portfolioHeaderAdsets', { count: adsets })
          : `${count(adsets)} ${adsets === 1 ? 'ad set' : 'ad sets'}`,
    chips: [
      {
        setting: 'objective',
        label: uiTranslate ? uiTranslate('objective_3b20adc') : 'Objective',
        value: resultLabel,
      },
      {
        setting: 'budget',
        label: uiTranslate ? uiTranslate('budget_1c6225e') : 'Budget',
        value:
          portfolioPlanPerDay(portfolio) == null
            ? uiTranslate
              ? uiTranslate('portfolioHeaderNotSet')
              : 'not set'
            : uiTranslate
              ? uiTranslate('portfolioHeaderBudget', {
                  amount: formatCurrency(portfolioPlanPerDay(portfolio), currency, uiLocale),
                  source: budgetSourceWords(portfolio.budget_source, uiTranslate),
                })
              : `${formatCurrency(portfolioPlanPerDay(portfolio), currency, uiLocale)}/day · ${budgetSourceWords(portfolio.budget_source)}`,
      },
      {
        setting: 'target',
        label: uiTranslate ? uiTranslate('target_978354d') : 'Target',
        value:
          target == null
            ? uiTranslate
              ? uiTranslate('portfolioHeaderNotSet')
              : 'not set'
            : `${formatCurrency(target, currency, uiLocale)} / ${per}`,
      },
      {
        setting: 'window',
        label: uiTranslate ? uiTranslate('window_19734a1') : 'Window',
        value: uiTranslate
          ? uiTranslate('byPlatformWindow', {
              period: 'no',
              days: Number(lookback.replace(/^d/, '')),
            })
          : `${lookback.replace(/^d/, '')} days`,
      },
      {
        setting: 'strategy',
        label: uiTranslate ? uiTranslate('strategy_6b27710') : 'Strategy',
        value: humanize(portfolio.mode, uiTranslate),
      },
    ],
    mismatch: mismatchOf(args.report ?? null, resultLabel, uiTranslate),
    secondary: secondaryOf(portfolio, uiTranslate),
  };
}
