// Every chart can be pointed at (Live 1.0, stage 6.2): on every form of every family, hovering a
// mark reads it, the keyboard reaches it as one tab stop and walks it with the arrows, and a click
// or Enter attaches that mark (what it is and its figure) to the question, through the same
// selection seam a trend's day uses. Synthetic data only.

import { afterEach, describe, expect, it } from 'bun:test';
import {
  type LiveArchetype,
  type LiveFigure,
  type LiveModule,
  type LiveSelectionElement,
  liveReady,
} from '@continuum/contracts';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { moduleOf, RECORDED } from '../archetypes/__fixtures__';
import { LiveSelectionContext, type LiveSelectionContextValue } from '../ask/context';
import { LIVE_FORMS } from './choose';
import { pointReads } from './pointRead';
import { shapeOf, type VisualShape } from './shape';
import type { AnyFormSpec, FormFamily } from './types';
import { VisualCard } from './VisualCard';

afterEach(cleanup);

const usd = (label: string, value: number | null): LiveFigure => ({
  label,
  value,
  unit: 'currency',
  currency: 'USD',
});
const count = (label: string, value: number | null): LiveFigure => ({
  label,
  value,
  unit: 'count',
});
const days = (n: number) =>
  Array.from({ length: n }, (_, index) => `2026-11-${String(index + 1).padStart(2, '0')}`);

const PAYLOADS: ReadonlyArray<readonly [LiveArchetype, unknown]> = [
  [
    'ranked_list',
    {
      rankedBy: 'Spend',
      items: [120, 90, 75, 40, 22].map((value, index) => ({
        key: `item-${index}`,
        label: `Item ${index + 1}`,
        figure: usd('Spend', value),
        secondary: [count('Results', 10 + index * 3)],
        thumbnailUrl: `https://example.test/${index}.jpg`,
      })),
    },
  ],
  [
    'ranked_list',
    {
      rankedBy: 'Cost per result',
      items: [12, 9, 7.5, 4].map((value, index) => ({
        key: `cost-${index}`,
        label: `Ad set ${index + 1}`,
        figure: usd('Cost per result', value),
      })),
    },
  ],
  [
    'breakdown',
    {
      dimension: 'Platform',
      total: usd('Spend', 1000),
      slices: [500, 300, 150, 50].map((value, index) => ({
        key: `slice-${index}`,
        label: `Channel ${index + 1}`,
        figure: usd('Spend', value),
        share: value / 1000,
      })),
    },
  ],
  [
    'metric_hero',
    {
      figure: {
        ...count('Leads', 12),
        delta: { value: 20, kind: 'percent', direction: 'up', good: true, versus: 'last week' },
      },
      target: count('Leads goal', 20),
      spark: days(6).map((t, index) => ({ t, value: 5 + index })),
    },
  ],
  [
    'kpi_strip',
    { figures: [usd('Spend', 900), count('Leads', 40), count('Clicks', 1200)], window: '7 days' },
  ],
  [
    'comparison',
    {
      basis: 'This week vs last week',
      subjects: [
        {
          key: 'now',
          label: 'This week',
          figures: [count('Leads', 40), count('Clicks', 900), count('Calls', 12)],
        },
        {
          key: 'before',
          label: 'Last week',
          figures: [count('Leads', 32), count('Clicks', 1000), count('Calls', 9)],
        },
      ],
    },
  ],
  [
    'funnel',
    {
      stages: [
        {
          key: 'seen',
          label: 'Impressions',
          figure: count('Impressions', 10000),
          fromPrevious: null,
        },
        { key: 'click', label: 'Clicks', figure: count('Clicks', 400), fromPrevious: 0.04 },
        { key: 'lead', label: 'Leads', figure: count('Leads', 40), fromPrevious: 0.1 },
      ],
    },
  ],
  [
    'timeseries',
    {
      unit: 'count',
      granularity: 'day',
      series: ['Clicks', 'Leads'].map((label, line) => ({
        key: label.toLowerCase(),
        label,
        points: days(10).map((t, index) => ({ t, value: 20 + ((index * 7 + line * 13) % 17) })),
      })),
    },
  ],
  [
    // Three weeks of one line: the calendar, the weekday rose and the histogram need 14+ days.
    'timeseries',
    {
      unit: 'count',
      granularity: 'day',
      series: [
        {
          key: 'leads',
          label: 'Leads',
          points: days(21).map((t, index) => ({ t, value: 10 + ((index * 5) % 11) })),
        },
      ],
    },
  ],
  [
    'sankey',
    {
      nodes: [
        { key: 'budget', label: 'Budget', kind: 'budget' },
        { key: 'a', label: 'Channel A', kind: 'platform' },
        { key: 'b', label: 'Channel B', kind: 'platform' },
      ],
      flows: [
        { key: 'budget-a', from: 'budget', to: 'a', amount: usd('Spend', 600) },
        { key: 'budget-b', from: 'budget', to: 'b', amount: usd('Spend', 400) },
      ],
    },
  ],
  [
    'bubble_map',
    {
      x: {
        label: 'Rational ↔ Emotional',
        unit: 'score',
        lowLabel: 'Rational',
        highLabel: 'Emotional',
      },
      y: { label: 'Price ↔ Value', unit: 'score', lowLabel: 'Price', highLabel: 'Value' },
      sizeLabel: 'Ads running',
      bubbles: [
        [80, 70, 12],
        [30, 20, 4],
        [40, 60, 20],
      ].map(([x, y, size], index) => ({
        key: `angle-${index}`,
        label: `Angle ${index + 1}`,
        owner: 'own',
        x: { label: 'x', value: x, unit: 'score' },
        y: { label: 'y', value: y, unit: 'score' },
        size: count('Ads running', size ?? 0),
      })),
    },
  ],
];

const base = RECORDED.find((entry) => entry.envelope.status === 'ready');
if (!base) throw new Error('no recorded module');

type Case = { module: LiveModule; shape: VisualShape };
const CASES: Case[] = PAYLOADS.flatMap(([archetype, data]) => {
  const shape = shapeOf(archetype, data);
  if (!shape) throw new Error(`the ${archetype} fixture draws no shape`);
  const module = moduleOf(base, {
    archetype,
    params: { window: 'last_7d' },
    envelope: liveReady({ surface: 'mcp' }, data),
  } as Partial<LiveModule>);
  return [{ module, shape }];
});

function caseFor(form: AnyFormSpec): Case | undefined {
  return CASES.find(({ shape }) => shape.kind === form.kind && form.fits(shape));
}

type Picked = { module: LiveModule; elements: readonly LiveSelectionElement[] };

function draw(form: AnyFormSpec, { module, shape }: Case) {
  const picked: Picked[] = [];
  const spy: LiveSelectionContextValue = {
    select: (pointedModule, elements) => {
      picked.push({ module: pointedModule, elements });
    },
    isSelected: () => false,
  };
  const view = render(
    <NextIntlClientProvider locale="en" messages={{}} timeZone="UTC">
      <LiveSelectionContext.Provider value={spy}>
        <VisualCard dataView={null} form={form} module={module} shape={shape} size="L" />
      </LiveSelectionContext.Provider>
    </NextIntlClientProvider>,
  );
  return { ...view, picked };
}

/** Whatever readout the form shows: the shared one, a trend's day card or a slot form's own. */
function readout(root: HTMLElement): string | null {
  const found = root.querySelector(
    '[data-testid="live-form-point"], [data-testid="live-form-day"], [data-testid="live-form-readout"]',
  );
  return found?.textContent ?? null;
}

/** What a mark's tag stands for in the shape: its name and the figure drawn on it. */
function expected(shape: VisualShape, tag: string): { label: string; value?: number } {
  const key = tag.split(':')[0] ?? tag;
  switch (shape.kind) {
    case 'items': {
      const item = shape.items.find((candidate) => candidate.key === key);
      return { label: item?.label ?? '?', value: item?.value ?? undefined };
    }
    case 'subjects': {
      // A figure of one subject (`subject:figure`) or one figure across them (a dumbbell row).
      const [subjectKey, figureLabel] = tag.includes(':') ? tag.split(':') : [undefined, tag];
      const owner = shape.subjects.find((candidate) => candidate.key === (subjectKey ?? key));
      const figure = (owner ?? shape.subjects[0])?.figures.find((f) => f.label === figureLabel);
      if (figure && (subjectKey || !owner))
        return {
          label: `${(owner ?? shape.subjects[0])?.label} · ${figure.label}`,
          value: figure.value ?? undefined,
        };
      const subject = shape.subjects.find((candidate) => candidate.key === key);
      return { label: subject?.label ?? '?', value: subject?.figures[0]?.value ?? undefined };
    }
    case 'stages': {
      const stage = shape.stages.find((candidate) => candidate.key === key);
      return { label: stage?.label ?? '?', value: stage?.figure.value ?? undefined };
    }
    case 'figure':
      return { label: shape.figure.label, value: shape.figure.value ?? undefined };
    case 'figures': {
      const figure = shape.figures.find((candidate) => candidate.label === tag);
      return { label: figure?.label ?? '?', value: figure?.value ?? undefined };
    }
    case 'series': {
      const point = shape.series[0]?.points.find((candidate) => candidate.t === tag);
      return { label: tag, value: point?.value ?? undefined };
    }
    case 'flows': {
      const link = shape.links.find((candidate) => candidate.key === tag);
      const names = new Map(shape.nodes.map((node) => [node.key, node.label]));
      return {
        label: `${names.get(link?.from ?? '')} → ${names.get(link?.to ?? '')}`,
        value: link?.value,
      };
    }
    case 'bubbles': {
      const placed = shape.placed.find((candidate) => candidate.bubble.key === tag);
      return { label: placed?.bubble.label ?? '?', value: placed?.bubble.size.value ?? undefined };
    }
  }
}

function expectAttached(
  picked: Picked | undefined,
  module: LiveModule,
  shape: VisualShape,
  tag: string,
) {
  expect(picked?.module).toBe(module);
  // The module carries its window (params) to the question; the element names the point.
  expect(picked?.module.params).toEqual({ window: 'last_7d' });
  const first = picked?.elements[0];
  const want = expected(shape, tag);
  expect(first?.label).toBe(want.label);
  expect(first?.value).toBe(want.value);
  if (shape.kind === 'series') expect(first?.from).toBe(tag);
}

const FAMILIES: readonly FormFamily[] = [
  'one',
  'time',
  'rank',
  'compare',
  'parts',
  'relations',
  'creative',
  'status',
  'flow',
  'map',
];

describe('every chart can be pointed at', () => {
  it('has a fixture for every form', () => {
    expect(LIVE_FORMS.filter((form) => !caseFor(form)).map((form) => form.id)).toEqual([]);
  });

  for (const family of FAMILIES) {
    describe(`the ${family} family`, () => {
      for (const form of LIVE_FORMS.filter((candidate) => candidate.family === family)) {
        const drawn = caseFor(form);
        if (!drawn) continue;

        it(`${form.id}: hovering a mark reads it`, () => {
          const view = draw(form, drawn);
          const marks = view.container.querySelectorAll<HTMLElement>(
            '[data-form-item][role="button"]',
          );
          expect(marks.length).toBeGreaterThan(0);
          const mark = marks[marks.length - 1] as HTMLElement;
          expect(readout(view.container)).toBeNull();
          fireEvent.pointerOver(mark);
          fireEvent.pointerEnter(mark);
          const tag = mark.getAttribute('data-form-item') ?? '';
          const read = readout(view.container) ?? '';
          expect(read.length).toBeGreaterThan(0);
          if (!mark.hasAttribute('data-form-slot'))
            expect(read).toContain(
              pointReads(drawn.shape, 'en').get(tag)?.title ?? tag.split(':')[0],
            );
          expect(mark.getAttribute('aria-label')?.length).toBeGreaterThan(0);
        });

        it(`${form.id}: one tab stop, the arrows walk it, Enter attaches the point`, () => {
          const view = draw(form, drawn);
          const stops = view.container.querySelectorAll<HTMLElement>(
            '[data-form-item][tabindex="0"]',
          );
          expect(stops).toHaveLength(1);
          const first = stops[0] as HTMLElement;
          act(() => first.focus());
          expect(readout(view.container)).not.toBeNull();
          const marks = view.container.querySelectorAll('[data-form-item][role="button"]');
          let target: Element = first;
          if (marks.length > 1) {
            fireEvent.keyDown(first, { key: 'ArrowRight' });
            target = document.activeElement as Element;
            expect(target).not.toBe(first);
            expect(target.hasAttribute('data-form-item')).toBe(true);
          }
          fireEvent.keyDown(target, { key: 'Enter' });
          expect(view.picked).toHaveLength(1);
          expectAttached(
            view.picked[0],
            drawn.module,
            drawn.shape,
            target.getAttribute('data-form-item') ?? '',
          );
        });

        it(`${form.id}: a finger reads a mark, the reading outlasts the lift, a tap elsewhere ends it`, () => {
          const view = draw(form, drawn);
          const marks = view.container.querySelectorAll<HTMLElement>(
            '[data-form-item][role="button"]',
          );
          const mark = marks[marks.length - 1] as HTMLElement;
          const touch = { pointerType: 'touch' };
          fireEvent.pointerDown(mark, touch);
          fireEvent.pointerOver(mark, touch);
          fireEvent.pointerEnter(mark, touch);
          expect(readout(view.container)).not.toBeNull();
          // The finger lifts: the browser sends leave and out events up the drawing.
          for (
            let node: Element | null = mark;
            node && node !== view.container;
            node = node.parentElement
          ) {
            fireEvent.pointerOut(node, touch);
            fireEvent.pointerLeave(node, touch);
          }
          expect(readout(view.container)).not.toBeNull();
          act(() => {
            fireEvent.pointerDown(document.body, touch);
          });
          expect(readout(view.container)).toBeNull();
        });

        it(`${form.id}: a click attaches the point with its figure`, () => {
          const view = draw(form, drawn);
          const mark = view.container.querySelector<HTMLElement>('[data-form-item][role="button"]');
          if (!mark) throw new Error('no pointable mark');
          fireEvent.click(mark);
          expect(view.picked).toHaveLength(1);
          expectAttached(
            view.picked[0],
            drawn.module,
            drawn.shape,
            mark.getAttribute('data-form-item') ?? '',
          );
        });
      }
    });
  }
});

describe('the point readout', () => {
  it('lights the mark being read so the others dim, and lets it go', () => {
    const form = LIVE_FORMS.find((candidate) => candidate.id === 'sorted-bars');
    const drawn = form && caseFor(form);
    if (!form || !drawn) throw new Error('sorted-bars draws');
    const view = draw(form, drawn);
    const marks = view.container.querySelectorAll<HTMLElement>('[data-form-item][role="button"]');
    fireEvent.pointerOver(marks[1] as HTMLElement);
    expect(marks[1]?.hasAttribute('data-form-reading')).toBe(true);
    expect(view.container.querySelectorAll('[data-form-reading]')).toHaveLength(1);
    const point = view.getByTestId('live-form-point').textContent ?? '';
    expect(point).toContain('Item 2');
    expect(point).toContain('Spend');
    expect(point).toContain('Results');
    expect(marks[1]?.getAttribute('aria-label')).toContain('Item 2: Spend');
    const chart = view.container
      .querySelector('[data-form-reading]')
      ?.closest('[class*="data-form-reading"]');
    expect(chart).not.toBeNull();
    fireEvent.pointerLeave(chart as Element);
    expect(view.queryByTestId('live-form-point')).toBeNull();
    expect(view.container.querySelectorAll('[data-form-reading]')).toHaveLength(0);
  });

  it('reads a one-figure form with its target', () => {
    const form = LIVE_FORMS.find((candidate) => candidate.id === 'gauge');
    const drawn = form && caseFor(form);
    if (!form || !drawn) throw new Error('gauge draws');
    const view = draw(form, drawn);
    const mark = view.container.querySelector<HTMLElement>('[data-form-item]');
    fireEvent.pointerOver(mark as HTMLElement);
    const point = view.getByTestId('live-form-point').textContent ?? '';
    expect(point).toContain('Leads');
    expect(point).toContain('target');
    expect(mark?.getAttribute('data-live-select')).toBe('card');
  });
});

describe('one date across the canvas', () => {
  const formOf = (id: string) => {
    const form = LIVE_FORMS.find((candidate) => candidate.id === id);
    const drawn = form && caseFor(form);
    if (!form || !drawn) throw new Error(`${id} draws`);
    return { form, drawn };
  };

  it('a day read on a calendar or a scatter is marked on a line trend, and let go', () => {
    for (const id of ['week-heat', 'weekday-rose', 'histogram', 'month-pace', 'scatter']) {
      const source = formOf(id);
      const line = formOf('area-peak');
      const a = draw(source.form, source.drawn);
      const b = draw(line.form, line.drawn);
      const mark = a.container.querySelector<HTMLElement>('[data-form-item][role="button"]');
      if (!mark) throw new Error(`${id}: no pointable mark`);
      act(() => {
        fireEvent.pointerOver(mark);
      });
      const day = (mark.getAttribute('data-form-item') ?? '').slice(0, 10);
      const covers =
        line.drawn.shape.kind === 'series' &&
        line.drawn.shape.series[0]?.points.some((point) => point.t.slice(0, 10) === day);
      if (covers)
        expect(b.container.querySelector('[data-testid="live-form-day-echo"]')).not.toBeNull();
      act(() => {
        fireEvent.pointerLeave(mark.closest('[data-form-reading], [class]') ?? mark);
        fireEvent.pointerDown(document.body);
      });
      expect(b.container.querySelector('[data-testid="live-form-day-echo"]')).toBeNull();
      cleanup();
    }
  });

  it('a day read on a line trend marks the same day on a calendar', () => {
    const line = formOf('area-peak');
    const heat = formOf('week-heat');
    const a = draw(line.form, line.drawn);
    const b = draw(heat.form, heat.drawn);
    const slot = a.container.querySelector<SVGElement>('[data-form-slot="3"]');
    if (!slot) throw new Error('no day slot');
    act(() => {
      fireEvent.pointerEnter(slot);
    });
    const day = (slot.getAttribute('data-form-item') ?? '').slice(0, 10);
    const echoed = b.container.querySelectorAll('[data-form-echo]');
    expect(echoed.length).toBe(1);
    expect(echoed[0]?.getAttribute('data-form-item')?.slice(0, 10)).toBe(day);
    act(() => {
      fireEvent.pointerDown(document.body);
    });
    expect(b.container.querySelectorAll('[data-form-echo]')).toHaveLength(0);
  });
});
