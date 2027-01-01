import { describe, expect, it } from 'bun:test';
import { currencyGlyph } from '@continuum/contracts';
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

  it('spells foreign money on a Spanish screen "$2.50 USD", not Intl\'s "USD 2.50"', () => {
    const money = (currency: string, options: Intl.NumberFormatOptions = {}) =>
      intlNumberFormat('es', { style: 'currency', currency, ...options });
    expect(money('USD').format(2.5)).toBe('$2.50 USD');
    expect(money('USD', { maximumFractionDigits: 0 }).format(30_000)).toBe('$30,000 USD');
    expect(money('EUR').format(40)).toBe('€40.00 EUR');
    expect(money('BRL').format(60.12)).toBe('R$60.12 BRL');
    expect(money('usd').format(2.5)).toBe('$2.50 USD');
  });

  it("keeps a debit's sign outside the symbol and the code last", () => {
    const money = intlNumberFormat('es', { style: 'currency', currency: 'USD' });
    expect(money.format(-1_234.5)).toBe('-$1,234.50 USD');
    expect(money.formatToParts(-1_234.5).at(-1)).toEqual({ type: 'currency', value: 'USD' });
  });

  it('writes a currency with no symbol of its own with its code alone', () => {
    expect(intlNumberFormat('es', { style: 'currency', currency: 'CHF' }).format(2.5)).toBe(
      '2.50 CHF',
    );
  });

  it('spells compact foreign money "$48 mil USD"', () => {
    const options = { style: 'currency', currency: 'USD', notation: 'compact' } as const;
    expect(intlNumberFormat('es', options).format(48_200)).toBe('$48\u00a0mil USD');
  });

  it('leaves pesos as Intl writes them on a Spanish screen: "$2.50"', () => {
    expect(intlNumberFormat('es', { style: 'currency', currency: 'MXN' }).format(2.5)).toBe(
      '$2.50',
    );
  });

  it('leaves English and Portuguese money to Intl', () => {
    const options = { style: 'currency', currency: 'USD' } as const;
    expect(intlNumberFormat('en', options).format(2.5)).toBe('$2.50');
    expect(intlNumberFormat('pt-BR', options).format(2.5)).toBe('US$\u00a02,50');
  });

  it("keeps format bound, as Intl's own getter is", () => {
    const { format } = intlNumberFormat('es', { style: 'currency', currency: 'USD' });
    expect([1, 2].map(format)).toEqual(['$1.00 USD', '$2.00 USD']);
  });

  it("uses the same symbol as the contracts' money spelling", () => {
    for (const code of ['USD', 'EUR', 'BRL', 'COP', 'GBP', 'JPY', 'CHF']) {
      const parts = intlNumberFormat('es', { style: 'currency', currency: code }).formatToParts(1);
      const symbol = parts.length > 2 && parts[0]?.type === 'currency' ? parts[0].value : null;
      expect(symbol).toBe(currencyGlyph(code));
    }
  });
});
