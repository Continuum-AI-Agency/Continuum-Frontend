// An executable module's values as the person reads them: money by Live's money rule (owner,
// 2026-12-29: «$5,000 MXN» everywhere), a percent with no space before the sign.

import { describe, expect, it } from 'bun:test';
import type { LiveExecFieldValue } from '@continuum/contracts';
import { EXECUTABLE_COPY } from './copy';
import { displayValue } from './model';

const budget = (currency?: string): LiveExecFieldValue => ({
  key: 'budget',
  label: 'Presupuesto diario',
  kind: 'currency',
  value: '5000',
  required: true,
  ...(currency ? { currency } : {}),
});

describe('displayValue', () => {
  it("says money with its symbol and code, in Mexico's marks for Spanish", () => {
    expect(displayValue(budget('MXN'), '5000', EXECUTABLE_COPY.es)).toBe('$5,000 MXN');
    expect(displayValue(budget('USD'), '80', EXECUTABLE_COPY.es)).toBe('$80.00 USD');
    expect(displayValue(budget('MXN'), '5000', EXECUTABLE_COPY.en)).toBe('$5,000 MXN');
  });

  it('keeps what the person typed when it is not a number, and a figure with no currency bare', () => {
    expect(displayValue(budget('MXN'), 'mucho', EXECUTABLE_COPY.es)).toBe('mucho MXN');
    expect(displayValue(budget(), '5000', EXECUTABLE_COPY.es)).toBe('5000');
  });

  it('says a percent with no space before the sign', () => {
    const share: LiveExecFieldValue = { ...budget(), kind: 'percent' };
    expect(displayValue(share, '10', EXECUTABLE_COPY.es)).toBe('10%');
  });
});
