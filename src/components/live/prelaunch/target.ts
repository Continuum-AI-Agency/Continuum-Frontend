// Pre-launch — which write an executable form is about to confirm, as the target the review reads.
//
// The form holds strings keyed by the tool's own places (`campaign.name`, `changes.daily_budget`).
// This reads them into a `PrelaunchTarget` for the executable types whose confirm creates or
// changes something the audience will see or spend; any other type (pause, audiences, rules…)
// returns null, because there is nothing for this review to judge — never an empty "all green".

import type { ExecutableFormData, PrelaunchBudget, PrelaunchTarget } from '@continuum/contracts';

type Values = Record<string, string | null | undefined>;

const text = (values: Values, key: string): string | undefined => {
  const value = values[key]?.trim();
  return value ? value : undefined;
};

const amount = (raw: string | null | undefined): number | undefined => {
  if (raw === null || raw === undefined || raw.trim() === '') return undefined;
  const value = Number(raw.replace(/,/g, ''));
  return Number.isFinite(value) && value > 0 ? value : undefined;
};

const dailyBudget = (
  values: Values,
  key: string,
  current?: string | null,
): PrelaunchBudget | undefined => {
  const next = amount(values[key]);
  if (next === undefined) return undefined;
  const before = amount(current);
  return {
    amount: next,
    type: 'daily',
    ...(before === undefined ? {} : { currentAmount: before }),
  };
};

const copies = (values: Values, keys: readonly string[]): string[] | undefined => {
  const found = keys.flatMap((key) => text(values, key) ?? []);
  return found.length > 0 ? found : undefined;
};

/** What the field held before the person edited it. */
const before = (data: ExecutableFormData, key: string): string | null | undefined => {
  const field = data.fields.find((f) => f.key === key);
  return field ? (field.current !== undefined ? field.current : field.value) : undefined;
};

const ENTITY_LEVELS = ['campaign', 'adset', 'ad'] as const;

export function prelaunchTargetFromForm(
  type: string,
  data: ExecutableFormData,
  values: Values,
): PrelaunchTarget | null {
  const adAccountId = text(values, 'ad_account_id');
  switch (type) {
    case 'paid-campaign-draft': {
      const budget = dailyBudget(values, 'campaign.daily_budget');
      return {
        kind: 'paid',
        level: 'campaign',
        intent: 'create',
        name: text(values, 'campaign.name'),
        ...(adAccountId ? { adAccountId } : {}),
        ...(budget ? { budget } : {}),
      };
    }
    case 'paid-adset-draft': {
      const budget = dailyBudget(values, 'adset.daily_budget');
      const campaignId = text(values, 'campaign_id');
      return {
        kind: 'paid',
        level: 'adset',
        intent: 'create',
        name: text(values, 'adset.name'),
        ...(adAccountId ? { adAccountId } : {}),
        ...(campaignId ? { campaignId } : {}),
        ...(budget ? { budget } : {}),
      };
    }
    case 'paid-ad-draft': {
      const copy = copies(values, ['ad.primary_text', 'ad.headline']);
      return {
        kind: 'paid',
        level: 'ad',
        intent: 'create',
        name: text(values, 'ad.name'),
        ...(adAccountId ? { adAccountId } : {}),
        ...(copy ? { copy } : {}),
      };
    }
    case 'paid-ad-copy': {
      const copy = copies(values, ['changes.primary_text', 'changes.headline']);
      return copy ? { kind: 'paid', level: 'ad', intent: 'edit', copy } : null;
    }
    case 'paid-entity-budget': {
      const level = ENTITY_LEVELS.find((l) => l === text(values, 'entity_type'));
      const budget = dailyBudget(
        values,
        'changes.daily_budget',
        before(data, 'changes.daily_budget'),
      );
      const entityId = text(values, 'entity_id');
      if (!level || !budget) return null;
      return {
        kind: 'paid',
        level,
        intent: 'budget_change',
        ...(adAccountId ? { adAccountId } : {}),
        ...(level === 'campaign' && entityId ? { campaignId: entityId } : {}),
        budget,
      };
    }
    case 'approve-draft':
    case 'publish-now': {
      const draftId = text(values, 'draftId');
      return draftId ? { kind: 'organic', draftId } : null;
    }
    default:
      return null;
  }
}
