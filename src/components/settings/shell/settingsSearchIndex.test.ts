import { afterEach, describe, expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import settingsEn from '../../../../messages/settings/en.json';
import { findSettingsLabel, revealSetting, SETTINGS_SEARCH_ENTRIES } from './settingsSearchIndex';

const SRC = path.join(import.meta.dir, '../../..');
const PAGES = path.join(SRC, 'app/[locale]/(post-auth)/settings');

/** The source of a settings page and of every settings component it reaches. */
function pageSource(entry: string, seen = new Set<string>()): string {
  if (seen.has(entry)) return '';
  seen.add(entry);
  const source = readFileSync(entry, 'utf8');
  const parts = [source];
  for (const [, from] of source.matchAll(/(?:from |import\()'([^']+)'/g)) {
    const base = from.startsWith('@/')
      ? path.join(SRC, from.slice(2))
      : from.startsWith('.')
        ? path.join(path.dirname(entry), from)
        : null;
    // The shell renders on every page, so what it says proves nothing about this one.
    if (!base || !/\/settings\/|\/i18n\//.test(base) || base.split('/').includes('shell')) continue;
    const file = [`${base}.tsx`, `${base}/index.tsx`].find((candidate) => existsSync(candidate));
    if (file) parts.push(pageSource(file, seen));
  }
  return parts.join('\n');
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('settings search', () => {
  test('every entry names something its own page renders', () => {
    const sources = new Map<string, string>();
    for (const entry of SETTINGS_SEARCH_ENTRIES) {
      if (!('labelKey' in entry)) continue;
      const source =
        sources.get(entry.section) ?? pageSource(path.join(PAGES, entry.section, 'page.tsx'));
      sources.set(entry.section, source);
      expect([entry.section, entry.labelKey, source.includes(`'${entry.labelKey}'`)]).toEqual([
        entry.section,
        entry.labelKey,
        true,
      ]);
    }
  });

  test('waits for a section that is still streaming in, then moves focus to the setting', async () => {
    window.history.replaceState(null, '', '/settings/billing');
    document.body.innerHTML = '<div id="settings-section"></div>';
    const revealed = revealSetting('billing', 'Billing & credits');
    const root = document.getElementById('settings-section') as HTMLElement;
    root.innerHTML = '<h2>Billing &amp; credits</h2>';
    expect(await revealed).toBe(true);
    expect(document.activeElement?.tagName).toBe('H2');
  });

  test('finds the element whose own text is the label, preferring an exact match', () => {
    document.body.innerHTML =
      '<div id="root"><p>Time zones explained</p><h3>  Time zone </h3><span>Time</span></div>';
    const root = document.getElementById('root') as HTMLElement;

    expect(findSettingsLabel(root, 'time zone')?.tagName).toBe('H3');
    expect(findSettingsLabel(root, 'Time zones')?.tagName).toBe('P');
    expect(findSettingsLabel(root, 'Billing')).toBeNull();
  });

  test('every entry names a settings message that exists', () => {
    const messages = settingsEn as Record<string, string>;
    for (const entry of SETTINGS_SEARCH_ENTRIES) {
      if ('labelKey' in entry) expect(messages[entry.labelKey]).toBeString();
      if ('descriptionKey' in entry) expect(messages[entry.descriptionKey]).toBeString();
      if ('keywordsKey' in entry) expect(messages[entry.keywordsKey]).toBeString();
    }
  });

  test('the most-changed settings are findable by the words people use for them', () => {
    const messages = settingsEn as Record<string, string>;
    const findable = (word: string) =>
      SETTINGS_SEARCH_ENTRIES.some((entry) =>
        [
          'labelKey' in entry ? messages[entry.labelKey] : entry.label,
          'descriptionKey' in entry ? messages[entry.descriptionKey] : '',
          'keywordsKey' in entry ? messages[entry.keywordsKey] : '',
        ].some((text) => text?.toLowerCase().includes(word)),
      );
    for (const word of [
      'upload',
      'role',
      'auto-refill',
      'top up',
      'assign',
      'invite',
      'documents',
    ]) {
      expect([word, findable(word)]).toEqual([word, true]);
    }
  });
});