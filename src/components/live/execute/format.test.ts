// Ejecutar's figures read like the rest of Live (owner, 2026-12-29): money with its symbol and
// code in Mexico's marks («$468 MXN», «$8.00 MXN»), a percent with no space before the sign
// («1.21%», «−10%»).

import { describe, expect, it } from 'bun:test';
import { metricValue, signedPercent, untilDay } from './format';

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
});

describe('when a recommendation may go', () => {
  const words = { today: 'hoy', tomorrow: 'mañana' };
  const now = new Date(2026, 11, 30, 9, 0);
  const at = (d: Date) => d.toISOString();
  it('says today or tomorrow with the hour, else the day', () => {
    expect(untilDay(at(new Date(2026, 11, 30, 18, 15)), 'es', now, words)).toBe('hoy 18:15');
    expect(untilDay(at(new Date(2026, 11, 31, 9, 5)), 'es', now, words)).toBe('mañana 09:05');
    expect(untilDay(at(new Date(2027, 0, 5, 9, 0)), 'es', now, words)).toBe('5 ene');
  });
});
