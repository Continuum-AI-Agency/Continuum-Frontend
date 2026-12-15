import { describe, expect, it } from 'bun:test';
import {
  formatFigureValue,
  formatLiveAxisValue,
  formatLiveCompact,
  formatLiveDate,
  formatLiveDelta,
  formatLiveTick,
  LIVE_FORMAT_FUNCTIONS,
  LIVE_NOT_MEASURED,
  liveFormatLocale,
} from './format';

const NBSP = ' ';

describe('formatFigureValue', () => {
  it('reads null and non-finite values as not measured, never a zero', () => {
    expect(formatFigureValue(null, 'count', undefined, 'en')).toBe(LIVE_NOT_MEASURED);
    expect(formatFigureValue(undefined, 'currency', 'MXN', 'es')).toBe('—');
    expect(formatFigureValue(Number.NaN, 'ratio', undefined, 'en')).toBe('—');
    expect(formatFigureValue(Number.POSITIVE_INFINITY, 'score', undefined, 'es')).toBe('—');
  });

  it('spells money with the symbol and ISO code, digit rule, compact from 10,000', () => {
    expect(formatFigureValue(25.5, 'currency', 'MXN', 'en')).toBe('$25.50 MXN');
    expect(formatFigureValue(1234, 'currency', 'USD', 'en')).toBe('$1,234 USD');
    expect(formatFigureValue(1234, 'currency', 'MXN', 'es')).toBe('$1234 MXN');
    expect(formatFigureValue(25.5, 'currency', 'EUR', 'es')).toBe('€25,50 EUR');
    expect(formatFigureValue(30_500, 'currency', 'MXN', 'en', { compact: true })).toBe(
      '$30.5K MXN',
    );
    expect(formatFigureValue(30_500, 'currency', 'MXN', 'es', { compact: true })).toBe(
      `$30,5${NBSP}mil MXN`,
    );
    expect(formatFigureValue(-12.5, 'currency', 'MXN', 'en')).toBe('-$12.50 MXN');
    expect(formatFigureValue(85.47, 'currency', undefined, 'en')).toBe('85.47');
    expect(formatFigureValue(85.47, 'currency', 'CHF', 'en')).toBe('85.47 CHF');
  });

  it('reads percent in display units and ratio as a share', () => {
    expect(formatFigureValue(22, 'percent', undefined, 'en')).toBe('22%');
    expect(formatFigureValue(22.5, 'percent', undefined, 'es')).toBe(`22,5${NBSP}%`);
    expect(formatFigureValue(0.253, 'ratio', undefined, 'en')).toBe('25.3%');
    expect(formatFigureValue(0.253, 'ratio', undefined, 'es')).toBe(`25,3${NBSP}%`);
    expect(formatFigureValue(0.4, 'percent', undefined, 'en')).toBe('0.4%');
  });

  it('formats multipliers, durations, days, scores and counts in both locales', () => {
    expect(formatFigureValue(2.346, 'multiplier', undefined, 'en')).toBe('2.35×');
    expect(formatFigureValue(2.346, 'multiplier', undefined, 'es')).toBe('2,35×');
    expect(formatFigureValue(45, 'seconds', undefined, 'en')).toBe('45s');
    expect(formatFigureValue(299, 'seconds', undefined, 'en')).toBe('4m 59s');
    expect(formatFigureValue(7500, 'seconds', undefined, 'en')).toBe('2h 5m');
    // ICU versions differ on the space before the narrow Spanish unit.
    const seconds = new Intl.NumberFormat('es', {
      style: 'unit',
      unit: 'second',
      unitDisplay: 'narrow',
      maximumFractionDigits: 1,
    });
    for (const value of [12, 12.56])
      expect(formatFigureValue(value, 'seconds', undefined, 'es')).toBe(seconds.format(value));
    expect(formatFigureValue(3, 'days', undefined, 'en')).toBe('3 days');
    expect(formatFigureValue(3, 'days', undefined, 'es')).toBe('3 días');
    expect(formatFigureValue(71.6, 'score', undefined, 'en')).toBe('72');
    expect(formatFigureValue(14956, 'count', undefined, 'en')).toBe('14,956');
    expect(formatFigureValue(14956, 'count', undefined, 'en', { compact: true })).toBe('14,956');
    expect(formatFigureValue(152_300, 'count', undefined, 'en', { compact: true })).toBe('152.3K');
    expect(formatFigureValue(152_300, 'count', undefined, 'es', { compact: true })).toBe(
      `152,3${NBSP}mil`,
    );
    expect(formatFigureValue(4.3533, 'count', undefined, 'en')).toBe('4.35');
  });

  it('compacts 1.2K in en and 1,2 mil in es', () => {
    expect(formatLiveCompact(1200, 'en')).toBe('1.2K');
    expect(formatLiveCompact(1200, 'es')).toBe(`1,2${NBSP}mil`);
  });

  it('reads any locale tag as its language', () => {
    expect(liveFormatLocale('es-MX')).toBe('es');
    expect(liveFormatLocale('en-US')).toBe('en');
    expect(liveFormatLocale('pt-BR')).toBe('en');
    expect(liveFormatLocale(undefined)).toBe('en');
    expect(formatFigureValue(1234.5, 'count', undefined, 'es-MX')).toBe(
      formatFigureValue(1234.5, 'count', undefined, 'es'),
    );
  });
});

describe('formatLiveDelta', () => {
  it('signs a relative change and an absolute one in the figure unit', () => {
    expect(formatLiveDelta({ value: 12.5, kind: 'percent' }, 'count', undefined, 'en')).toBe(
      '+12.5%',
    );
    expect(formatLiveDelta({ value: -1200, kind: 'absolute' }, 'currency', 'MXN', 'en')).toBe(
      '−$1,200 MXN',
    );
    expect(formatLiveDelta({ value: 0, kind: 'absolute' }, 'count', undefined, 'es')).toBe('0');
  });

  it('signs by the direction the arrow is drawn from, in every unit', () => {
    const units = [
      ['count', undefined, '−7%', '−7'],
      ['currency', 'USD', '−7%', '−$7.00 USD'],
      ['percent', undefined, '−7%', '−7%'],
      ['ratio', undefined, '−7%', '−700%'],
      ['multiplier', undefined, '−7%', '−7.00×'],
      ['seconds', undefined, '−7%', '−7s'],
      ['score', undefined, '−7%', '−7'],
    ] as const;
    for (const [unit, currency, relative, absolute] of units) {
      // A fall written as a bare magnitude still reads as a fall.
      expect(
        formatLiveDelta({ value: 7, kind: 'percent', direction: 'down' }, unit, currency, 'en'),
      ).toBe(relative);
      expect(
        formatLiveDelta({ value: 7, kind: 'absolute', direction: 'down' }, unit, currency, 'en'),
      ).toBe(absolute);
      // A rise written negative reads as a rise: the sign never contradicts the arrow.
      expect(
        formatLiveDelta({ value: -7, kind: 'percent', direction: 'up' }, unit, currency, 'en'),
      ).toBe(`+${relative.slice(1)}`);
    }
    expect(
      formatLiveDelta({ value: -7, kind: 'percent', direction: 'down' }, 'count', null, 'en'),
    ).toBe('−7%');
    // Flat (or no direction) signs by the value; nothing signs a zero.
    expect(
      formatLiveDelta({ value: -0.4, kind: 'percent', direction: 'flat' }, 'count', null, 'en'),
    ).toBe('−0.4%');
    expect(
      formatLiveDelta({ value: 0, kind: 'percent', direction: 'down' }, 'count', null, 'en'),
    ).toBe('0%');
  });
});

describe('axis values and dates', () => {
  it('drops the ISO code on a money axis', () => {
    expect(formatLiveAxisValue(45, 'currency', 'MXN', 'en')).toBe('$45');
    expect(formatLiveAxisValue(2795, 'currency', 'MXN', 'es')).toBe(`$2,8${NBSP}mil`);
  });

  it('reads a day on its own day whatever the zone', () => {
    expect(formatLiveDate('2026-12-01', 'en')).toBe('Dec 1');
    expect(formatLiveDate('2026-12-01', 'es')).toBe('1 dic');
    expect(formatLiveTick('2026-11-30', 'day', 'en')).toBe('Nov 30');
    expect(formatLiveTick('cycle 4', 'cycle', 'en')).toBe('cycle 4');
  });
});

describe('shipped as source', () => {
  it('evaluates on its own and formats exactly as the module does', () => {
    const source = LIVE_FORMAT_FUNCTIONS.map((fn) => fn.toString()).join('\n');
    const shipped = new Function(
      `"use strict";\n${source}\nreturn formatFigureValue;`,
    )() as typeof formatFigureValue;
    const units = [
      'count',
      'currency',
      'percent',
      'ratio',
      'multiplier',
      'seconds',
      'days',
      'score',
    ];
    for (const locale of ['es', 'en']) {
      for (const unit of units) {
        for (const value of [null, 0, 0.004, 0.253, 2.346, 45, 299, 7500, 14956, 152_300]) {
          expect(shipped(value, unit, 'MXN', locale)).toBe(
            formatFigureValue(value, unit, 'MXN', locale),
          );
        }
      }
    }
  });
});
