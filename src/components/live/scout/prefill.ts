// "Avisame si esto cambia" — what a module already says about itself, read as a Scout rule draft:
// the metric it shows, the account / portfolio / campaign / ad set it reads, and its window. Pure;
// a person confirms every field in the form before anything is created (AI suggests, owner approves).

import type {
  LiveModule,
  LiveWatchScopeOption,
  PaidWatchLevel,
  PaidWatchMetric,
  PaidWatchOp,
  PaidWatchWindow,
} from '@continuum/contracts';

/** The metrics Scout can read today (the Backend refuses the rest). */
export const SCOUT_METRICS: readonly PaidWatchMetric[] = [
  'cpl',
  'cpa',
  'cost_per_result',
  'cpc',
  'ctr',
  'cpm',
  'spend',
  'roas',
  'results',
];

const HIGHER_IS_BETTER: ReadonlySet<PaidWatchMetric> = new Set(['ctr', 'roas', 'results']);

export type ScoutScopeRef = { level: PaidWatchLevel; id: string };

export type ScoutDraft = {
  metric: PaidWatchMetric;
  scope: ScoutScopeRef | null;
  window: PaidWatchWindow;
  op: PaidWatchOp;
  threshold: number;
  /** The ad account a campaign / ad set reads through, when the module names it. */
  adAccountId: string | null;
};

const METRIC_ALIASES: Record<string, PaidWatchMetric> = {
  cpl: 'cpl',
  cost_per_lead: 'cpl',
  cpa: 'cpa',
  cost_per_purchase: 'cpa',
  cost_per_result: 'cost_per_result',
  cpr: 'cost_per_result',
  cpc: 'cpc',
  ctr: 'ctr',
  cpm: 'cpm',
  spend: 'spend',
  roas: 'roas',
  results: 'results',
  leads: 'results',
  purchases: 'results',
  conversions: 'results',
};

const metricOf = (value: string | undefined): PaidWatchMetric | null =>
  value ? (METRIC_ALIASES[value.trim().toLowerCase()] ?? null) : null;

/** The module's metric: a param that names one, else a word in its type, else cost per result. */
export function metricOfModule(module: Pick<LiveModule, 'params' | 'type'>): PaidWatchMetric {
  const { params } = module;
  const named = metricOf(params.metric) ?? metricOf(params.goalMetric) ?? metricOf(params.kpi);
  if (named) return named;
  for (const word of module.type.toLowerCase().split(/[-_]/)) {
    const fromType = metricOf(word);
    if (fromType) return fromType;
  }
  return 'cost_per_result';
}

/** The days a window string covers: `d7`, `7d`, `last_7d`, `last_14_days`, `yesterday`. */
function daysOf(value: string | undefined): number | null {
  if (!value) return null;
  const text = value.toLowerCase();
  if (text === 'yesterday' || text === 'today') return 1;
  const match = text.match(/(\d+)/);
  if (!match) return null;
  const days = Number(match[1]);
  return Number.isFinite(days) && days > 0 ? days : null;
}

/** Scout reads 1, 3, 7 or 14 days: the closest window that covers the module's own. */
export function windowOfModule(module: Pick<LiveModule, 'params' | 'spec'>): PaidWatchWindow {
  const days =
    daysOf(module.params.window) ??
    daysOf(module.params.range) ??
    daysOf(module.params.days) ??
    daysOf(module.spec.range);
  if (days === null) return 'd7';
  if (days <= 1) return 'd1';
  if (days <= 3) return 'd3';
  if (days <= 7) return 'd7';
  return 'd14';
}

/** The narrowest scope the module reads: ad set, then campaign, portfolio, account. */
export function scopeOfModule(module: Pick<LiveModule, 'params'>): ScoutScopeRef | null {
  const { params } = module;
  if (params.adsetId) return { level: 'adset', id: params.adsetId };
  if (params.campaignId) return { level: 'campaign', id: params.campaignId };
  if (params.portfolioId) return { level: 'portfolio', id: params.portfolioId };
  if (params.adAccountId) return { level: 'account', id: params.adAccountId };
  return null;
}

/** A Scout rule draft from a module: alert when the metric moves 20% the wrong way. */
export function draftFromModule(
  module: Pick<LiveModule, 'params' | 'type' | 'spec'>,
): ScoutDraft {
  const metric = metricOfModule(module);
  const scope = scopeOfModule(module);
  const window = windowOfModule(module);
  return {
    metric,
    scope,
    // A portfolio is read over 3 days or more.
    window: scope?.level === 'portfolio' && window === 'd1' ? 'd3' : window,
    op: HIGHER_IS_BETTER.has(metric) ? 'change_down_pct' : 'change_up_pct',
    threshold: 20,
    adAccountId: module.params.adAccountId ?? null,
  };
}

const bareAccount = (id: string) => id.replace(/^act_/, '');

/** The brand's own scope option a draft points at (account ids match with or without `act_`). */
export function matchScope(
  options: readonly LiveWatchScopeOption[],
  scope: ScoutScopeRef | null,
): LiveWatchScopeOption | null {
  if (!scope) return null;
  return (
    options.find(
      (option) =>
        option.level === scope.level &&
        (scope.level === 'account'
          ? bareAccount(option.id) === bareAccount(scope.id)
          : option.id === scope.id),
    ) ?? null
  );
}
