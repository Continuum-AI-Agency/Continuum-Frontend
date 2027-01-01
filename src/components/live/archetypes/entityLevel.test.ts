// An entity's level is said in the page's language, never as the key Live sends (QA 2026-12-31:
// «Meta · ad» on a Spanish alert). A key with no word is left out rather than printed raw.

import { describe, expect, it } from 'bun:test';
import { entityLevelWord, levelLocaleOf } from './entityLevel';

describe('entityLevelWord', () => {
  it('says the ad levels in Spanish, English and Portuguese', () => {
    expect(['ad', 'adset', 'campaign'].map((level) => entityLevelWord(level, 'es'))).toEqual([
      'anuncio',
      'conjunto',
      'campaña',
    ]);
    expect(['ad', 'adset', 'campaign'].map((level) => entityLevelWord(level, 'en'))).toEqual([
      'ad',
      'ad set',
      'campaign',
    ]);
    expect(['ad', 'adset', 'campaign'].map((level) => entityLevelWord(level, 'pt'))).toEqual([
      'anúncio',
      'conjunto',
      'campanha',
    ]);
  });

  it('reads the spellings Live sends for one level alike', () => {
    expect(entityLevelWord('ad_set', 'es')).toBe('conjunto');
    expect(entityLevelWord('AdSet', 'es')).toBe('conjunto');
  });

  it('says the other levels a card can be about', () => {
    expect(entityLevelWord('competitor', 'es')).toBe('competidor');
    expect(entityLevelWord('account', 'es')).toBe('cuenta');
    expect(entityLevelWord('post', 'es')).toBe('publicación');
    expect(entityLevelWord('portfolio', 'pt')).toBe('portfólio');
  });

  it('leaves out a key it has no word for', () => {
    expect(entityLevelWord('goal_artifact', 'es')).toBeNull();
    expect(entityLevelWord('', 'en')).toBeNull();
  });
});

describe('levelLocaleOf', () => {
  it('maps the UI locale to es, pt or en', () => {
    expect(levelLocaleOf('es-MX')).toBe('es');
    expect(levelLocaleOf('pt-BR')).toBe('pt');
    expect(levelLocaleOf('en')).toBe('en');
    expect(levelLocaleOf('fr')).toBe('en');
    expect(levelLocaleOf(undefined)).toBe('en');
  });
});
