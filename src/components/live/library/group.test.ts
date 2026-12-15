import { describe, expect, test } from 'bun:test';
import type { LiveLibraryEntry, LiveRecipeIngredient } from '@continuum/contracts';
import { groupLibrary, matchingEntries, pickedOption, pickOption, useCaseCounts } from './group';

const entry = (over: Partial<LiveLibraryEntry>): LiveLibraryEntry => ({
  type: 'sample-type',
  useCase: 'paid',
  archetype: 'kpi_strip',
  kind: 'read',
  size: 'M',
  title: { es: 'Costo por resultado', en: 'Cost per result' },
  question: { es: '¿Cuánto cuesta cada resultado?', en: 'What does each result cost?' },
  needs: ['meta_ads'],
  connected: true,
  configurable: true,
  ...over,
});

const ENTRIES = [
  entry({ type: 'paid-a', connected: false }),
  entry({ type: 'paid-b' }),
  entry({
    type: 'organic-a',
    useCase: 'organic',
    title: { es: 'Alcance orgánico', en: 'Organic reach' },
    needs: ['instagram'],
  }),
  entry({ type: 'act-a', useCase: 'actions', kind: 'executable', needs: [] }),
];

describe('library grouping', () => {
  test('groups in use-case order, connected first inside a group', () => {
    const groups = groupLibrary(ENTRIES, { query: '', useCase: 'all', onlyReady: false, locale: 'es' });
    expect(groups.map((g) => g.useCase)).toEqual(['paid', 'organic', 'actions']);
    expect(groups[0]?.entries.map((e) => e.type)).toEqual(['paid-b', 'paid-a']);
  });

  test('the readiness filter hides what needs a connection', () => {
    const ready = matchingEntries(ENTRIES, { query: '', onlyReady: true, locale: 'es' });
    expect(ready.map((e) => e.type)).not.toContain('paid-a');
  });

  test('search ignores accents and matches either language and the platform', () => {
    const es = matchingEntries(ENTRIES, { query: 'organico', onlyReady: false, locale: 'es' });
    expect(es.map((e) => e.type)).toEqual(['organic-a']);
    const en = matchingEntries(ENTRIES, { query: 'reach', onlyReady: false, locale: 'es' });
    expect(en.map((e) => e.type)).toEqual(['organic-a']);
    const platform = matchingEntries(ENTRIES, { query: 'instagram', onlyReady: false, locale: 'es' });
    expect(platform.map((e) => e.type)).toEqual(['organic-a']);
  });

  test('one use case at a time, with counts per use case', () => {
    const groups = groupLibrary(ENTRIES, { query: '', useCase: 'organic', onlyReady: false, locale: 'en' });
    expect(groups.map((g) => g.useCase)).toEqual(['organic']);
    expect(useCaseCounts(ENTRIES).paid).toBe(2);
  });
});

describe('configuration picks', () => {
  const range: LiveRecipeIngredient = {
    kind: 'range',
    label: { es: 'Rango', en: 'Range' },
    param: 'range',
    current: { value: 'auto', label: { es: 'auto', en: 'auto' }, type: 'paid-b', params: {} },
    alternatives: [
      { value: 'last_7d', label: { es: '7', en: '7' }, type: 'paid-b', params: { range: 'last_7d' } },
    ],
  };
  const account: LiveRecipeIngredient = {
    kind: 'filter',
    label: { es: 'Cuenta', en: 'Account' },
    param: 'adAccountId',
    current: { value: 'auto', label: { es: 'auto', en: 'auto' }, type: 'paid-b', params: {} },
    alternatives: [
      { value: 'act_1', label: { es: 'A', en: 'A' }, type: 'paid-b', params: { adAccountId: 'act_1' } },
    ],
  };
  const metric: LiveRecipeIngredient = {
    kind: 'metric',
    label: { es: 'Métrica', en: 'Metric' },
    current: { value: 'paid-b', label: { es: 'B', en: 'B' }, type: 'paid-b', params: {} },
    alternatives: [{ value: 'paid-c', label: { es: 'C', en: 'C' }, type: 'paid-c', params: {} }],
  };

  test('picks on two chips combine into one statement', () => {
    let statement = { type: 'paid-b', params: {} };
    statement = pickOption(statement, range, range.alternatives[0]!);
    statement = pickOption(statement, account, account.alternatives[0]!);
    expect(statement).toEqual({ type: 'paid-b', params: { range: 'last_7d', adAccountId: 'act_1' } });
    expect(pickedOption(statement, range).value).toBe('last_7d');
  });

  test('going back to automatic removes the param; a metric pick switches type and keeps params', () => {
    let statement = { type: 'paid-b', params: { range: 'last_7d' } };
    statement = pickOption(statement, range, range.current);
    expect(statement.params).toEqual({});
    statement = pickOption({ type: 'paid-b', params: { range: 'last_7d' } }, metric, metric.alternatives[0]!);
    expect(statement).toEqual({ type: 'paid-c', params: { range: 'last_7d' } });
    expect(pickedOption(statement, metric).value).toBe('paid-c');
  });
});
