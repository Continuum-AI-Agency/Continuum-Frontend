// The shapes real reads arrive in, which broke forms that synthetic data never did (fix wave
// 2026-12-16): event marks piling up on one day, ad names with no spaces, more parts than colours
// and the remainder part, creatives whose thumbnail link expired. Invented names and figures only;
// the shapes copy what the forms-fit bench found on recorded modules.

import { afterEach, describe, expect, it } from 'bun:test';
import { LIVE_COLORS, LIVE_SERIES_NAMES, type LiveTheme } from '@continuum/contracts';
import { cleanup, render } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { GALLERY_NOW, galleryFixtures, galleryModule } from '../../__gallery__/fixtures';
import { ArchetypeBody } from '../../archetypes/ArchetypeBody';
import { type ItemsShape, type SeriesShape, shapeOf } from '../shape';
import { INK, labelWidth, TINT_UNDER_TEXT, textWidth } from '../svg';
import type { AnyFormSpec } from '../types';
import { CREATIVE_FORMS } from './creative';
import { ONE_FORMS } from './one';
import { PARTS_FORMS } from './parts';
import { RELATIONS_FORMS } from './relations';
import { placeEventLabels, TIME_FORMS, type TimelineEvent } from './time';

afterEach(cleanup);

const ALL = [...TIME_FORMS, ...PARTS_FORMS, ...CREATIVE_FORMS, ...ONE_FORMS, ...RELATIONS_FORMS];
const form = (id: string): AnyFormSpec => {
  const found = ALL.find((spec) => spec.id === id);
  if (!found) throw new Error(`no form ${id}`);
  return found;
};

/** Ad names as platforms carry them: pipe-separated, no spaces, all alike at the start. */
const pipeName = (i: number) => `BOFU|Offer|FirstMonth|Nov26-A${i}-PRICE|Video`;
/** Ad set names in capitals, as accounts often name them. */
const capsName = (i: number) => `NORTH // ${i} VIDEO FIRST MONTH // NOVEMBER`;

function spend(names: readonly string[], values: readonly number[]): ItemsShape {
  const shape = shapeOf('ranked_list', {
    rankedBy: 'Most first',
    items: values.map((value, index) => ({
      key: `k${index}`,
      label: names[index] ?? `Item ${index}`,
      figure: { label: 'Spend', value, unit: 'currency', currency: 'USD' },
    })),
  });
  if (shape?.kind !== 'items') throw new Error('expected items');
  return shape;
}

const ADS = spend(
  Array.from({ length: 10 }, (_, i) => pipeName(i + 1)),
  [9500, 8700, 2700, 2600, 2000, 1900, 1700, 1500, 1200, 900],
);
const ADSETS = spend(
  Array.from({ length: 9 }, (_, i) => capsName(i + 1)),
  [22200, 16000, 14100, 10400, 9800, 7700, 4100, 3600, 2300],
);

// --- events-line ----------------------------------------------------------------------------

/** 31 days of a cost per result with gaps, as a real daily read has (no result, no cost). */
function costSeries(events: SeriesShape['events']): SeriesShape {
  const base = Date.parse('2026-10-01T12:00:00Z');
  return {
    kind: 'series',
    metric: {
      label: 'Cost per result',
      unit: 'currency',
      currency: 'USD',
      lowIsGood: true,
      additive: false,
    },
    granularity: 'day',
    series: [
      {
        key: 'a',
        label: 'Campaign A',
        points: Array.from({ length: 31 }, (_, i) => ({
          t: new Date(base + i * 86_400_000).toISOString().slice(0, 10),
          value: i % 3 === 2 ? null : 300 + ((i * 37) % 90),
        })),
      },
    ],
    events,
    anomalies: [],
  };
}

const mark = (date: string, label: string, type = 'decision' as const) => ({
  date,
  type,
  label,
  source: 'Optimizer',
});

/** Four marks on one day (two decisions, two budget moves), then a run of consecutive days. */
const PILED = costSeries([
  mark('2026-10-13', 'Decision · Messages: 5 recommendations decided'),
  mark('2026-10-13', 'Decision · Scheduled visits: 4 recommendations decided'),
  mark('2026-10-13', 'Budget · Messages: +15% on Campaign A'),
  mark('2026-10-13', 'Budget · Scheduled visits: −10% on Campaign B'),
  mark('2026-10-15', 'Payday'),
  ...Array.from({ length: 12 }, (_, i) =>
    mark(`2026-10-${String(16 + i).padStart(2, '0')}`, 'Budget · Messages: +5% on Campaign C'),
  ),
  mark('2026-10-31', 'Payday'),
]);

type Box = { row: 0 | 1; left: number; right: number };
const overlaps = (a: Box, b: Box) => a.row === b.row && a.left < b.right && b.left < a.right;

describe('events-line on marks that pile up', () => {
  const timeline: TimelineEvent[] = PILED.events.map((event) => ({
    t: event.date,
    title: event.label,
    detail: event.date,
    tone: 'accent',
  }));

  for (const width of [320, 400, 520, 700]) {
    it(`labels never overlap and every mark is counted (${width} units)`, () => {
      const xOf = (t: string) => 8 + ((Number(t.slice(8, 10)) - 1) / 30) * (width - 16);
      const placed = placeEventLabels(timeline, xOf, width, 'en');
      const boxes = placed.map((group) => ({
        row: group.row,
        left: group.left,
        right: group.left + group.width,
      }));
      for (const [i, a] of boxes.entries())
        for (const b of boxes.slice(i + 1)) expect(overlaps(a, b)).toBe(false);
      // Inside the drawing, and nothing dropped: the groups hold all 18 marks.
      for (const box of boxes) {
        expect(box.left).toBeGreaterThanOrEqual(0);
        expect(box.right).toBeLessThanOrEqual(width);
      }
      expect(placed.reduce((sum, group) => sum + group.events.length, 0)).toBe(timeline.length);
      // The four marks of 13 Oct are one mark that says so.
      const first = placed[0];
      expect(first?.events.length).toBeGreaterThanOrEqual(4);
      expect(first?.detail).toContain('+');
    });
  }

  it('an upper label leader never runs through a lower label', () => {
    const width = 360;
    const xOf = (t: string) => 8 + ((Number(t.slice(8, 10)) - 1) / 30) * (width - 16);
    const placed = placeEventLabels(timeline, xOf, width, 'es');
    for (const upper of placed.filter((group) => group.row === 0))
      for (const lower of placed.filter((group) => group.row === 1))
        expect(upper.x < lower.left || upper.x > lower.left + lower.width).toBe(true);
  });

  it('draws the metric itself under the marks, and one mark per day', () => {
    const Chart = form('events-line').Chart;
    const { container } = render(<Chart locale="es" shape={PILED} size="L" />);
    expect(container.querySelector('[data-form-series]')).not.toBeNull();
    const counts = [...container.querySelectorAll('[data-form-event]')].map((group) =>
      Number(group.getAttribute('data-form-event-count')),
    );
    expect(counts.reduce((sum, n) => sum + n, 0)).toBe(PILED.events.length);
    // The 13 Oct pile is one labelled group, not four labels on one spot.
    const titles = [...container.querySelectorAll('[data-form-event] text')].map(
      (text) => text.firstChild?.textContent ?? '',
    );
    expect(titles.filter((title) => title.startsWith('Decision · Messages')).length).toBe(1);
  });
});

// --- parts: labels on fills -----------------------------------------------------------------

describe('text printed on a part keeps the card ink and stays inside it', () => {
  /** WCAG relative luminance and ratio, for the token colours. */
  const rgb = (hex: string) => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
  const lum = (c: number[]) =>
    c
      .map((value) => {
        const v = value / 255;
        return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      })
      .reduce((sum, v, i) => sum + v * ([0.2126, 0.7152, 0.0722][i] ?? 0), 0);
  const ratio = (a: number[], b: number[]) =>
    (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
  const tint = (top: number[], alpha: number, under: number[]) =>
    top.map((v, i) => v * alpha + (under[i] ?? 0) * (1 - alpha));

  for (const theme of ['light', 'dark'] as LiveTheme[]) {
    it(`the ink reads at 4.5:1 on every tinted series colour and on the remainder (${theme})`, () => {
      const colors = LIVE_COLORS[theme];
      const card = rgb(colors.neutral.surface);
      const ink = rgb(colors.neutral.ink);
      // The remainder part paints INK.dim: muted ink at 28% over the card.
      const dim = tint(rgb(colors.neutral.inkMuted), 0.28, card);
      for (const fill of [...LIVE_SERIES_NAMES.map((name) => rgb(colors.series[name])), dim]) {
        expect(ratio(ink, tint(fill, TINT_UNDER_TEXT, card))).toBeGreaterThanOrEqual(4.5);
      }
    });
  }

  for (const id of ['treemap', 'stacked-100']) {
    it(`${id}: tinted parts, labels in the card's ink (never a fixed inverse ink)`, () => {
      const Chart = form(id).Chart;
      const { container } = render(<Chart locale="es" shape={ADS} size="L" />);
      const texts = [...container.querySelectorAll('svg text')];
      expect(texts.length).toBeGreaterThan(0);
      for (const text of texts) {
        expect(text.getAttribute('fill')).toBe(INK.text);
      }
      for (const rect of container.querySelectorAll('[data-form-item] rect'))
        expect(Number(rect.getAttribute('fill-opacity'))).toBe(TINT_UNDER_TEXT);
    });
  }

  it('treemap: a name in capitals is cut to its tile, and a tile too small says nothing', () => {
    const Chart = form('treemap').Chart;
    const { container } = render(<Chart locale="es" shape={ADSETS} size="L" />);
    let labelled = 0;
    for (const tile of container.querySelectorAll('[data-form-item]')) {
      const rect = tile.querySelector('rect');
      const width = Number(rect?.getAttribute('width')) + 2;
      const [name, value] = [...tile.querySelectorAll('text')].map(
        (text) => text.firstChild?.textContent ?? '',
      );
      if (!name || !value) continue;
      labelled += 1;
      expect(labelWidth(name, 11)).toBeLessThanOrEqual(width - 14 + 0.5);
      expect(textWidth(value)).toBeLessThanOrEqual(width - 14 + 0.5);
    }
    expect(labelled).toBeGreaterThan(0);
  });

  it('funnel: the last stage is a tint with the card ink, not white on the series blue', () => {
    const shape = shapeOf('funnel', {
      stages: ['Impressions', 'Clicks', 'Sales'].map((label, i) => ({
        key: `s${i}`,
        label,
        figure: { label, value: [10000, 900, 150][i] ?? 0, unit: 'count' },
        fromPrevious: [null, 0.09, 0.17][i] ?? null,
      })),
    });
    if (!shape) throw new Error('expected stages');
    const Chart = form('funnel').Chart;
    const { container } = render(<Chart locale="en" shape={shape} size="M" />);
    const last = [...container.querySelectorAll('[data-form-item]')].at(-1);
    expect(last?.querySelector('rect')?.getAttribute('fill-opacity')).toBe(String(TINT_UNDER_TEXT));
    expect(last?.querySelector('text')?.getAttribute('fill')).toBe(INK.text);
  });

  it('before-after: figures and the arrow in text inks, not the fills', () => {
    const shape = shapeOf('metric_hero', {
      figure: {
        label: 'Customers',
        value: 48,
        unit: 'count',
        delta: { value: -8, kind: 'percent', direction: 'down', good: false },
      },
    });
    if (!shape) throw new Error('expected a figure');
    const Chart = form('before-after').Chart;
    const { container } = render(<Chart locale="en" shape={shape} size="S" />);
    const fills = [...container.querySelectorAll('text')].map((text) => text.getAttribute('fill'));
    expect(fills).toContain(INK.badText);
    expect(fills).not.toContain(INK.bad);
    expect(fills).not.toContain(INK.accent);
  });
});

// --- names with no spaces in HTML -----------------------------------------------------------

describe('a long name with no spaces breaks instead of running off the card', () => {
  it('the take line of every form breaks anywhere', () => {
    const fixture = galleryFixtures('es').find((entry) => entry.key === 'table-ads');
    if (!fixture) throw new Error('no table-ads fixture');
    const module = galleryModule(
      fixture,
      { status: 'ready', data: fixture.data, asOf: GALLERY_NOW, source: { surface: 'http' } },
      'ready',
    );
    const { getByTestId } = render(
      <NextIntlClientProvider locale="es" messages={{}} timeZone="UTC">
        <ArchetypeBody module={module} />
      </NextIntlClientProvider>,
    );
    const take = getByTestId('live-form-take');
    expect(take.textContent).toContain('BOFU|');
    expect(take.className).toContain('[overflow-wrap:anywhere]');
  });

  it('gallery: a tile with no thumbnail shows two lines of name, clear of its figure chip', () => {
    const shape = shapeOf('media_grid', {
      items: Array.from({ length: 4 }, (_, i) => ({
        id: `x${i}`,
        kind: 'image',
        caption: capsName(i + 1),
        // A signed platform link past its end: the tile draws the name instead.
        thumbnailUrl: `https://scontent.example.fbcdn.net/v/t${i}.jpg?oe=5F000000`,
        figures: [{ label: 'Cost per result', value: 30 + i, unit: 'currency', currency: 'USD' }],
      })),
    });
    if (shape?.kind !== 'items') throw new Error('expected items');
    const Chart = form('gallery').Chart;
    const { container } = render(<Chart locale="en" shape={shape} size="L" />);
    const names = [...container.querySelectorAll('[data-form-tile-name]')];
    expect(names.length).toBe(4);
    for (const name of names) {
      // Above the chip's row (bottom-1.5 + one text-xs line), never under it.
      expect(name.className).toContain('bottom-7');
      const words = name.firstElementChild;
      expect(words?.className).toContain('line-clamp-2');
      expect(words?.className).toContain('[overflow-wrap:anywhere]');
    }
  });
});
