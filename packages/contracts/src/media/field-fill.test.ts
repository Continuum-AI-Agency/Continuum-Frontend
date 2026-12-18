import { describe, expect, it } from 'bun:test';
import { creativeOperationErrorCodeSchema } from './creative-operations';
import { CUSTOM_FIELD_TYPES, type CustomFieldType, FILLABLE_FIELD_TYPES } from './custom-fields';
import {
  fieldFillAnswerSchemaFor,
  fieldFillReasonSchema,
  fillAssetFieldsRequestSchema,
  fillAssetFieldsResponseSchema,
  listFieldFillJobsRequestSchema,
  MAX_FILL_ASSETS_PER_REQUEST,
} from './field-fill';

const BRAND = '00000000-0000-4000-8000-0000000000b2';
const id = (n: number) => `11111111-1111-4111-8111-${String(n).padStart(12, '0')}`;

const OPTIONS = [
  { id: 'shoes', label: 'Shoes' },
  { id: 'bags', label: 'Bags' },
];

function answerFor(type: CustomFieldType, options: unknown = []) {
  return fieldFillAnswerSchemaFor({ type, options: options as never });
}

describe('fillable types', () => {
  it('is every type but the two people fields', () => {
    expect(FILLABLE_FIELD_TYPES).toEqual(
      CUSTOM_FIELD_TYPES.filter((type) => type !== 'user' && type !== 'user_multi'),
    );
    expect(answerFor('user')).toBeNull();
    expect(answerFor('user_multi')).toBeNull();
  });

  it('has an answer schema for every fillable type', () => {
    for (const type of FILLABLE_FIELD_TYPES) {
      const options = ['single_select', 'multi_select'].includes(type)
        ? OPTIONS
        : type === 'status'
          ? [{ id: 'todo', label: 'To do', color: '#9CA3AF' }]
          : type === 'rating'
            ? {}
            : [];
      expect(answerFor(type, options)).not.toBeNull();
    }
  });
});

describe('the model answer per type', () => {
  it('a select answers with one of its option ids, never a label or a new option', () => {
    const schema = answerFor('single_select', OPTIONS);
    expect(schema?.safeParse({ value: 'shoes', reason: 'a sneaker' }).success).toBe(true);
    expect(schema?.safeParse({ value: 'Shoes', reason: '' }).success).toBe(false);
    expect(schema?.safeParse({ value: 'hats', reason: '' }).success).toBe(false);
  });

  it('a multi-select answers with a list of option ids', () => {
    const schema = answerFor('multi_select', OPTIONS);
    expect(schema?.safeParse({ value: ['shoes', 'bags'], reason: '' }).success).toBe(true);
    expect(schema?.safeParse({ value: ['shoes', 'hats'], reason: '' }).success).toBe(false);
  });

  it('a select with no options cannot be filled', () => {
    expect(answerFor('single_select', [])).toBeNull();
  });

  it('a rating is bounded by its max', () => {
    const schema = answerFor('rating', { max: 3 });
    expect(schema?.safeParse({ value: 3, reason: '' }).success).toBe(true);
    expect(schema?.safeParse({ value: 4, reason: '' }).success).toBe(false);
    expect(answerFor('rating', {})?.safeParse({ value: 5, reason: '' }).success).toBe(true);
  });

  it('a date must be a real ISO date', () => {
    const schema = answerFor('date');
    expect(schema?.safeParse({ value: '2026-12-18', reason: '' }).success).toBe(true);
    expect(schema?.safeParse({ value: '18/12/2026', reason: '' }).success).toBe(false);
  });

  it('text is non-empty and within the field limit', () => {
    const schema = answerFor('text');
    expect(schema?.safeParse({ value: 'A beach at dusk', reason: '' }).success).toBe(true);
    expect(schema?.safeParse({ value: '', reason: '' }).success).toBe(false);
    expect(schema?.safeParse({ value: 'x'.repeat(2001), reason: '' }).success).toBe(false);
  });

  it('a url, a number and a checkbox keep their shapes', () => {
    expect(answerFor('url')?.safeParse({ value: 'https://a.co/x', reason: '' }).success).toBe(true);
    expect(answerFor('url')?.safeParse({ value: 'a.co', reason: '' }).success).toBe(false);
    expect(answerFor('number')?.safeParse({ value: 3.5, reason: '' }).success).toBe(true);
    expect(answerFor('checkbox')?.safeParse({ value: 'yes', reason: '' }).success).toBe(false);
  });

  it('null means "the media does not show it", for every type', () => {
    expect(answerFor('text')?.safeParse({ value: null, reason: 'no text' }).success).toBe(true);
    expect(
      answerFor('single_select', OPTIONS)?.safeParse({ value: null, reason: '' }).success,
    ).toBe(true);
  });
});

describe('requests', () => {
  it('accepts a fill of up to 50 assets with optional fields and overwrite', () => {
    expect(
      fillAssetFieldsRequestSchema.safeParse({
        action: 'fill_asset_fields',
        brandId: BRAND,
        assetIds: Array.from({ length: MAX_FILL_ASSETS_PER_REQUEST }, (_, n) => id(n)),
        fieldIds: [id(900)],
        overwrite: true,
      }).success,
    ).toBe(true);
  });

  it('refuses no assets, too many, duplicates and a non-boolean overwrite', () => {
    const base = { action: 'fill_asset_fields', brandId: BRAND };
    expect(fillAssetFieldsRequestSchema.safeParse({ ...base, assetIds: [] }).success).toBe(false);
    expect(
      fillAssetFieldsRequestSchema.safeParse({
        ...base,
        assetIds: Array.from({ length: 51 }, (_, n) => id(n)),
      }).success,
    ).toBe(false);
    expect(
      fillAssetFieldsRequestSchema.safeParse({ ...base, assetIds: [id(1), id(1)] }).success,
    ).toBe(false);
    expect(
      fillAssetFieldsRequestSchema.safeParse({ ...base, assetIds: [id(1)], overwrite: 'yes' })
        .success,
    ).toBe(false);
  });

  it('reads job status for up to 250 assets', () => {
    expect(
      listFieldFillJobsRequestSchema.safeParse({
        action: 'list_field_fill_jobs',
        brandId: BRAND,
        assetIds: Array.from({ length: 250 }, (_, n) => id(n)),
      }).success,
    ).toBe(true);
  });
});

describe('responses', () => {
  it('parses a fill response with jobs, skips and the budget', () => {
    const parsed = fillAssetFieldsResponseSchema.parse({
      jobs: [
        {
          jobId: id(1),
          assetId: id(2),
          fieldId: id(3),
          trigger: 'request',
          state: 'queued',
          errorCode: null,
          errorMessage: null,
          attempts: 0,
          createdAt: '2026-12-18T21:00:00Z',
          updatedAt: '2026-12-18T21:00:00Z',
        },
      ],
      skipped: [{ assetId: id(2), fieldId: id(4), reason: 'person_value' }],
      budget: { dailyLimit: 500, usedToday: 3, remainingToday: 497 },
    });
    expect(parsed.jobs[0]?.state).toBe('queued');
  });

  it('knows every reason a job can settle with', () => {
    expect(fieldFillReasonSchema.options).toContain('no_allowance');
    expect(fieldFillReasonSchema.options).toContain('budget_deferred');
  });

  it('the two refusal codes are wire codes', () => {
    expect(creativeOperationErrorCodeSchema.safeParse('field_not_fillable').success).toBe(true);
    expect(creativeOperationErrorCodeSchema.safeParse('fill_budget_exhausted').success).toBe(true);
  });
});
