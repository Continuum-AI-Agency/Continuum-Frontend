import { describe, expect, it } from 'bun:test';
import { liveLocaleOfContentLanguage } from './brandLocale';

describe('liveLocaleOfContentLanguage', () => {
  it('reads English only when the brand says so', () => {
    for (const text of ['English', 'english (US)', 'Inglés', 'en']) {
      expect(liveLocaleOfContentLanguage(text)).toBe('en');
    }
  });
  it('is Spanish for Spanish, its variants, and an unset language', () => {
    for (const text of ['Spanish', 'español', 'Spanish (Colombia)', 'ESP', '', null, undefined]) {
      expect(liveLocaleOfContentLanguage(text)).toBe('es');
    }
  });
});
