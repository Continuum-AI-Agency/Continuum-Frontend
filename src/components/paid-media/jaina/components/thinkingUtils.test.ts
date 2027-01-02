import { describe, expect, it } from 'bun:test';
import { createTranslator } from 'next-intl';

import en from '../../../../../messages/scale/en.json';
import es from '../../../../../messages/scale/es.json';
import {
  deriveLiveStatusLabel,
  formatThoughtDuration,
  formatToolLabel,
  humanizeStage,
} from './thinkingUtils';

function entry(stage: string, data: Record<string, unknown> = {}) {
  return { stage, at: '2026-06-10T00:00:00.000Z', data };
}

function entryAt(at: string, stage = 'thinking') {
  return { stage, at, data: {} };
}

describe('humanizeStage', () => {
  it('turns a snake_case stage into a readable label', () => {
    expect(humanizeStage('report_ready')).toBe('Report ready');
  });

  it('falls back to Working for an empty stage', () => {
    expect(humanizeStage('')).toBe('Working');
  });
});

describe('deriveLiveStatusLabel', () => {
  it('returns null when there is no progress', () => {
    expect(deriveLiveStatusLabel([])).toBeNull();
  });

  it('surfaces the latest meaningful stage label', () => {
    const reasoning = [entry('thinking'), entry('synthesis_start')];
    expect(deriveLiveStatusLabel(reasoning)).toBe('Writing report');
  });

  it('names the tool being pulled from the latest tool_start entry', () => {
    const reasoning = [entry('thinking'), entry('tool_start', { tool_name: 'get_campaigns' })];
    expect(deriveLiveStatusLabel(reasoning)).toBe('Pulling get campaigns');
  });

  it('humanizes an unknown stage rather than dropping it', () => {
    expect(deriveLiveStatusLabel([entry('crunching_numbers')])).toBe('Crunching numbers');
  });

  it('tracks the most recent entry as the run progresses', () => {
    const reasoning = [
      entry('tool_start', { tool_name: 'get_campaigns' }),
      entry('tool_complete', { tool_name: 'get_campaigns' }),
      entry('synthesis_start'),
    ];
    expect(deriveLiveStatusLabel(reasoning)).toBe('Writing report');
  });
});

describe('formatThoughtDuration', () => {
  it('returns null with fewer than two entries', () => {
    expect(formatThoughtDuration([])).toBeNull();
    expect(formatThoughtDuration([entryAt('2026-06-10T00:00:00.000Z')])).toBeNull();
  });

  it('rounds the first-to-last span to whole seconds', () => {
    const reasoning = [
      entryAt('2026-06-10T00:00:00.000Z'),
      entryAt('2026-06-10T00:00:02.400Z'),
      entryAt('2026-06-10T00:00:05.100Z'),
    ];
    expect(formatThoughtDuration(reasoning)).toBe('Thought for 5s');
  });

  it('returns null for sub-second spans so the caller can fall back', () => {
    const reasoning = [entryAt('2026-06-10T00:00:00.000Z'), entryAt('2026-06-10T00:00:00.300Z')];
    expect(formatThoughtDuration(reasoning)).toBeNull();
  });

  it('ignores unparseable timestamps', () => {
    const reasoning = [entryAt('not-a-date'), entryAt('also-bad')];
    expect(formatThoughtDuration(reasoning)).toBeNull();
  });
});

describe('formatToolLabel', () => {
  const translators = {
    en: createTranslator({ locale: 'en', messages: { scale: en }, namespace: 'scale' }),
    es: createTranslator({ locale: 'es', messages: { scale: es }, namespace: 'scale' }),
  };

  it('uses the worded display name when the tool call carries one', () => {
    expect(formatToolLabel('get_key_metrics', undefined, 'Key metrics')).toBe('Key metrics');
    expect(formatToolLabel('router', translators.es, 'Elegir especialista')).toBe(
      'Elegir especialista',
    );
  });

  it('falls back to the tool name when the display name is missing or blank', () => {
    expect(formatToolLabel('get_key_metrics')).toBe('get key metrics');
    expect(formatToolLabel('get_key_metrics', undefined, null)).toBe('get key metrics');
    expect(formatToolLabel('get_key_metrics', undefined, '')).toBe('get key metrics');
    expect(formatToolLabel('get_key_metrics', undefined, '   ')).toBe('get key metrics');
  });

  it('names the router in English when no translator is given', () => {
    expect(formatToolLabel('router')).toBe('Consulting the Council');
  });

  it('names the router in the reader\'s language', () => {
    expect(formatToolLabel('router', translators.en)).toBe('Consulting the Council');
    expect(formatToolLabel('router', translators.es)).toBe('Consultando al Consejo');
  });

  it('keeps the tool\'s own name in every language', () => {
    expect(formatToolLabel('get_campaign_insights', translators.es)).toBe('get campaign insights');
    expect(formatToolLabel('search', translators.en)).toBe('search');
    expect(formatToolLabel('', translators.es)).toBe('');
  });
});
