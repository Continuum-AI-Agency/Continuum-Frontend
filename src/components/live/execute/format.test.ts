// Ejecutar's figures read like the rest of Live (owner, 2026-12-29): money with its symbol and
// code in Mexico's marks («$468 MXN», «$8.00 MXN»), a percent with no space before the sign
// («1.21%», «−10%»).

import { describe, expect, it } from 'bun:test';
import { metricValue, signedPercent, sinceDay } from './format';

describe('Ejecutar figures', () => {
  it('says a change as a signed percent with no space before the sign', () => {
    expect(signedPercent(-10)).toBe('−10%');
    expect(signedPercent(12)).toBe('+12%');
    expect(signedPercent(0)).toBe('0%');
  });

  it("says money in the account's currency, in Mexico's marks for Spanish", () => {
    expect(metricValue(468, 'cost_per_result', 'es', 'MXN')).toBe('$468 MXN');
    expect(metricValue(5000, 'spend', 'es', 'MXN')).toBe('$5,000 MXN');
    expect(metricValue(8, 'cpc', 'es', 'MXN')).toBe('$8.00 MXN');
    expect(metricValue(5000, 'spend', 'en', 'MXN')).toBe('$5,000 MXN');
  });

  it('says money with no known currency as the bare figure, never a guessed "$"', () => {
    expect(metricValue(5000, 'spend', 'es', null)).toBe('5,000');
    expect(metricValue(8, 'cpc', 'es')).toBe('8.00');
  });

  it("says a rate as a percent and a count in Mexico's marks", () => {
    expect(metricValue(1.21, 'ctr', 'es')).toBe('1.21%');
    expect(metricValue(1200, 'leads', 'es')).toBe('1,200');
    expect(metricValue(null, 'cpc', 'es', 'MXN')).toBe('—');
  });

  it('says since when a card has run: the day alone in Spanish, with its month in English', () => {
    const started = new Date(2026, 11, 12, 12).toISOString();
    expect(sinceDay(started, 'es')).toBe('12');
    expect(sinceDay(started, 'en')).toBe('Dec 12');
    expect(sinceDay('not a date', 'en')).toBe('');
  });
});
