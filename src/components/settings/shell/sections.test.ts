import { describe, expect, test } from 'bun:test';
import { ACCOUNT_SECTIONS, BRAND_SECTIONS, resolveSection } from './sections';

describe('settings Brand Intelligence navigation', () => {
  test('uses Brand Intelligence as the canonical settings section', () => {
    expect(BRAND_SECTIONS.some((section) => section.key === 'brand-intelligence')).toBe(true);
    expect(resolveSection('brand-intelligence')).toBe('brand-intelligence');
  });

  test('keeps the legacy Brand Book link as an alias', () => {
    expect(resolveSection('brand-book')).toBe('brand-intelligence');
  });
});

describe('settings sections folded into another', () => {
  test('old links land on the section that now holds them', () => {
    expect(resolveSection('knowledge')).toBe('brand-intelligence');
    expect(resolveSection('prompts')).toBe('skills');
    expect(resolveSection('activity')).toBe('connections');
    expect(resolveSection('notifications')).toBe('profile');
  });

  test('folded sections are gone from the nav and Members is its own section', () => {
    const keys: string[] = [...BRAND_SECTIONS, ...ACCOUNT_SECTIONS].map((section) => section.key);
    for (const folded of ['knowledge', 'prompts', 'activity', 'notifications']) {
      expect(keys).not.toContain(folded);
    }
    expect(resolveSection('members')).toBe('members');
  });

  test('unknown and empty values fall back to General', () => {
    expect(resolveSection('nope')).toBe('general');
    expect(resolveSection('toString')).toBe('general');
    expect(resolveSection(undefined)).toBe('general');
  });
});
