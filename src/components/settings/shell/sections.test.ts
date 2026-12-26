import { describe, expect, test } from 'bun:test';
import {
  ACCOUNT_SECTIONS,
  BRAND_SECTIONS,
  resolveSection,
  SECTION_KEYS,
  SETTINGS_SECTIONS,
  sectionFromPathname,
  settingsHref,
} from './sections';

describe('settings section registry', () => {
  test('lists every key exactly once, in nav order', () => {
    expect(SETTINGS_SECTIONS.map((section) => section.key)).toEqual([...SECTION_KEYS]);
    expect(new Set(SECTION_KEYS).size).toBe(SECTION_KEYS.length);
  });

  test('splits sections into the brand and the account groups', () => {
    expect(BRAND_SECTIONS.map((s) => s.key)).toEqual([
      'setup',
      'general',
      'members',
      'brand-intelligence',
      'knowledge',
      'projects',
      'skills',
      'prompts',
      'integrations',
      'messaging',
      'billing',
    ]);
    expect(ACCOUNT_SECTIONS.map((s) => s.key)).toEqual([
      'profile',
      'connections',
      'apps',
      'notifications',
      'brands',
      'drive',
    ]);
  });

  test('gives every section a URL of its own', () => {
    expect(settingsHref('members')).toBe('/settings/members');
    expect(settingsHref('drive', 'storage')).toBe('/settings/drive#storage');
  });
});

describe('section copy', () => {
  test('every label and description exists in each locale', async () => {
    for (const locale of ['en', 'pt-BR', 'es']) {
      const catalog = (await import(`../../../../messages/settings/${locale}.json`))
        .default as Record<string, string>;
      for (const section of SETTINGS_SECTIONS) {
        expect(catalog[section.labelKey]?.trim()).toBeTruthy();
        expect(catalog[section.descriptionKey]?.trim()).toBeTruthy();
      }
    }
  });
});

describe('legacy ?section= values', () => {
  test('resolve current names to themselves', () => {
    for (const key of SECTION_KEYS) expect(resolveSection(key)).toBe(key);
  });

  test('map renamed sections to where their content lives now', () => {
    expect(resolveSection('activation')).toBe('setup');
    expect(resolveSection('brand-book')).toBe('brand-intelligence');
    expect(resolveSection('brand')).toBe('brand-intelligence');
    expect(resolveSection('activity')).toBe('apps');
  });

  test('fall back to General for anything else', () => {
    expect(resolveSection(undefined)).toBe('general');
    expect(resolveSection('nope')).toBe('general');
    expect(resolveSection(['knowledge', 'billing'])).toBe('knowledge');
  });
});

describe('sectionFromPathname', () => {
  test('reads the section segment', () => {
    expect(sectionFromPathname('/settings/members')).toBe('members');
    expect(sectionFromPathname('/settings/drive')).toBe('drive');
  });

  test('returns null outside a section', () => {
    expect(sectionFromPathname('/settings')).toBeNull();
    expect(sectionFromPathname('/settings/unknown')).toBeNull();
    expect(sectionFromPathname('/library')).toBeNull();
  });
});
