import { describe, expect, it } from 'bun:test';
import { intlNumberFormat, intlNumberLocale } from './numberLocale';

describe('intlNumberLocale', () => {
  it('writes Spanish digits the Mexican way and leaves the other locales alone', () => {
    expect(intlNumberLocale('es')).toBe('es-MX');
    expect(new Intl.NumberFormat(intlNumberLocale('es')).format(32270)).toBe('32,270');
    expect(intlNumberLocale('en')).toBe('en');
    expect(intlNumberLocale('en-US')).toBe('en-US');
    expect(intlNumberLocale('pt-BR')).toBe('pt-BR');
    expect(intlNumberLocale('es-AR')).toBe('es-AR');
  });
});

describe('intlNumberFormat', () => {
  it('prints the owner-approved Spanish marks: 1,200 · 10,615 · 0.3 · 9.7%', () => {
    expect(intlNumberFormat('es').format(1200)).toBe('1,200');
    expect(intlNumberFormat('es').format(10615)).toBe('10,615');
    expect(intlNumberFormat('es', { maximumFractionDigits: 1 }).format(0.3)).toBe('0.3');
    expect(
      intlNumberFormat('es', { style: 'percent', maximumFractionDigits: 1 }).format(0.097),
    ).toBe('9.7%');
  });

  it('spells Spanish compact thousands "mil", as Live does, and keeps "M"', () => {
    const compact = intlNumberFormat('es', { notation: 'compact', maximumFractionDigits: 1 });
    expect(compact.format(12_500)).toBe('12.5\u00a0mil');
    expect(compact.format(1_250_000)).toBe('1.3\u00a0M');
    expect(compact.format(950)).toBe('950');
    expect(compact.formatToParts(48_200).find((part) => part.type === 'compact')?.value).toBe(
      'mil',
    );
    expect(compact).toBeInstanceOf(Intl.NumberFormat);
    expect([2_000, 30_000].map(compact.format)).toEqual(['2\u00a0mil', '30\u00a0mil']);
  });

  it('leaves English and Portuguese compact figures to Intl', () => {
    const options = { notation: 'compact', maximumFractionDigits: 1 } as const;
    expect(intlNumberFormat('en', options).format(12_500)).toBe('12.5K');
    expect(intlNumberFormat('pt-BR', options).format(12_500)).toBe('12,5\u00a0mil');
  });
});
