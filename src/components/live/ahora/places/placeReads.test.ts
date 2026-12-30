// What Ahora's places read from the modules the Backend serves (the gallery's invented morning and
// afternoon, ../../__gallery__/ahora.ts, in the Backend's shapes): the month's pace off its first
// row, the best pieces off each grid, the pieces waiting in the studio and the tiring ad.

import { describe, expect, it } from 'bun:test';
import {
  type AlertData,
  alertDataSchema,
  feedDataSchema,
  type MediaGridData,
  mediaGridDataSchema,
  type TableData,
  tableDataSchema,
} from '@continuum/contracts';
import { ahoraSceneModules } from '../../__gallery__/ahora';
import { bestOf, daysToMonthEnd, fadingOf, overnightOf, pacingOf, studioOf } from './placeReads';

const moduleOf = (scene: 'morning' | 'afternoon', type: string) => {
  const found = ahoraSceneModules(scene, 'es').find((module) => module.type === type);
  if (!found) throw new Error(`no ${type} in the ${scene}`);
  return found.envelope.data;
};
const table = (scene: 'morning' | 'afternoon', type: string): TableData =>
  tableDataSchema.parse(moduleOf(scene, type));
const grid = (type: string): MediaGridData => mediaGridDataSchema.parse(moduleOf('morning', type));
const alert = (scene: 'morning' | 'afternoon'): AlertData =>
  alertDataSchema.parse(moduleOf(scene, 'fading-creative-alert'));

describe('pacingOf', () => {
  it('reads the head row: spent, plan, the close at this pace and how far off the plan', () => {
    const pace = pacingOf(table('morning', 'paid-budget-pacing'));
    expect(pace?.spent.value).toBe(174_600);
    expect(pace?.plan?.value).toBe(186_000);
    expect(pace?.projected?.value).toBe(180_400);
    expect(pace?.spentShare).toBeCloseTo(0.939, 3);
    expect(pace?.projectedShare).toBeCloseTo(0.97, 3);
    expect(pace?.off).toBeCloseTo(-0.0301, 3);
  });

  it('has no share or gap without a plan, and nothing without a spent figure', () => {
    const data = table('morning', 'paid-budget-pacing');
    const head = data.rows[0];
    if (!head) throw new Error('no head row');
    const unplanned: TableData = {
      ...data,
      rows: [
        {
          ...head,
          cells: {
            ...head.cells,
            plan: { figure: { label: 'Plan', value: null, unit: 'currency', currency: 'MXN' } },
          },
        },
      ],
    };
    expect(pacingOf(unplanned)).toMatchObject({ plan: null, spentShare: null, off: null });
    expect(pacingOf({ ...data, rows: [] })).toBeNull();
  });
});

describe('daysToMonthEnd', () => {
  it("counts the days left in the brand's month", () => {
    expect(daysToMonthEnd('2026-12-30')).toBe(1);
    expect(daysToMonthEnd('2026-12-31')).toBe(0);
    expect(daysToMonthEnd('2027-02-01')).toBe(27);
    expect(daysToMonthEnd('2028-02-27')).toBe(2);
  });
});

describe('bestOf', () => {
  it('names each grid by what it is ranked on, with the window, three tiles and their figures', () => {
    expect(bestOf(grid('home-creative'), 'es')).toMatchObject({
      label: 'clases de prueba',
      window: '7 días',
      tiles: [
        { badge: '186 · nuevo 1.º', video: true },
        { badge: '142', video: false },
        { badge: '96', video: true },
      ],
    });
    // The shared figure rule shortens counts from 100 mil up, so reach reads whole here.
    expect(bestOf(grid('organic-top-posts'), 'es')?.tiles.map((tile) => tile.badge)).toEqual([
      '12,400',
      '8,900',
      '6,100',
    ]);
  });

  it("puts the item's own mark after its figure (a new leader by the afternoon)", () => {
    const afternoon = mediaGridDataSchema.parse(moduleOf('afternoon', 'home-creative'));
    expect(bestOf(afternoon, 'es')?.tiles[0]?.badge).toBe('214 · nuevo 1.º');
  });

  it('is nothing for an empty grid', () => {
    expect(bestOf({ items: [] }, 'es')).toBeNull();
  });
});

describe('studioOf', () => {
  it('lists the pieces waiting for review, by name', () => {
    expect(studioOf(table('morning', 'library-review-queue'))).toEqual({
      pieces: [{ key: 'asset-1', name: 'Reel «Reto de enero»', video: true }],
    });
    expect(studioOf(table('afternoon', 'library-review-queue')).pieces).toHaveLength(3);
  });
});

describe('fadingOf', () => {
  it('reads the ad, what it spent, the reason and the buttons', () => {
    expect(fadingOf(alert('morning'))).toMatchObject({
      name: 'Prospección – Video 15s',
      figures: [{ label: 'Inversión · 7 días', value: 6_240, currency: 'MXN' }],
      body: 'Frecuencia 4.6 y costo por clase 18% más alto en 7 días, y sigue gastando.',
      actions: [
        { label: 'Cambiar el creativo', kind: 'execute', value: 'swap-ad-creative' },
        { label: 'Preguntar a Jaina', kind: 'ask' },
      ],
      tiring: true,
    });
  });

  it('says nothing is tiring when the alert is only information', () => {
    expect(fadingOf(alert('afternoon'))?.tiring).toBe(false);
  });
});

describe('overnightOf', () => {
  const feed = () => feedDataSchema.parse(moduleOf('morning', 'home-overnight'));
  it('keeps what ran between 22:00 and 07:00 in the brand’s day, oldest first, with its time', () => {
    const night = overnightOf(feed(), '2026-12-30', 'America/Mexico_City');
    expect(night.map((item) => [item.time, item.title, item.mark])).toEqual([
      ['02:00', 'El Optimizer bajó «Remarketing – Video» de $900 a $800 diarios', 'meta'],
      ['06:00', 'Salieron 2 de las 3 publicaciones de la mañana', 'organic'],
      ['06:40', 'Meta aprobó 2 anuncios nuevos de «Lanzamiento HIIT»', 'meta'],
    ]);
    expect(night[0]?.body).toBe('Tu regla de costo por clase · se puede deshacer');
  });

  it('leaves out what ran outside the night, and is empty on another day', () => {
    const data = feed();
    const day = {
      ...data,
      items: [...data.items, { id: 'noon', at: '2026-12-30T18:00:00.000Z', title: 'x' }],
    };
    expect(overnightOf(day, '2026-12-30', 'America/Mexico_City')).toHaveLength(3);
    expect(overnightOf(data, '2026-12-31', 'America/Mexico_City')).toEqual([]);
  });
});
