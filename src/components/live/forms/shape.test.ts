// Reading a module's payload as a drawable shape, against the payloads the Backend's own Live
// mappers recorded (archetypes/__fixtures__/recorded.json), plus the rules a shape must keep:
// a cost per result is a rate (never summed, low is good), spend is additive, one measured item
// or mixed units draw nothing.

import { describe, expect, it } from 'bun:test';
import type { LiveFigure, LiveProjection } from '@continuum/contracts';
import { RECORDED } from '../archetypes/__fixtures__';
import { metricOf, rankedItems, shapeOf } from './shape';

const ready = RECORDED.filter((entry) => entry.envelope.status === 'ready');
const dataOf = (entry: (typeof ready)[number]) => (entry.envelope as { data?: unknown }).data;

describe('shapeOf on recorded payloads', () => {
  it('reads recorded ranked lists, breakdowns, kpi strips, heroes and series as shapes', () => {
    // A single measured item (one opportunity) has nothing to compare, so it keeps its renderer;
    // every archetype still has recorded payloads that draw.
    const drawable = [
      'ranked_list',
      'breakdown',
      'kpi_strip',
      'metric_hero',
      'timeseries',
    ] as const;
    for (const archetype of drawable) {
      const entries = ready.filter((entry) => entry.archetype === archetype);
      const shaped = entries.filter((entry) => shapeOf(entry.archetype, dataOf(entry)) != null);
      expect({ archetype, shaped: shaped.length > 0 }).toEqual({ archetype, shaped: true });
    }
  });

  it('names the shape kind by what the payload says', () => {
    const kinds = new Map<string, Set<string>>();
    for (const entry of ready) {
      const shape = shapeOf(entry.archetype, dataOf(entry));
      if (!shape) continue;
      const set = kinds.get(entry.archetype) ?? new Set<string>();
      set.add(shape.kind);
      kinds.set(entry.archetype, set);
    }
    expect([...(kinds.get('timeseries') ?? [])]).toEqual(['series']);
    expect([...(kinds.get('ranked_list') ?? [])]).toEqual(['items']);
    expect(kinds.get('metric_hero')?.has('figure')).toBe(true);
  });

  it('leaves prose, alerts and forms to their own renderers', () => {
    for (const entry of ready.filter((e) =>
      ['narrative', 'alert', 'feed', 'executable_form', 'questionnaire', 'calendar'].includes(
        e.archetype,
      ),
    )) {
      expect(shapeOf(entry.archetype, dataOf(entry))).toBeNull();
    }
  });
});

const figure = (
  label: string,
  value: number | null,
  unit: LiveFigure['unit'] = 'currency',
): LiveFigure => ({
  label,
  value,
  unit,
  ...(unit === 'currency' ? { currency: 'USD' } : {}),
});

describe('metricOf', () => {
  it('reads a cost per result as a rate where low is good', () => {
    expect(metricOf(figure('Cost per result', 1))).toMatchObject({
      lowIsGood: true,
      additive: false,
    });
    expect(metricOf(figure('Costo por conversación', 1))).toMatchObject({
      lowIsGood: true,
      additive: false,
    });
    expect(metricOf(figure('CPA', 1))).toMatchObject({ lowIsGood: true, additive: false });
  });
  it('reads spend and counts as additive, percents and ROAS as rates', () => {
    expect(metricOf(figure('Spend', 1))).toMatchObject({ lowIsGood: false, additive: true });
    expect(metricOf(figure('Results', 1, 'count'))).toMatchObject({ additive: true });
    expect(metricOf(figure('CTR', 1, 'percent'))).toMatchObject({ additive: false });
    expect(metricOf(figure('ROAS', 1, 'multiplier'))).toMatchObject({ additive: false });
  });
});

describe('items shapes', () => {
  const ranked = (items: { label: string; figure: LiveFigure }[]) => ({
    rankedBy: 'test',
    items: items.map((item, index) => ({ key: `k${index}`, ...item })),
  });

  it('ranks a cost lowest first and spend highest first', () => {
    const cost = shapeOf(
      'ranked_list',
      ranked([
        { label: 'A', figure: figure('Cost per result', 30) },
        { label: 'B', figure: figure('Cost per result', 10) },
      ]),
    );
    expect(cost?.kind).toBe('items');
    if (cost?.kind === 'items')
      expect(rankedItems(cost).map((item) => item.label)).toEqual(['B', 'A']);
    const spend = shapeOf(
      'ranked_list',
      ranked([
        { label: 'A', figure: figure('Spend', 30) },
        { label: 'B', figure: figure('Spend', 10) },
      ]),
    );
    if (spend?.kind === 'items')
      expect(rankedItems(spend).map((item) => item.label)).toEqual(['A', 'B']);
  });

  it('draws nothing for one measured item or mixed units', () => {
    expect(
      shapeOf(
        'ranked_list',
        ranked([
          { label: 'A', figure: figure('Spend', 30) },
          { label: 'B', figure: figure('Spend', null) },
        ]),
      ),
    ).toBeNull();
    expect(
      shapeOf(
        'ranked_list',
        ranked([
          { label: 'A', figure: figure('Spend', 30) },
          { label: 'B', figure: figure('Results', 3, 'count') },
        ]),
      ),
    ).toBeNull();
  });

  it('reads a table by its label column and first measured figure column', () => {
    const shape = shapeOf('table', {
      columns: [
        { key: 'name', label: 'Ad set', kind: 'text' },
        { key: 'spend', label: 'Spend', kind: 'figure' },
        { key: 'cpa', label: 'Cost per result', kind: 'figure' },
      ],
      rows: [
        {
          key: 'r1',
          cells: {
            name: { text: 'North' },
            spend: { figure: figure('Spend', 200) },
            cpa: { figure: figure('Cost per result', 20) },
          },
        },
        {
          key: 'r2',
          cells: {
            name: { text: 'South' },
            spend: { figure: figure('Spend', 100) },
            cpa: { figure: figure('Cost per result', 25) },
          },
        },
      ],
    });
    expect(shape?.kind).toBe('items');
    if (shape?.kind === 'items') {
      expect(shape.metric.label).toBe('Spend');
      expect(shape.items.map((item) => item.label)).toEqual(['North', 'South']);
      expect(shape.items[0]?.extra.map((extra) => extra.label)).toEqual(['Cost per result']);
    }
  });

  it("keeps a table row's picture on its item, so a form can draw it (QE-23)", () => {
    const shape = shapeOf('table', {
      columns: [
        { key: 'name', label: 'Ad', kind: 'text' },
        { key: 'spend', label: 'Spend', kind: 'figure' },
      ],
      rows: [
        {
          key: 'r1',
          cells: { name: { text: 'North' }, spend: { figure: figure('Spend', 200) } },
          thumbnailUrl: 'https://img.example/north.jpg',
        },
        { key: 'r2', cells: { name: { text: 'South' }, spend: { figure: figure('Spend', 100) } } },
      ],
    });
    if (shape?.kind !== 'items') throw new Error('expected items');
    expect(shape.items.map((item) => item.thumbnailUrl ?? null)).toEqual([
      'https://img.example/north.jpg',
      null,
    ]);
  });
});

describe('metricOf — honest colour', () => {
  it('spend is neither good nor bad; a cost per result is low-is-good; results are high-is-good', () => {
    expect(metricOf({ label: 'Inversión', unit: 'currency', currency: 'MXN' }).neutral).toBe(true);
    expect(metricOf({ label: 'Spend', unit: 'currency' }).neutral).toBe(true);
    const cost = metricOf({ label: 'Costo por resultado', unit: 'currency' });
    expect(cost.lowIsGood).toBe(true);
    expect(cost.neutral).toBeUndefined();
    expect(metricOf({ label: 'Resultados', unit: 'count' }).neutral).toBeUndefined();
  });
});

describe('partColor', () => {
  it('draws a platform in its own colour and anything else by its place', async () => {
    const { partColor } = await import('./svg');
    expect(partColor(1, 'Meta')).toBe('var(--platform-meta)');
    expect(partColor(0, 'Google Ads')).toBe('var(--platform-google)');
    expect(partColor(0, 'Instagram')).toBe(partColor(0));
  });
});

describe('shapeOf · timeseries projection', () => {
  const points = ['2026-01-01', '2026-01-02', '2026-01-03'].map((t, i) => ({ t, value: 10 + i }));
  const base = {
    unit: 'count',
    granularity: 'day',
    series: [{ key: 'leads', label: 'Leads', points }],
  };
  const skipped: LiveProjection = {
    status: 'skipped',
    reason: 'short_history',
    detail: { es: 'Pocos días.', en: 'Few days.' },
  };

  it('keeps the projection the payload carries', () => {
    const shape = shapeOf('timeseries', { ...base, projection: skipped });
    expect(shape?.kind === 'series' ? shape.projection : undefined).toEqual(skipped);
  });

  it('leaves it out when the payload has none', () => {
    const shape = shapeOf('timeseries', base);
    expect(shape?.kind === 'series' && 'projection' in shape).toBe(false);
  });
});
