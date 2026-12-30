import { describe, expect, it } from 'bun:test';
import { archetypeLocaleOf } from './copy';
import {
  barPercent,
  deltaTone,
  formatAxisValue,
  formatDelta,
  formatFigureValue,
  formatLiveDate,
  formatTick,
  maxMeasured,
  NOT_MEASURED_GLYPH,
} from './format';

describe('formatFigureValue', () => {
  it('never prints a zero for a figure that was not measured', () => {
    expect(formatFigureValue({ value: null, unit: 'count' }, 'en')).toBe(NOT_MEASURED_GLYPH);
    expect(formatFigureValue({ value: null, unit: 'currency', currency: 'MXN' }, 'es')).toBe(
      NOT_MEASURED_GLYPH,
    );
  });

  it('spells money with the symbol and the ISO code, never a bare guessed "$"', () => {
    expect(formatFigureValue({ value: 25.5, unit: 'currency', currency: 'MXN' }, 'en')).toBe(
      '$25.50 MXN',
    );
    expect(formatFigureValue({ value: 1234, unit: 'currency', currency: 'USD' }, 'en')).toBe(
      '$1,234 USD',
    );
    expect(formatFigureValue({ value: 1234, unit: 'currency', currency: 'MXN' }, 'es')).toBe(
      '$1,234 MXN',
    );
    expect(formatFigureValue({ value: 80, unit: 'currency', currency: 'MXN' }, 'es')).toBe(
      '$80.00 MXN',
    );
    expect(
      formatFigureValue({ value: 48_200, unit: 'currency', currency: 'MXN' }, 'es', {
        compact: true,
      }),
    ).toBe('$48.2\u00a0mil MXN');
    expect(
      formatFigureValue({ value: 30_500, unit: 'currency', currency: 'MXN' }, 'en', {
        compact: true,
      }),
    ).toBe('$30.5K MXN');
    expect(formatFigureValue({ value: 85.47, unit: 'currency' }, 'en')).toBe('85.47');
  });

  it('reads percent in display units and ratio as a share', () => {
    expect(formatFigureValue({ value: 22, unit: 'percent' }, 'en')).toBe('22%');
    expect(formatFigureValue({ value: 0.253, unit: 'ratio' }, 'en')).toBe('25.3%');
    expect(formatFigureValue({ value: 22.5, unit: 'percent' }, 'es')).toBe('22.5%');
  });

  it('formats multipliers, durations, days, scores and counts per locale', () => {
    expect(formatFigureValue({ value: 2.346, unit: 'multiplier' }, 'en')).toBe('2.35×');
    expect(formatFigureValue({ value: 2.346, unit: 'multiplier' }, 'es')).toBe('2.35×');
    expect(formatFigureValue({ value: 45, unit: 'seconds' }, 'en')).toBe('45s');
    expect(formatFigureValue({ value: 299, unit: 'seconds' }, 'en')).toBe('4m 59s');
    expect(formatFigureValue({ value: 7500, unit: 'seconds' }, 'en')).toBe('2h 5m');
    expect(formatFigureValue({ value: 3, unit: 'days' }, 'es')).toBe('3 días');
    expect(formatFigureValue({ value: 71.6, unit: 'score' }, 'en')).toBe('72');
    expect(formatFigureValue({ value: 14956, unit: 'count' }, 'en')).toBe('14,956');
    expect(formatFigureValue({ value: 14956, unit: 'count' }, 'en', { compact: true })).toBe(
      '14,956',
    );
    expect(formatFigureValue({ value: 152_300, unit: 'count' }, 'en', { compact: true })).toBe(
      '152.3K',
    );
  });
});

describe('formatDelta', () => {
  it('signs a relative change and an absolute one in the figure unit', () => {
    expect(
      formatDelta(
        { value: 12.5, kind: 'percent', direction: 'up' },
        { value: 1, unit: 'count' },
        'en',
      ),
    ).toBe('+12.5%');
    expect(
      formatDelta(
        { value: -1200, kind: 'absolute', direction: 'down' },
        { value: 1, unit: 'currency', currency: 'MXN' },
        'en',
      ),
    ).toBe('−$1,200 MXN');
  });

  it('takes its tone from whether the direction is good for the brand', () => {
    expect(deltaTone({ value: -3, kind: 'percent', direction: 'down', good: true })).toBe('good');
    expect(deltaTone({ value: 3, kind: 'percent', direction: 'up', good: false })).toBe('bad');
    expect(deltaTone({ value: 3, kind: 'percent', direction: 'up' })).toBe('neutral');
  });
});

describe('dates', () => {
  it('reads a day id on its own day whatever the zone', () => {
    expect(formatLiveDate('2026-12-01', 'en')).toBe('Dec 1');
    expect(formatLiveDate('2026-12-01', 'es')).toBe('1 dic');
    expect(formatTick('2026-11-30', 'day', 'en')).toBe('Nov 30');
    expect(formatTick('cycle 4', 'cycle', 'en')).toBe('cycle 4');
    expect(formatTick('2026-11-25T05:16:22.893+00:00', 'cycle', 'en')).toBe('Nov 25');
  });
});

describe('axis ticks', () => {
  it('keep the symbol and drop the ISO code the legend already names', () => {
    expect(formatAxisValue(45, 'currency', 'MXN', 'en')).toBe('$45');
    expect(formatAxisValue(2795, 'currency', 'MXN', 'es')).toMatch(/^\$2\.8\s?mil$/);
    expect(formatAxisValue(3, 'count', undefined, 'en')).toBe('3');
  });
});

describe('bars', () => {
  it('measure against the largest measured value and skip the unmeasured', () => {
    const max = maxMeasured([10, null, 40, undefined]);
    expect(max).toBe(40);
    expect(barPercent(10, max)).toBe(25);
    expect(barPercent(null, max)).toBeNull();
    expect(barPercent(5, null)).toBeNull();
  });
});

describe('locale', () => {
  it('reads es for any Spanish UI locale and en otherwise', () => {
    expect(archetypeLocaleOf('es')).toBe('es');
    expect(archetypeLocaleOf('es-MX')).toBe('es');
    expect(archetypeLocaleOf('pt-BR')).toBe('en');
    expect(archetypeLocaleOf(undefined)).toBe('en');
  });
});
