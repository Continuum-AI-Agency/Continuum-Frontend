import { describe, expect, it } from 'bun:test';
import { intlNumberLocale } from './numberLocale';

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
