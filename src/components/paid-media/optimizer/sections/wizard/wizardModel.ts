import type { useTranslations as ScaleTranslationHook } from 'next-intl';

type ScaleCopy = ReturnType<typeof ScaleTranslationHook<'scale'>>;

// The portfolio wizard's draft and the pure functions around it: what a suggestion seeds,
// what each step still needs, and the ONE place the draft becomes the create request.
//
// Kept DOM-free so the conversions the wizard performs (target per result → stored target,
// typed guardrails → minor units and fractions, a budget typed per day / per month / for the
// flight → period_budget and daily_total, a growth plan typed in percent and days) are
// testable without React, and cannot disagree with what the Manage panel writes for the
// same fields (portfolioFields shares the same contracts helpers).

import type {
  ApplyMode,
  BudgetGranularity,
  OptimizationModeDto,
  OptimizationObjective,
  PlatformCandidateAccount,
  PlatformId,
  PortfolioConfig,
  PortfolioSuggestion,
  SuggestionMember,
  SuggestResult,
  TargetMetric,
} from '@continuum/contracts';
import {
  allowedTargetMetrics,
  budgetFieldsFor,
  flightDays,
  getOptimizationMetricDefinition,
  toMinorUnits,
} from '@continuum/contracts';
import type { UiLocale } from '@/i18n/config';
import { humanize } from '../../format';
import { goalCostCapAvailability } from '../goalCostCap/goalCostCapModel';
import { PLATFORM_NAMES } from '../platforms/platformTabsModel';
import {
  buildConversionDescriptor,
  type ConversionDescriptorDraft,
  EMPTY_DESCRIPTOR_DRAFT,
} from './conversionDescriptor';

export const WIZARD_STEPS = [
  { id: 'start', label: 'Start', hint: 'From a suggestion or from scratch' },
  { id: 'assets', label: 'Assets', hint: 'Ad sets or whole campaigns' },
  { id: 'goal', label: 'Goal', hint: 'Objective, target and mode' },
  { id: 'plan', label: 'Plan & autonomy', hint: 'Flight, budget and who applies' },
] as const;
export type WizardStep = (typeof WIZARD_STEPS)[number]['id'];

export type AssetMode = 'adset' | 'campaign';

export type WizardDraft = {
  source: 'suggestion' | 'scratch' | null;
  suggestionName: string | null;
  name: string;
  objective: OptimizationObjective;
  /**
   * The conversion being bought, when the objective is 'custom'. Ignored for every other
   * objective — and captured HERE rather than left to the Manage panel, because a portfolio
   * created against an event nobody named is already reporting "conversions" by the time
   * anyone opens it.
   */
  conversion: ConversionDescriptorDraft;
  /** Null = the objective's own metric. */
  targetMetric: TargetMetric | null;
  mode: OptimizationModeDto;
  /** Typed target, in the metric's DISPLAY unit (CPM for awareness). Blank = engine default. */
  target: string;
  assetMode: AssetMode;
  adsetIds: string[];
  /** Whole campaigns chosen in campaign mode (their ad sets also land in adsetIds). */
  campaignIds: string[];
  /**
   * The members on other platforms the Assets step lists, ticked or not: what a suggestion
   * proposed ("Leads // All platforms", "Leads // Google Ads only"), or — from scratch — every
   * campaign the brand's other accounts could put in a portfolio. Empty for a Meta-only
   * suggestion and for a brand with Meta only.
   */
  proposedMembers: SuggestionMember[];
  /** Which of `proposedMembers` are selected, by memberKey. All of them, until unticked. */
  memberKeys: string[];
  /** Typed daily total; blank = match the selection's live sum. */
  dailyTotal: string;
  flightFrom: string | null;
  flightTo: string | null;
  /** Typed flight budget in `budgetGranularity` units; blank = unpaced. */
  budgetAmount: string;
  budgetGranularity: BudgetGranularity;
  applyMode: ApplyMode;
  /** Typed in MAJOR units; converted to Meta minor units on create. */
  maxDailyApply: string;
  /** Typed as a whole percent. */
  maxChangePct: string;
  /** Scale plan: whole percent, days, major units. */
  scaleGrowthPct: string;
  scaleCadenceDays: string;
  scaleMaxDaily: string;
  /** "Use this goal as the cost cap on the ad platforms", saved right after the create. */
  goalAsPlatformCostCap: boolean;
};

export const MODE_COPY: Record<OptimizationModeDto, { title: string; body: string }> = {
  efficiency: {
    title: 'Efficiency',
    body: 'Spends up to the plan, never past it. Cuts what costs too much rather than forcing spend.',
  },
  balanced: {
    title: 'Balanced',
    body: 'Keeps the total steady and moves money from the ad sets paying most per result to the ones paying least.',
  },
  scale: {
    title: 'Scale',
    body: 'Grows the budget on a schedule while the portfolio beats its target, then keeps reallocating.',
  },
};

export const DEFAULT_MAX_CHANGE_PCT = '20';
export const DEFAULT_SCALE_GROWTH_PCT = '10';
export const DEFAULT_SCALE_CADENCE_DAYS = '7';

export function emptyDraft(): WizardDraft {
  return {
    source: null,
    suggestionName: null,
    name: '',
    objective: 'purchase',
    conversion: EMPTY_DESCRIPTOR_DRAFT,
    targetMetric: null,
    mode: 'balanced',
    target: '',
    assetMode: 'adset',
    adsetIds: [],
    campaignIds: [],
    proposedMembers: [],
    memberKeys: [],
    dailyTotal: '',
    flightFrom: null,
    flightTo: null,
    budgetAmount: '',
    budgetGranularity: 'daily',
    applyMode: 'recommend',
    maxDailyApply: '',
    maxChangePct: '',
    scaleGrowthPct: '',
    scaleCadenceDays: '',
    scaleMaxDaily: '',
    goalAsPlatformCostCap: false,
  };
}

/** From scratch: every eligible campaign on the brand's other accounts, none ticked. */
export function draftFromScratch(candidates: readonly PlatformCandidateAccount[]): WizardDraft {
  return {
    ...emptyDraft(),
    source: 'scratch',
    proposedMembers: scratchMembers(candidates),
  };
}

/** The from-scratch list as members, in the order the accounts and campaigns arrived. */
export function scratchMembers(
  candidates: readonly PlatformCandidateAccount[],
): SuggestionMember[] {
  return candidates.flatMap((account) =>
    account.candidates.map((candidate) => ({
      platform: account.platform,
      account_id: account.account_id,
      entity_id: candidate.entity_id,
      level: 'campaign' as const,
      ...(candidate.name?.trim() ? { name: candidate.name.trim() } : {}),
      ...(account.currency ? { currency: account.currency } : {}),
      daily_budget: candidate.daily_budget,
      ...(candidate.channel_type ? { channel_type: candidate.channel_type } : {}),
    })),
  );
}

/** Google's advertising_channel_type in a person's words. */
const CHANNEL_TYPE_WORDS: Readonly<Record<string, string>> = {
  SEARCH: 'Search',
  PERFORMANCE_MAX: 'Performance Max',
  SHOPPING: 'Shopping',
  DEMAND_GEN: 'Demand Gen',
  DISPLAY: 'Display',
  VIDEO: 'Video',
  MULTI_CHANNEL: 'App',
};

/** A campaign's type ("Search", "Performance Max"), or null when the member carries none: a
 *  Meta or TikTok member, or one from a suggest edge older than the field. */
export function channelTypeLabel(
  channelType: string | null | undefined,
  uiTranslate?: ScaleCopy,
): string | null {
  if (!channelType) return null;
  const fallback = humanize(channelType.toLowerCase());
  if (uiTranslate) return uiTranslate('wizardChannelType', { type: channelType, fallback });
  return CHANNEL_TYPE_WORDS[channelType] ?? fallback;
}

/** The members' campaign types and how many of each, in the order first seen. A member with no
 *  type is not counted, so a suggestion from an older edge yields none. */
export function channelTypeCounts(
  members: readonly SuggestionMember[],
  uiTranslate?: ScaleCopy,
): { label: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const member of members) {
    const label = channelTypeLabel(member.channel_type, uiTranslate);
    if (label) counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return [...counts.entries()].map(([label, count]) => ({ label, count }));
}

/** "Search 2 · Performance Max 1", or null when no member carries a type. */
export function channelTypeSummary(
  members: readonly SuggestionMember[],
  uiTranslate?: ScaleCopy,
): string | null {
  const counts = channelTypeCounts(members, uiTranslate);
  return counts.length > 0
    ? counts.map(({ label, count }) => `${label} ${count}`).join(' · ')
    : null;
}

/** What the optimizer moves on a campaign outside Meta: its daily budget, never its bids. */
export const BUDGET_LEVER =
  "The lever on these campaigns is each one's daily budget: the optimizer recommends raising or lowering it and leaves bids and targets as they are.";

const normCurrency = (currency: string | null | undefined) =>
  currency?.trim().toUpperCase() || null;

/**
 * The one currency the selection bills in so far, or null when nothing priced is selected.
 * A portfolio holds one currency — optimizer_add_portfolio_members refuses a second — so the
 * first ticked member (or the Meta account, once a Meta ad set is ticked) fixes it.
 */
export function selectionCurrency(
  draft: Pick<WizardDraft, 'adsetIds' | 'campaignIds' | 'proposedMembers' | 'memberKeys'>,
  metaCurrency: string | null | undefined,
): string | null {
  if (hasMetaSelection(draft) && normCurrency(metaCurrency)) return normCurrency(metaCurrency);
  for (const member of selectedMembers(draft)) {
    const currency = normCurrency(member.currency);
    if (currency) return currency;
  }
  return null;
}

/** Why a member cannot join the selection, or null when it can: it bills in another currency
 *  than what is already selected. A ticked member is never blocked — it can always be unticked. */
export function memberBlockReason(
  member: SuggestionMember,
  draft: Pick<WizardDraft, 'adsetIds' | 'campaignIds' | 'proposedMembers' | 'memberKeys'>,
  metaCurrency: string | null | undefined,
  uiTranslate?: ScaleCopy,
): string | null {
  if (draft.memberKeys.includes(memberKey(member))) return null;
  const fixed = selectionCurrency(draft, metaCurrency);
  const own = normCurrency(member.currency);
  if (!fixed || !own || own === fixed) return null;
  return uiTranslate
    ? uiTranslate('helper_c96086b14a8a', { v0: own, v1: fixed })
    : `Bills in ${own}; this portfolio is in ${fixed}.`;
}

/** The selection's currencies when it holds more than one — the step refuses it. */
function mixedCurrencies(
  draft: Pick<WizardDraft, 'adsetIds' | 'campaignIds' | 'proposedMembers' | 'memberKeys'>,
  metaCurrency: string | null | undefined,
): string[] {
  const currencies = new Set<string>();
  if (hasMetaSelection(draft) && normCurrency(metaCurrency)) {
    currencies.add(normCurrency(metaCurrency) as string);
  }
  for (const member of selectedMembers(draft)) {
    const currency = normCurrency(member.currency);
    if (currency) currencies.add(currency);
  }
  return currencies.size > 1 ? [...currencies] : [];
}

/** The ticked members' daily budgets, in the selection's one currency. */
export function selectedMembersBudget(
  draft: Pick<WizardDraft, 'proposedMembers' | 'memberKeys'>,
): number {
  return selectedMembers(draft).reduce((sum, member) => sum + (member.daily_budget ?? 0), 0);
}

/** Digits with an optional decimal point: the only shape a typed amount is read in. */
const PLAIN_AMOUNT = /^(?:\d+(?:\.\d*)?|\.\d+)$/;

/** A typed amount, or null when blank, not positive, or not a plain number. Number.parseFloat
 *  stopped at the first character it could not read, so "1,500" was created as 1 a day and
 *  "1.500,00" as 1.5; an amount with separators, signs or symbols is refused and named in the
 *  step's issues, never guessed. */
export function parseTypedAmount(value: string): number | null {
  const trimmed = value.trim();
  if (!PLAIN_AMOUNT.test(trimmed)) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function num(value: string): number | null {
  return parseTypedAmount(value);
}

/** Something was typed and it is not a plain number. */
function unreadableAmount(value: string): boolean {
  const trimmed = value.trim();
  return trimmed !== '' && !PLAIN_AMOUNT.test(trimmed);
}

function digitsOnly(
  field: string,
  example: string,
  label?: string,
  uiTranslate?: ScaleCopy,
): string {
  if (uiTranslate) return uiTranslate('wizardDigitsOnly', { field: label ?? field, example });
  return `${field}: write it with digits only, like ${example} — no commas, spaces or currency signs.`;
}

/** A suggestion seeds the draft. The target arrives priced per result and is shown in the
 *  metric's display unit; the daily total is the group's live sum (a fact, not a choice). */
export function draftFromSuggestion(suggestion: PortfolioSuggestion): WizardDraft {
  const metric = getOptimizationMetricDefinition(suggestion.objective);
  const target =
    suggestion.cpa_target != null && suggestion.cpa_target > 0
      ? String(Number((suggestion.cpa_target * metric.denominatorMultiplier).toPrecision(6)))
      : '';
  return {
    ...emptyDraft(),
    source: 'suggestion',
    suggestionName: suggestion.name,
    name: suggestion.name,
    objective: suggestion.objective,
    mode: suggestion.mode,
    target,
    assetMode: suggestion.level === 'campaign' ? 'campaign' : 'adset',
    adsetIds: suggestion.level === 'campaign' ? [] : [...suggestion.adset_ids],
    campaignIds: suggestion.level === 'campaign' ? [...suggestion.adset_ids] : [],
    // Meta members are adset_ids above; the other platforms' are pre-selected here.
    proposedMembers: otherPlatformMembers(suggestion),
    memberKeys: otherPlatformMembers(suggestion).map(memberKey),
    dailyTotal: '',
  };
}

/** One member's identity across platforms: the same id can exist on two of them. */
export function memberKey(member: Pick<SuggestionMember, 'platform' | 'account_id' | 'entity_id'>) {
  return `${member.platform}:${member.account_id}:${member.entity_id}`;
}

/** A suggestion's members that live outside Meta. */
export function otherPlatformMembers(suggestion: PortfolioSuggestion): SuggestionMember[] {
  return (suggestion.members ?? []).filter((member) => member.platform !== 'meta');
}

/** The proposed members still ticked, in the order the suggestion gave them. */
export function selectedMembers(
  draft: Pick<WizardDraft, 'proposedMembers' | 'memberKeys'>,
): SuggestionMember[] {
  const keys = new Set(draft.memberKeys);
  return draft.proposedMembers.filter((member) => keys.has(memberKey(member)));
}

/** True when a Meta ad set or campaign is selected — what decides which create the wizard calls. */
export function hasMetaSelection(draft: Pick<WizardDraft, 'adsetIds' | 'campaignIds'>): boolean {
  return draft.adsetIds.length > 0 || draft.campaignIds.length > 0;
}

/** The members as optimizer_add_portfolio_members takes them: the neutral level (a Google
 *  campaign is a campaign, a Meta-shaped 'adset' is a group) and the name the person saw. */
export function memberPayload(members: readonly SuggestionMember[]): {
  platform: PlatformId;
  account_id: string;
  entity_id: string;
  level: 'campaign' | 'group';
  name?: string;
}[] {
  return members.map((member) => ({
    platform: member.platform,
    account_id: member.account_id,
    entity_id: member.entity_id,
    level: member.level === 'campaign' ? 'campaign' : 'group',
    ...(member.name?.trim() ? { name: member.name.trim() } : {}),
  }));
}

/** The account a portfolio with no Meta ad set is hosted on: the first ticked member's.
 *  Null whenever Meta is selected — that portfolio is hosted on the Meta account as always. */
export function platformHost(
  draft: Pick<WizardDraft, 'adsetIds' | 'campaignIds' | 'proposedMembers' | 'memberKeys'>,
): { platform: PlatformId; account_id: string } | null {
  if (hasMetaSelection(draft)) return null;
  const first = selectedMembers(draft)[0];
  return first ? { platform: first.platform, account_id: first.account_id } : null;
}

function counted(count: number, singular: string, plural: string) {
  return `${count} ${count === 1 ? singular : plural}`;
}

/** "3 ad sets" / "2 campaigns" in the page's language when a translator is given. */
function entityCount(kind: 'campaign' | 'adset', count: number, uiTranslate?: ScaleCopy) {
  if (uiTranslate) return uiTranslate('wizardEntityCount', { kind, count });
  return kind === 'campaign'
    ? counted(count, 'campaign', 'campaigns')
    : counted(count, 'ad set', 'ad sets');
}

/** What the portfolio will hold, per platform, in each platform's own unit. */
export function selectionByPlatform(
  draft: Pick<
    WizardDraft,
    'adsetIds' | 'campaignIds' | 'assetMode' | 'proposedMembers' | 'memberKeys'
  >,
  uiTranslate?: ScaleCopy,
): { platform: PlatformId; label: string }[] {
  const out: { platform: PlatformId; label: string }[] = [];
  if (draft.campaignIds.length > 0) {
    out.push({
      platform: 'meta',
      label: `${entityCount('campaign', draft.campaignIds.length, uiTranslate)} · ${entityCount('adset', draft.adsetIds.length, uiTranslate)}`,
    });
  } else if (draft.adsetIds.length > 0) {
    out.push({
      platform: 'meta',
      label: entityCount('adset', draft.adsetIds.length, uiTranslate),
    });
  }
  const counts = new Map<PlatformId, number>();
  for (const member of selectedMembers(draft)) {
    counts.set(member.platform, (counts.get(member.platform) ?? 0) + 1);
  }
  for (const [platform, count] of counts) {
    out.push({ platform, label: entityCount('campaign', count, uiTranslate) });
  }
  return out;
}

/** The Create button: the Meta ad sets as before, plus each other platform's campaigns. */
export function enrollLabel(
  draft: Pick<WizardDraft, 'adsetIds' | 'campaignIds' | 'proposedMembers' | 'memberKeys'>,
  uiTranslate?: ScaleCopy,
): string {
  const parts: string[] = [];
  if (draft.adsetIds.length > 0 || draft.proposedMembers.length === 0) {
    parts.push(entityCount('adset', draft.adsetIds.length, uiTranslate));
  }
  const counts = new Map<PlatformId, number>();
  for (const member of selectedMembers(draft)) {
    counts.set(member.platform, (counts.get(member.platform) ?? 0) + 1);
  }
  for (const [platform, count] of counts) {
    parts.push(
      uiTranslate
        ? uiTranslate('wizardPlatformCampaigns', { count, platform: PLATFORM_NAMES[platform] })
        : `${count} ${PLATFORM_NAMES[platform]} ${count === 1 ? 'campaign' : 'campaigns'}`,
    );
  }
  return uiTranslate
    ? uiTranslate('helper_91ec10708dae', { v0: parts.join(' + ') })
    : `Create & enroll ${parts.join(' + ')}`;
}

/** `proposedMembers` grouped by platform account, in the order the suggestion gave them. */
export function membersByAccount(members: readonly SuggestionMember[]): {
  platform: PlatformId;
  accountId: string;
  members: SuggestionMember[];
}[] {
  const groups: { platform: PlatformId; accountId: string; members: SuggestionMember[] }[] = [];
  for (const member of members) {
    const group = groups.find(
      (entry) => entry.platform === member.platform && entry.accountId === member.account_id,
    );
    if (group) group.members.push(member);
    else
      groups.push({ platform: member.platform, accountId: member.account_id, members: [member] });
  }
  return groups;
}

/** What a cross-platform suggestion card counts per platform ("Meta · 9 ad sets"), or null for
 *  a Meta-only suggestion — whose card is unchanged. */
export function suggestionPlatformCounts(
  suggestion: PortfolioSuggestion,
  uiTranslate?: ScaleCopy,
): { platform: PlatformId; count: number; label: string }[] | null {
  if (!suggestion.by_platform || suggestion.by_platform.length === 0) return null;
  const counts = new Map<PlatformId, number>();
  for (const entry of suggestion.by_platform) {
    counts.set(entry.platform, (counts.get(entry.platform) ?? 0) + entry.members);
  }
  return [...counts.entries()].map(([platform, count]) => {
    const adsets = platform === 'meta' && suggestion.level !== 'campaign';
    if (uiTranslate) {
      return {
        platform,
        count,
        label: entityCount(adsets ? 'adset' : 'campaign', count, uiTranslate),
      };
    }
    const noun = adsets
      ? count === 1
        ? 'ad set'
        : 'ad sets'
      : count === 1
        ? 'campaign'
        : 'campaigns';
    return { platform, count, label: `${count} ${noun}` };
  });
}

/** The objective's own metric unless a still-allowed alternative was chosen. */
/** Whether the create should also tick the cost-cap checkbox: ticked, AND the goal still
 *  qualifies (a box ticked before the objective changed to a CPM is not a request). */
export function goalCostCapRequested(draft: WizardDraft): boolean {
  return (
    draft.goalAsPlatformCostCap &&
    goalCostCapAvailability({ targetMetric: effectiveTargetMetric(draft), goal: num(draft.target) })
      .available
  );
}

export function effectiveTargetMetric(draft: Pick<WizardDraft, 'objective' | 'targetMetric'>) {
  const allowed = allowedTargetMetrics(draft.objective);
  return draft.targetMetric && allowed.includes(draft.targetMetric)
    ? draft.targetMetric
    : draft.objective;
}

export type StepContext = {
  /** Live sum of the selected ad sets' daily budgets. */
  selectedBudgetSum: number;
  /** Selected ad sets held by a portfolio the operator cannot release. */
  blockedCount: number;
  /** The Meta account's currency, which a selected Meta ad set bills in. */
  metaCurrency?: string | null;
};

/** What still blocks leaving a step, in the operator's words. Empty = the step is complete. */
export function stepIssues(
  draft: WizardDraft,
  step: WizardStep,
  ctx: StepContext,
  uiTranslate?: ScaleCopy,
  uiLocale: UiLocale = 'en',
): string[] {
  const issues: string[] = [];
  switch (step) {
    case 'start':
      if (draft.source == null)
        issues.push(
          uiTranslate
            ? uiTranslate('wizardPickSource')
            : 'Pick a suggestion or start from scratch.',
        );
      break;
    case 'assets':
      // A cross-platform suggestion may become a portfolio with no Meta ad set at all.
      if (draft.proposedMembers.length === 0) {
        if (draft.adsetIds.length === 0)
          issues.push(uiTranslate ? uiTranslate('wizardPickAdset') : 'Select at least one ad set.');
      } else if (draft.adsetIds.length === 0 && selectedMembers(draft).length === 0) {
        issues.push(
          uiTranslate ? uiTranslate('wizardPickEntity') : 'Select at least one ad set or campaign.',
        );
      }
      if (ctx.blockedCount > 0) {
        issues.push(
          uiTranslate
            ? uiTranslate('helper_10cc2c30e589', {
                v0: ctx.blockedCount,
                v1: ctx.blockedCount === 1 ? 'ad set is' : 'ad sets are',
              })
            : `${ctx.blockedCount} selected ${ctx.blockedCount === 1 ? 'ad set is' : 'ad sets are'} held by a portfolio you cannot edit.`,
        );
      }
      {
        const mixed = mixedCurrencies(draft, ctx.metaCurrency);
        if (mixed.length > 0) {
          issues.push(
            uiTranslate
              ? uiTranslate('helper_3777c19ab104', {
                  v0: new Intl.ListFormat(uiLocale, { type: 'conjunction' }).format(mixed),
                })
              : `A portfolio holds one currency, and this selection bills in ${mixed.join(' and ')}. Untick one side.`,
          );
        }
      }
      break;
    case 'goal': {
      if (unreadableAmount(draft.target))
        issues.push(digitsOnly('Target', '45.50', uiTranslate?.('target_978354d'), uiTranslate));
      if (draft.objective === 'custom') {
        const built = buildConversionDescriptor(draft.conversion, uiTranslate);
        if ('error' in built) issues.push(built.error);
      }
      if (draft.mode === 'scale') {
        const growth = num(draft.scaleGrowthPct);
        const cadence = num(draft.scaleCadenceDays);
        if (growth == null || cadence == null) {
          issues.push(
            uiTranslate
              ? uiTranslate('wizardScaleInputs')
              : 'Scale mode needs how much to grow by and how often.',
          );
        } else if (growth > 100) {
          issues.push(
            uiTranslate ? uiTranslate('wizardScaleMaxGrowth') : 'Grow by at most 100% per step.',
          );
        }
      }
      break;
    }
    case 'plan': {
      if (draft.name.trim().length === 0)
        issues.push(uiTranslate ? uiTranslate('wizardNameRequired') : 'Give the portfolio a name.');
      if (unreadableAmount(draft.dailyTotal))
        issues.push(
          digitsOnly('Daily budget', '1500', uiTranslate?.('daily_budget_7b0a1f0'), uiTranslate),
        );
      if (unreadableAmount(draft.budgetAmount))
        issues.push(digitsOnly('Budget', '45000', uiTranslate?.('budget_1c6225e'), uiTranslate));
      if (unreadableAmount(draft.maxDailyApply))
        issues.push(
          digitsOnly(
            'Max autopilot spend/day',
            '2400',
            uiTranslate?.('max_autopilot_spend_day_2c9938c'),
            uiTranslate,
          ),
        );
      if (unreadableAmount(draft.maxChangePct))
        issues.push(
          digitsOnly(
            'Max change per cycle',
            '20',
            uiTranslate?.('settingField_max_change_pct_per_cycle'),
            uiTranslate,
          ),
        );
      const daily =
        num(draft.dailyTotal) ?? (ctx.selectedBudgetSum > 0 ? ctx.selectedBudgetSum : null);
      if (daily == null)
        issues.push(
          uiTranslate
            ? uiTranslate('wizardDailyRequired')
            : 'Set a daily budget — the selection has no live budget to match.',
        );
      const hasFlight = Boolean(draft.flightFrom && draft.flightTo);
      const amount = num(draft.budgetAmount);
      if (amount != null && !hasFlight && draft.budgetGranularity !== 'total') {
        // A per-day figure without a flight is just a daily total; only monthly is ambiguous.
        if (draft.budgetGranularity === 'monthly')
          issues.push(
            uiTranslate
              ? uiTranslate('wizardMonthlyFlight')
              : 'A monthly budget needs a flight window to pace over.',
          );
      }
      if (hasFlight && amount == null)
        issues.push(
          uiTranslate
            ? uiTranslate('wizardFlightBudget')
            : 'Give the flight a budget, or clear the dates.',
        );
      if (draft.applyMode === 'autopilot' && platformHost(draft) != null) {
        issues.push(
          uiTranslate
            ? uiTranslate('wizardAutopilotMetaOnly')
            : 'Autopilot writes only to Meta: a portfolio with no Meta ad set runs on recommendations.',
        );
      } else if (draft.applyMode === 'autopilot') {
        if (num(draft.maxDailyApply) == null)
          issues.push(
            uiTranslate
              ? uiTranslate('wizardAutopilotCeiling')
              : 'Autopilot needs a daily spend ceiling.',
          );
        if (num(draft.maxChangePct) == null)
          issues.push(
            uiTranslate
              ? uiTranslate('wizardAutopilotCap')
              : 'Autopilot needs a per-cycle change cap.',
          );
      }
      break;
    }
  }
  return issues;
}

export type CreateContext = {
  currency: string | null | undefined;
  selectedBudgetSum: number;
  level: AssetMode;
};

/** The draft as the create request's config. Every conversion happens here, once. */
export function buildCreateConfig(draft: WizardDraft, ctx: CreateContext): PortfolioConfig {
  const targetMetric = effectiveTargetMetric(draft);
  const metric = getOptimizationMetricDefinition(targetMetric);
  const typedDaily = num(draft.dailyTotal);
  const hasFlight = Boolean(draft.flightFrom && draft.flightTo);
  const amount = num(draft.budgetAmount);
  const plan =
    amount != null
      ? budgetFieldsFor({
          amount,
          granularity: draft.budgetGranularity,
          period_start: draft.flightFrom,
          period_end: draft.flightTo,
        })
      : { daily_total: null, period_budget: null };
  // The daily total: typed, else implied by the plan, else the selection's live sum.
  const dailyTotal = typedDaily ?? plan.daily_total ?? ctx.selectedBudgetSum;
  const target = num(draft.target);
  const growth = num(draft.scaleGrowthPct);
  const cadence = num(draft.scaleCadenceDays);
  const ceiling = num(draft.scaleMaxDaily);
  const maxDaily = num(draft.maxDailyApply);
  const maxPct = num(draft.maxChangePct);

  const conversion =
    draft.objective === 'custom' ? buildConversionDescriptor(draft.conversion) : null;
  // No Meta ad set: the portfolio holds campaigns on a platform nothing applies to, so it is
  // created recommend-only whatever the draft says.
  const metaHosted = platformHost(draft) == null;
  const applyMode: ApplyMode = metaHosted ? draft.applyMode : 'recommend';

  return {
    name: draft.name.trim(),
    objective: draft.objective,
    // Only ever sent with a 'custom' objective, and only once it validates — `stepIssues`
    // refuses the step otherwise, so an invalid one cannot reach here.
    ...(conversion && 'descriptor' in conversion
      ? { conversion_descriptor: conversion.descriptor }
      : {}),
    level: metaHosted ? 'adset' : 'campaign',
    mode: draft.mode,
    apply_mode: applyMode,
    daily_total: Math.round(dailyTotal * 100) / 100,
    // A typed daily total or a plan is a deliberate target; matching the selection is not.
    budget_source: typedDaily != null || plan.daily_total != null ? 'fixed' : 'observed',
    lookback_window: 'd14',
    budget_granularity: draft.budgetGranularity,
    ...(hasFlight && plan.period_budget != null
      ? {
          period_start: draft.flightFrom as string,
          period_end: draft.flightTo as string,
          period_budget: Math.round(plan.period_budget * 100) / 100,
        }
      : {}),
    ...(target != null ? { cpa_target: target / metric.denominatorMultiplier } : {}),
    ...(targetMetric !== draft.objective ? { target_metric: targetMetric } : {}),
    ...(draft.mode === 'scale' && growth != null && cadence != null
      ? {
          scale_growth_pct: Math.min(1, growth / 100),
          scale_cadence_days: Math.round(cadence),
          ...(ceiling != null ? { scale_max_daily: ceiling } : {}),
        }
      : {}),
    ...(applyMode === 'autopilot' && maxDaily != null && maxPct != null
      ? {
          max_daily_apply_minor: toMinorUnits(maxDaily, ctx.currency),
          max_change_pct_per_cycle: maxPct / 100,
        }
      : {}),
  };
}

/** The plan step's live readout: what the typed figures mean for the flight. */
export function planReadout(draft: WizardDraft): {
  days: number | null;
  perDay: number | null;
  total: number | null;
} {
  const days = flightDays(draft.flightFrom, draft.flightTo);
  const amount = num(draft.budgetAmount);
  if (amount == null) return { days, perDay: null, total: null };
  const fields = budgetFieldsFor({
    amount,
    granularity: draft.budgetGranularity,
    period_start: draft.flightFrom,
    period_end: draft.flightTo,
  });
  return { days, perDay: fields.daily_total, total: fields.period_budget };
}

/** Suggested autopilot guardrails from the daily total the portfolio will run on. */
export function suggestedGuardrails(dailyTotal: number): {
  maxDailyApply: string;
  maxChangePct: string;
} {
  return {
    maxDailyApply: dailyTotal > 0 ? String(Math.round(dailyTotal * 1.5)) : '',
    maxChangePct: DEFAULT_MAX_CHANGE_PCT,
  };
}

const ACCOUNT_TITLE: Record<PlatformId, string> = {
  meta: 'Meta',
  google_ads: 'Google Ads',
  tiktok_ads: 'TikTok',
};

/**
 * One line per other-platform account the suggestions did not combine with this Meta account,
 * saying why — instead of a Google account silently missing from them. Joined accounts say
 * nothing; an account with a suggestion of its own says where it went.
 */
export function platformAccountNotes(
  accounts: NonNullable<SuggestResult['platform_accounts']>,
  suggestions: readonly PortfolioSuggestion[],
  metaCurrency: string | null | undefined,
  uiTranslate?: ScaleCopy,
): string[] {
  const notes: string[] = [];
  for (const account of accounts) {
    if (account.status === 'joined') continue;
    const name = `${ACCOUNT_TITLE[account.platform]} account ${account.account_id}`;
    const alone = suggestions.some(
      (suggestion) =>
        !hasMetaMembers(suggestion) &&
        (suggestion.by_platform ?? []).some(
          (entry) => entry.platform === account.platform && entry.account_id === account.account_id,
        ),
    );
    const where = alone
      ? 'it has a suggestion of its own'
      : 'its campaigns are under Start from scratch';
    switch (account.status) {
      case 'no_shared_objective':
        notes.push(
          uiTranslate
            ? uiTranslate('helper_40f35efbce1c', { v0: name, v1: where })
            : `${name} buys different results than this Meta account, so ${where}.`,
        );
        break;
      case 'currency_mismatch':
        notes.push(
          uiTranslate
            ? uiTranslate('helper_8a56a6c5b7a7', {
                v0: name,
                v1: account.currency ?? 'another currency',
                v2: metaCurrency ? ` and this Meta account in ${metaCurrency}` : '',
                v3: where,
              })
            : `${name} bills in ${account.currency ?? 'another currency'}${
                metaCurrency ? ` and this Meta account in ${metaCurrency}` : ''
              }, and a portfolio holds one currency, so ${where}.`,
        );
        break;
      case 'currency_unknown':
        notes.push(
          uiTranslate
            ? uiTranslate('helper_b855e79bedaf', { v0: name })
            : `${name} or this Meta account did not report its currency, so they are not combined.`,
        );
        break;
      case 'read_failed':
        notes.push(
          uiTranslate
            ? uiTranslate('helper_ebec6bff420a', { v0: name })
            : `${name} could not be read just now, so its campaigns are missing here.`,
        );
        break;
    }
  }
  return notes;
}

function hasMetaMembers(suggestion: PortfolioSuggestion): boolean {
  return suggestion.adset_ids.length > 0;
}

export function wizardModeCopy(
  mode: keyof typeof MODE_COPY,
  t: ScaleCopy,
): { title: string; body: string } {
  return { title: t('wizardModeTitle', { mode }), body: t('wizardModeBody', { mode }) };
}
export function wizardSteps(t: ScaleCopy): Array<{ id: WizardStep; label: string; hint: string }> {
  return WIZARD_STEPS.map((step) => ({
    ...step,
    label: t('wizardStepTitle', { step: step.id }),
    hint: t('wizardStepHint', { step: step.id }),
  }));
}
