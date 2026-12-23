import { describe, expect, it } from 'bun:test';
import { familyOfEntry, liveFamilyOf } from './families';
import { deriveFamilyTypes } from './families.gen';
import { LIVE_FAMILY_TYPES } from './families.generated';

describe('families.generated.ts', () => {
  it('is in step with the catalog (re-run families.gen.ts when this fails)', () => {
    expect(JSON.parse(JSON.stringify(LIVE_FAMILY_TYPES))).toEqual(deriveFamilyTypes());
  });
});

describe('familyOfEntry', () => {
  it('folds lane files and products into the canvas sections', () => {
    expect(familyOfEntry('competition', 'creative')).toBe('competition');
    expect(familyOfEntry('listening', 'organic')).toBe('competition');
    expect(familyOfEntry('performance-core', 'performance')).toBe('performance');
    expect(familyOfEntry('organic', 'organic')).toBe('content');
    expect(familyOfEntry('creative', 'creative')).toBe('content');
    expect(familyOfEntry('account', 'account')).toBe('operations');
    expect(familyOfEntry('organic', 'watchman')).toBe('operations');
    expect(familyOfEntry('live', 'live')).toBe('operations');
    expect(familyOfEntry('organic', 'organic', 'competitor-moves')).toBe('competition');
  });
});

describe('liveFamilyOf', () => {
  it('reads a catalog type from the generated map', () => {
    expect(liveFamilyOf('paid-meta-funnel')).toBe('performance');
    expect(liveFamilyOf('organic-daily-trend')).toBe('content');
    expect(liveFamilyOf('competitor-moves')).toBe('competition');
    expect(liveFamilyOf('watchman-tasks')).toBe('operations');
  });

  it('places a type outside the catalog by its first word, else in other', () => {
    expect(liveFamilyOf('paid-something-new')).toBe('performance');
    expect(liveFamilyOf('competitor-unknown')).toBe('competition');
    expect(liveFamilyOf('gallery-table')).toBe('other');
  });
});
