// ---------------------------------------------------------------------------
// meta_cost_cap: the portfolio CPA goal as the cost cap on Meta — G07's twin for Meta ad sets.
//
// A portfolio has ONE CPA goal, and its "use this goal as the cost cap on the ad platforms"
// checkbox decides what this rule does:
//
//   OFF (the default)  silent: no proposal and no abstention. The goal is only measured.
//   ON                 for each enrolled ad set ALREADY bidding COST_CAP whose cost cap differs
//                      from the goal, propose setting it to the goal — a capped step when the gap
//                      is over the portfolio's per-cycle limit — as a set_bid_target on the ad
//                      set's `bid_amount` (field bid_amount_minor).
//
// Meta's bid rules (Marketing API, Ad Set and Campaign references):
//
//   COST_CAP                  `bid_amount` is the AVERAGE cost per optimization event Meta keeps
//                             the ad set at or under ("target cost"). This is the portfolio CPA
//                             goal's twin, and the only strategy this rule writes.
//   LOWEST_COST_WITH_BID_CAP  `bid_amount` caps EACH AUCTION BID, not the average cost per result.
//                             Setting it to a CPA goal would mean something else entirely, and
//                             switching it to COST_CAP changes the strategy: abstain, a human call.
//   LOWEST_COST_WITHOUT_CAP   no amount at all ("highest volume"). Giving it a cost cap means
//                             switching its strategy to COST_CAP — a change of how it bids, not a
//                             cap move (the Meta twin of G07's Maximize Conversions with no
//                             target): abstain by name.
//   LOWEST_COST_WITH_MIN_ROAS a ROAS floor, not a cost: abstain the same way.
//
//   Where the strategy lives: under ABO (each ad set owns its daily/lifetime budget) the AD SET
//   holds bid_strategy. Under CBO (Advantage campaign budget: the CAMPAIGN holds the budget) the
//   CAMPAIGN holds bid_strategy and Meta omits it on the ad set. In both cases `bid_amount` lives
//   on the AD SET — the Campaign object has no bid_amount — so the write is always the ad set's.
//   A campaign-level portfolio enrolls campaigns, not their ad sets, so it abstains.
//
//   Units: `bid_amount` is an integer in the account currency's minimum denomination (cents for
//   MXN/USD, the unit itself for JPY/KRW — metaCurrencyOffset). A bid change is a "significant
//   edit": Meta may send the ad set back into learning, so no change while it learns and one
//   change per META_COST_CAP_COOLDOWN_DAYS.
//
// Pure and synchronous: what it needs is read by the cycle (the ad sets' live bid settings,
// this service's own last bid change per ad set) and handed in.
// ---------------------------------------------------------------------------

import {
  formatMoney,
  type MetaCostCapCard,
  metaCurrencyOffset,
  type OptimizerAction,
  OptimizerActionSchema,
  PlatformCardSchema,
  type PlatformEntityRef,
} from '@continuum/contracts';
import type { AdSetSnapshot } from '../types';
import { BID_TARGET_MAX_CHANGE_PER_CYCLE } from './signalRules';

/** The persisted trigger is `signal:meta_cost_cap`, admitted by the trigger check's LIKE arm. */
export const META_COST_CAP_RULE = 'meta_cost_cap';

/** A cost cap changed less than this many days ago is not moved again: Meta's learning phase
 *  after a significant edit runs about a week (50 optimization events in 7 days). */
export const META_COST_CAP_COOLDOWN_DAYS = 7;

/** One ad set's bid settings as Meta holds them right now (GET /{adset}?fields=bid_strategy,
 *  bid_amount,status,daily_budget,lifetime_budget,campaign{id,name,bid_strategy,daily_budget,
 *  lifetime_budget}). */
export type MetaBidSetting = {
  adsetId: string;
  /** The ad set's own configured status (ACTIVE, PAUSED, …). */
  status: string | null;
  /** The ad set's own bid_strategy; Meta omits it under CBO. */
  adsetBidStrategy: string | null;
  /** The ad set's bid_amount in minor units; null when it holds none. */
  bidAmountMinor: number | null;
  campaignId: string | null;
  campaignName: string | null;
  campaignBidStrategy: string | null;
  /** True when the campaign holds the budget (CBO): the campaign then holds the strategy. */
  campaignBudget: boolean;
};

/** The strategy Meta applies to this ad set: the campaign's under CBO, the ad set's under ABO. */
export function effectiveBidStrategy(setting: MetaBidSetting): string | null {
  return setting.campaignBudget
    ? (setting.campaignBidStrategy ?? setting.adsetBidStrategy)
    : setting.adsetBidStrategy;
}

export type MetaCostCapContext = {
  /** optimizer.portfolios.goal_as_platform_cost_cap. Only true lets this rule speak. */
  goalAsPlatformCostCap: boolean;
  /** The portfolio level: only an ad-set portfolio enrolls the entities that hold bid_amount. */
  level: 'adset' | 'campaign';
  /** The Meta ad account, without act_. */
  accountId: string;
  /** The portfolio's CPA goal and the currency it is priced in; null when it sets none. */
  cpaTarget: { amount: number; currency: string } | null;
  /** The ad account's currency, as Meta reports it; null when unknown. */
  accountCurrency: string | null;
  /** optimizer.portfolios.max_change_pct_per_cycle; absent/null ⇒ BID_TARGET_MAX_CHANGE_PER_CYCLE,
   *  the same bound the action executor enforces. */
  maxChangePctPerCycle?: number | null;
  /** The cycle's clock, ISO instant. */
  now: string;
  /** The live bid settings by ad set id; null when the cycle did not read them, and
   *  `unreadReason` says why. */
  bidSettings: ReadonlyMap<string, MetaBidSetting> | null;
  unreadReason?: string;
  /** When this service last changed each ad set's cost cap (apply_audits, scope bid_target). */
  lastChangedAt: ReadonlyMap<string, string>;
};

export type MetaCostCapRecommendation = {
  rule: typeof META_COST_CAP_RULE;
  platform: 'meta';
  entity: PlatformEntityRef;
  subject_key: string;
  platform_card: MetaCostCapCard;
  action: OptimizerAction;
  needsApproval: true;
  severity: 'medium';
  reason: string;
};

export type MetaCostCapAbstention = {
  rule: typeof META_COST_CAP_RULE;
  entityId: string | null;
  reason: string;
};

export type MetaCostCapEvaluation = {
  recommendations: MetaCostCapRecommendation[];
  abstentions: MetaCostCapAbstention[];
};

const DAY_MS = 86_400_000;
const SETTING = 'Meta cost cap (bid setting)';

/** The goal itself when it is within `limit` (a fraction of `current`) of the current cap;
 *  otherwise `limit` toward it, rounded to the minor unit TOWARD `current`, so the move never
 *  exceeds the bound the executor checks. */
export function stepTowardMinor(current: number, goal: number, limit: number): number {
  if (Math.abs(goal - current) <= current * limit + 1e-9) return goal;
  return goal > current
    ? Math.floor(current * (1 + limit) + 1e-9)
    : Math.ceil(current * (1 - limit) - 1e-9);
}

type SnapshotNames = Pick<AdSetSnapshot, 'id' | 'name' | 'campaignName' | 'learningPhase'>;

export function evaluateMetaCostCap(
  snapshots: readonly SnapshotNames[],
  context: MetaCostCapContext,
): MetaCostCapEvaluation {
  const out: MetaCostCapEvaluation = { recommendations: [], abstentions: [] };
  if (context.goalAsPlatformCostCap !== true || snapshots.length === 0) return out;
  const abstain = (entityId: string | null, reason: string) =>
    out.abstentions.push({ rule: META_COST_CAP_RULE, entityId, reason });

  if (context.level !== 'adset') {
    abstain(
      null,
      `a campaign-level portfolio enrolls campaigns, and Meta keeps the ${SETTING} on each ad set (bid_amount), never on the campaign; set it per ad set in Ads Manager or enroll the ad sets.`,
    );
    return out;
  }
  if (!context.bidSettings) {
    abstain(
      null,
      `the ad sets' bid settings were not read this cycle (${context.unreadReason ?? 'no read'}), so no ${SETTING} is proposed.`,
    );
    return out;
  }
  const currency = context.accountCurrency;
  const goal = context.cpaTarget;
  const limit = context.maxChangePctPerCycle ?? BID_TARGET_MAX_CHANGE_PER_CYCLE;
  const now = Date.parse(context.now);

  for (const snapshot of snapshots) {
    const name = snapshot.name ?? `ad set ${snapshot.id}`;
    const setting = context.bidSettings.get(snapshot.id);
    if (!setting) {
      abstain(
        snapshot.id,
        `${name}: its bid settings were not read, so its ${SETTING} is not set.`,
      );
      continue;
    }
    const strategy = effectiveBidStrategy(setting);
    const owner = setting.campaignBudget
      ? ` (its campaign ${setting.campaignName ?? setting.campaignId ?? 'budget'} holds the bid strategy under campaign budget)`
      : '';
    if (strategy !== 'COST_CAP') {
      abstain(
        snapshot.id,
        strategy === 'LOWEST_COST_WITH_BID_CAP'
          ? `${name} bids LOWEST_COST_WITH_BID_CAP${owner}: its bid_amount caps each auction bid, not the average cost per result, so it is not set to the portfolio CPA goal. Switching it to COST_CAP would change its bid strategy; that needs a human.`
          : `${name} bids ${strategy ?? 'with no bid strategy read'}${owner}, with no ${SETTING}. Setting the portfolio CPA goal as its cost cap would switch its bid strategy to COST_CAP; that needs a human.`,
      );
      continue;
    }
    if (!currency) {
      abstain(
        snapshot.id,
        `${name}: the ad account currency is unknown, so the portfolio CPA goal cannot be set as its ${SETTING}.`,
      );
      continue;
    }
    if (!goal || !(goal.amount > 0)) {
      abstain(
        snapshot.id,
        `${name}: the portfolio has no CPA goal in ${currency}, so there is no cost cap to set as its ${SETTING}.`,
      );
      continue;
    }
    if (goal.currency !== currency) {
      abstain(
        snapshot.id,
        `${name}: the portfolio CPA goal is in ${goal.currency} and the ad account bills in ${currency}, so its ${SETTING} is not set to it; that needs a human.`,
      );
      continue;
    }
    if (setting.bidAmountMinor == null || !(setting.bidAmountMinor > 0)) {
      abstain(
        snapshot.id,
        `${name} bids COST_CAP but Meta reported no bid_amount, so there is no ${SETTING} to move.`,
      );
      continue;
    }
    const offset = metaCurrencyOffset(currency);
    const goalMinor = Math.round(goal.amount * offset);
    const currentMinor = setting.bidAmountMinor;
    if (currentMinor === goalMinor) continue;
    if (setting.status !== 'ACTIVE') {
      abstain(
        snapshot.id,
        `${name} is ${setting.status ?? 'of unknown status'}, not ACTIVE; its ${SETTING} is not touched.`,
      );
      continue;
    }
    if (snapshot.learningPhase === true) {
      abstain(
        snapshot.id,
        `${name} is in Meta's learning phase; its ${SETTING} waits until it has learned.`,
      );
      continue;
    }
    const last = context.lastChangedAt.get(snapshot.id);
    const sinceChange = last ? Math.max(0, Math.floor((now - Date.parse(last)) / DAY_MS)) : null;
    if (sinceChange !== null && sinceChange < META_COST_CAP_COOLDOWN_DAYS) {
      abstain(
        snapshot.id,
        `${name}'s ${SETTING} changed ${sinceChange} days ago; Meta relearns after a bid change, so it waits ${META_COST_CAP_COOLDOWN_DAYS} days before the next step toward the portfolio CPA goal.`,
      );
      continue;
    }
    if (!(limit > 0)) {
      abstain(
        snapshot.id,
        `${name}: the portfolio's per-cycle change limit is 0%, so its ${SETTING} cannot move toward the portfolio CPA goal.`,
      );
      continue;
    }
    const proposedMinor = stepTowardMinor(currentMinor, goalMinor, limit);
    const isStep = proposedMinor !== goalMinor;
    const current = currentMinor / offset;
    const proposed = proposedMinor / offset;
    const entity: PlatformEntityRef = {
      platform: 'meta',
      level: 'group',
      nativeLevel: 'adset',
      id: snapshot.id,
      accountId: context.accountId,
      ...(snapshot.name ? { name: snapshot.name } : {}),
    };
    const card: MetaCostCapCard = {
      variant: 'meta_cost_cap',
      ad_set_name: name,
      campaign_name: setting.campaignName ?? snapshot.campaignName ?? null,
      currency,
      strategy_owner: setting.campaignBudget ? 'campaign' : 'adset',
      current_cap: current,
      proposed_cap: proposed,
      portfolio_goal: goal.amount,
      max_change_pct: limit,
      days_since_last_change: sinceChange,
    };
    const action: OptimizerAction = {
      kind: 'set_bid_target',
      ref: entity,
      field: 'bid_amount_minor',
      expected: currentMinor,
      target: proposedMinor,
    };
    const parsedCard = PlatformCardSchema.safeParse(card);
    const parsedAction = OptimizerActionSchema.safeParse(action);
    if (!parsedCard.success || !parsedAction.success) {
      const issue = !parsedCard.success
        ? parsedCard.error.issues[0]
        : parsedAction.error?.issues[0];
      abstain(
        snapshot.id,
        `the meta_cost_cap finding failed its contract (${issue?.path.join('.')}: ${issue?.message}); not shown`,
      );
      continue;
    }
    out.recommendations.push({
      rule: META_COST_CAP_RULE,
      platform: 'meta',
      entity,
      subject_key: 'cost_cap',
      platform_card: card,
      action,
      needsApproval: true,
      severity: 'medium',
      reason:
        `The portfolio uses its ${formatMoney(goal.amount, currency, { distinguishFrom: current })} CPA goal as the platforms' cost cap. ` +
        `Set the ${SETTING} of ${name} from ${formatMoney(current, currency, { distinguishFrom: [goal.amount, proposed] })} to ${formatMoney(proposed, currency, { distinguishFrom: [goal.amount, current] })}` +
        (isStep ? ` (a ${Math.round(limit * 100)}% step toward the goal).` : ', the goal.'),
    });
  }
  return out;
}
