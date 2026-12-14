import { describe, expect, it } from 'bun:test';
import {
  type FieldValueSpec,
  MAX_CUSTOM_FIELD_TEXT_LENGTH,
  validateFieldValue,
} from '@continuum/contracts';

const SINGLE: FieldValueSpec = {
  type: 'single_select',
  options: [
    { id: 'r1', label: '★' },
    { id: 'r2', label: '★★' },
  ],
};
const MULTI: FieldValueSpec = {
  type: 'multi_select',
  options: [
    { id: 'spring', label: 'Spring' },
    { id: 'summer', label: 'Summer' },
  ],
};
const TEXT: FieldValueSpec = { type: 'text', options: [] };
const DATE: FieldValueSpec = { type: 'date', options: [] };

function reason(field: FieldValueSpec, value: unknown): string {
  const check = validateFieldValue(field, value);
  if (check.ok) throw new Error(`expected ${JSON.stringify(value)} to be rejected`);
  return check.reason;
}

function accepted(field: FieldValueSpec, value: unknown) {
  const check = validateFieldValue(field, value);
  if (!check.ok)
    throw new Error(`expected ${JSON.stringify(value)} to be accepted: ${check.reason}`);
  return check.value;
}

describe('validateFieldValue — single_select', () => {
  it('accepts an option the field defines', () => {
    expect(accepted(SINGLE, 'r2')).toBe('r2');
  });

  it('rejects an option id the field does not define', () => {
    expect(reason(SINGLE, 'r9')).toContain('not an option');
  });

  it('rejects an array — a single_select holds one id, not a list', () => {
    expect(reason(SINGLE, ['r1'])).toContain('single option id');
  });

  it('rejects a non-string scalar', () => {
    expect(reason(SINGLE, 3)).toContain('single option id');
  });

  it('normalizes the empty string to a cleared value', () => {
    expect(accepted(SINGLE, '')).toBeNull();
  });
});

describe('validateFieldValue — multi_select', () => {
  it('accepts a list of defined option ids', () => {
    expect(accepted(MULTI, ['spring', 'summer'])).toEqual(['spring', 'summer']);
  });

  it('dedupes repeated ids', () => {
    expect(accepted(MULTI, ['spring', 'spring'])).toEqual(['spring']);
  });

  it('rejects the list when any id is undefined on the field', () => {
    expect(reason(MULTI, ['spring', 'winter'])).toContain('not an option');
  });

  it('rejects a bare string — even a valid option id — as the wrong shape', () => {
    expect(reason(MULTI, 'spring')).toContain('array of option ids');
  });

  it('rejects non-string entries', () => {
    expect(reason(MULTI, ['spring', 7])).toContain('strings');
  });

  it('normalizes an empty array to a cleared value', () => {
    expect(accepted(MULTI, [])).toBeNull();
  });
});

describe('validateFieldValue — text', () => {
  it('accepts and trims text', () => {
    expect(accepted(TEXT, '  shot in Lisbon  ')).toBe('shot in Lisbon');
  });

  it('rejects a non-string', () => {
    expect(reason(TEXT, ['a'])).toContain('text');
  });

  it('rejects text past the cap', () => {
    expect(reason(TEXT, 'x'.repeat(MAX_CUSTOM_FIELD_TEXT_LENGTH + 1))).toContain('longer than');
  });

  it('normalizes whitespace-only text to a cleared value', () => {
    expect(accepted(TEXT, '   ')).toBeNull();
  });
});

describe('validateFieldValue — date', () => {
  it('accepts an ISO calendar date', () => {
    expect(accepted(DATE, '2026-07-12')).toBe('2026-07-12');
  });

  it('rejects a word', () => {
    expect(reason(DATE, 'banana')).toContain('not a valid ISO date');
  });

  it('rejects a day that is not on the calendar', () => {
    expect(reason(DATE, '2026-02-31')).toContain('not a valid ISO date');
  });

  it('rejects a month that does not exist', () => {
    expect(reason(DATE, '2026-13-01')).toContain('not a valid ISO date');
  });

  it('rejects a full timestamp — the column stores a day', () => {
    expect(reason(DATE, '2026-07-12T10:00:00Z')).toContain('not a valid ISO date');
  });

  it('rejects a number', () => {
    expect(reason(DATE, 20260712)).toContain('ISO date');
  });
});

describe('validateFieldValue — clearing', () => {
  it('null clears every type', () => {
    for (const field of [SINGLE, MULTI, TEXT, DATE]) {
      expect(accepted(field, null)).toBeNull();
    }
  });
});

describe('validateFieldValue — user_multi and long_text', () => {
  const PEOPLE: FieldValueSpec = { type: 'user_multi', options: [] };
  const LONG: FieldValueSpec = { type: 'long_text', options: [] };
  const ANA = '11111111-1111-4111-8111-111111111111';
  const BO = '22222222-2222-4222-8222-222222222222';

  it('keeps distinct member ids in order and reads an empty list as cleared', () => {
    expect(accepted(PEOPLE, [ANA, BO, ANA])).toEqual([ANA, BO]);
    expect(accepted(PEOPLE, [])).toBeNull();
  });

  it('rejects a bare id, a non-uuid and more than 50 people', () => {
    expect(reason(PEOPLE, ANA)).toContain('list of user ids');
    expect(reason(PEOPLE, ['ana'])).toContain('not a user id');
    const many = Array.from(
      { length: 51 },
      (_, index) => `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
    );
    expect(reason(PEOPLE, many)).toContain('At most 50');
  });

  it('holds text past the plain-text limit, trimmed, up to 20 000 characters', () => {
    const long = 'x'.repeat(MAX_CUSTOM_FIELD_TEXT_LENGTH + 500);
    expect(accepted(LONG, `  ${long}  `)).toBe(long);
    expect(accepted(LONG, '   ')).toBeNull();
    expect(reason(LONG, 'y'.repeat(20_001))).toContain('longer than 20000');
    expect(reason(LONG, 5)).toContain('takes text');
  });
});
