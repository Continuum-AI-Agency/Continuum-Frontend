import { describe, expect, test } from 'bun:test';
import settingsEn from '../../../../messages/settings/en.json';
import { findSettingsLabel, SETTINGS_SEARCH_ENTRIES } from './settingsSearchIndex';

describe('settings search', () => {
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
