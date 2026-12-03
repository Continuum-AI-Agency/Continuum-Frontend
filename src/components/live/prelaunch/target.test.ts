import { describe, expect, it } from 'bun:test';
import { type ExecutableFormData, liveModuleSchema } from '@continuum/contracts';
import executableRecorded from '../executable/__fixtures__/recorded.json';
import { prelaunchTargetFromForm } from './target';

const dataOf = (name: keyof typeof executableRecorded): ExecutableFormData =>
  liveModuleSchema.parse(executableRecorded[name]).envelope.data as ExecutableFormData;

describe('prelaunchTargetFromForm on recorded executable forms', () => {
  it('reads a campaign draft as a paid create with its name, account and daily budget', () => {
    const data = dataOf('campaignDraftPreview');
    const values = Object.fromEntries(data.fields.map((f) => [f.key, f.value]));
    expect(prelaunchTargetFromForm('paid-campaign-draft', data, values)).toEqual({
      kind: 'paid',
      level: 'campaign',
      intent: 'create',
      name: values['campaign.name'] as string,
      adAccountId: values.ad_account_id as string,
      budget: { amount: Number(values['campaign.daily_budget']), type: 'daily' },
    });
  });

  it('reads a budget change against what the field held before, and a draft id as an organic review', () => {
    const data: ExecutableFormData = {
      fields: [
        {
          key: 'entity_type',
          label: { es: 'Nivel', en: 'Level' },
          kind: 'select',
          required: true,
          value: 'campaign',
        },
        {
          key: 'entity_id',
          label: { es: 'Campaña', en: 'Campaign' },
          kind: 'entity',
          required: true,
          value: 'c1',
        },
        {
          key: 'changes.daily_budget',
          label: { es: 'Presupuesto', en: 'Budget' },
          kind: 'currency',
          required: true,
          value: '500',
        },
      ],
    } as ExecutableFormData;
    const values = { entity_type: 'campaign', entity_id: 'c1', 'changes.daily_budget': '800' };
    expect(prelaunchTargetFromForm('paid-entity-budget', data, values)).toMatchObject({
      intent: 'budget_change',
      campaignId: 'c1',
      budget: { amount: 800, type: 'daily', currentAmount: 500 },
    });
    expect(prelaunchTargetFromForm('approve-draft', data, { draftId: 'd1' })).toEqual({
      kind: 'organic',
      draftId: 'd1',
    });
  });

  it('returns null where there is nothing for the review to judge', () => {
    const data = dataOf('guardrailReceipt');
    expect(prelaunchTargetFromForm('paid-spend-guardrails-edit', data, {})).toBeNull();
    expect(prelaunchTargetFromForm('paid-entity-pause', data, {})).toBeNull();
    expect(prelaunchTargetFromForm('approve-draft', data, {})).toBeNull();
    expect(
      prelaunchTargetFromForm('paid-entity-budget', data, {
        entity_type: 'ad',
        'changes.daily_budget': '',
      }),
    ).toBeNull();
  });
});
