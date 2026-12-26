import { describe, expect, test } from 'bun:test';
import path from 'node:path';
import { MOVED_SECTIONS, movedSectionRedirects } from './movedSections';
import {
  ACCOUNT_SECTIONS,
  BRAND_SECTIONS,
  isSectionKey,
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
      'skills',
      'integrations',
      'messaging',
      'billing',
    ]);
    expect(ACCOUNT_SECTIONS.map((s) => s.key)).toEqual([
      'profile',
      'connections',
      'apps',
      'brands',
    ]);
  });

  test('gives every section a URL of its own', () => {
    expect(settingsHref('members')).toBe('/settings/members');
    expect(settingsHref('apps', 'storage')).toBe('/settings/apps#storage');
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
    for (const key of SECTION_KEYS) expect(resolveSection(key)).toEqual({ section: key });
  });

  test('map renamed sections to where their content lives now', () => {
    expect(resolveSection('activation')).toEqual({ section: 'setup' });
    expect(resolveSection('brand-book')).toEqual({ section: 'brand-intelligence' });
    expect(resolveSection('brand')).toEqual({ section: 'brand-intelligence' });
    expect(resolveSection('activity')).toEqual({ section: 'apps' });
  });

  test('fall back to General for anything else', () => {
    expect(resolveSection(undefined)).toEqual({ section: 'general' });
    expect(resolveSection('nope')).toEqual({ section: 'general' });
    expect(resolveSection('constructor')).toEqual({ section: 'general' });
    expect(resolveSection(['members', 'billing'])).toEqual({ section: 'members' });
  });
});

describe('sections that joined another page', () => {
  test('open the card that holds them now, from ?section= and from their old URL', () => {
    expect(Object.keys(MOVED_SECTIONS)).toEqual([
      'knowledge',
      'projects',
      'prompts',
      'notifications',
      'drive',
    ]);
    for (const [key, target] of Object.entries(MOVED_SECTIONS)) {
      expect(isSectionKey(key)).toBe(false);
      expect(isSectionKey(target.section)).toBe(true);
      expect(resolveSection(key)).toEqual(target);
      expect(movedSectionRedirects()).toContainEqual({
        source: `/settings/${key}`,
        destination: settingsHref(target.section, target.anchor),
        permanent: false,
      });
    }
  });

  test('the page each one joined renders its anchor', async () => {
    const pages = path.resolve(import.meta.dir, '../../../app/[locale]/(post-auth)/settings');
    for (const { section, anchor } of Object.values(MOVED_SECTIONS)) {
      let source = '';
      for await (const file of new Bun.Glob('**/*.tsx').scan(path.join(pages, section))) {
        source += await Bun.file(path.join(pages, section, file)).text();
      }
      expect(source).toContain(`id="${anchor}"`);
    }
  });
});

describe('sectionFromPathname', () => {
  test('reads the section segment', () => {
    expect(sectionFromPathname('/settings/members')).toBe('members');
    expect(sectionFromPathname('/settings/apps')).toBe('apps');
  });

  test('returns null outside a section', () => {
    expect(sectionFromPathname('/settings')).toBeNull();
    expect(sectionFromPathname('/settings/unknown')).toBeNull();
    expect(sectionFromPathname('/library')).toBeNull();
  });
});
