// A trend can be read and asked about day by day: the mouse, the keyboard and a click, on every form
// that draws one line per series.

import { afterEach, describe, expect, it } from 'bun:test';
import { type LiveModule, liveReady } from '@continuum/contracts';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { moduleOf, RECORDED } from '../archetypes/__fixtures__';
import { LiveSelectionProvider } from '../ask/LiveSelectionProvider';
import { formById } from './choose';
import { shapeOf } from './shape';
import { VisualCard } from './VisualCard';

afterEach(cleanup);

const days = Array.from({ length: 12 }, (_, index) => ({
  t: `2026-12-${String(index + 1).padStart(2, '0')}`,
  value: index === 4 ? null : 100 + ((index * 37) % 60),
}));

function trend(series: number): LiveModule {
  const base = RECORDED.find((entry) => entry.archetype === 'timeseries');
  if (!base) throw new Error('no recorded trend');
  return {
    ...moduleOf(base),
    envelope: liveReady(
      { surface: 'mcp' },
      {
        unit: 'count',
        granularity: 'day',
        series: Array.from({ length: series }, (_, index) => ({
          key: `s${index}`,
          label: `Serie ${index + 1}`,
          points: days.map((day) => ({
            ...day,
            value: day.value === null ? null : day.value + index,
          })),
        })),
      },
    ),
  } as LiveModule;
}

function draw(formId: string, series = 1) {
  const module = trend(series);
  const shape = shapeOf('timeseries', module.envelope.data);
  const form = formById(formId);
  if (!shape || !form) throw new Error(`cannot draw ${formId}`);
  return render(
    <NextIntlClientProvider locale="es" messages={{}} timeZone="UTC">
      <LiveSelectionProvider>
        <VisualCard dataView={null} form={form} module={module} shape={shape} size="L" />
      </LiveSelectionProvider>
    </NextIntlClientProvider>,
  );
}
const slot = (root: HTMLElement, index: number) => {
  const found = root.querySelector<SVGElement>(`[data-form-slot="${index}"]`);
  if (!found) throw new Error(`no slot ${index}`);
  return found;
};

describe('DayReader', () => {
  it('reads the day under the mouse on every line-per-series form', () => {
    for (const [id, series] of [
      ['area-peak', 1],
      ['daily-columns', 1],
      ['band', 1],
      ['multi-line', 3],
    ] as const) {
      const view = draw(id, series);
      expect(view.queryByTestId('live-form-day')).toBeNull();
      fireEvent.pointerEnter(slot(view.container, 2));
      const read = view.getByTestId('live-form-day').textContent ?? '';
      expect(read).toContain('3 dic');
      expect(read).toContain('114');
      if (series > 1) expect(read).toContain('Serie 3 116');
      cleanup();
    }
  });

  it('draws its days in a labelled group, never an img (an img may not hold a control)', () => {
    for (const id of ['area-peak', 'daily-columns', 'band', 'multi-line'] as const) {
      const chart = draw(id).getByTestId('live-form-chart');
      expect(chart.getAttribute('role')).toBe('group');
      expect(chart.getAttribute('aria-label')).toBeTruthy();
      expect(chart.querySelector('[role="button"]')).not.toBeNull();
      cleanup();
    }
  });

  it('says a day has no figure instead of drawing one', () => {
    const view = draw('area-peak');
    fireEvent.pointerEnter(slot(view.container, 4));
    expect(view.getByTestId('live-form-day').textContent).toContain('sin dato');
  });

  it('is one stop for the keyboard, walked with the arrows', () => {
    const view = draw('area-peak');
    const stops = view.container.querySelectorAll('[data-form-slot][tabindex="0"]');
    expect(stops).toHaveLength(1);
    (stops[0] as SVGElement).focus();
    fireEvent.keyDown(stops[0] as SVGElement, { key: 'ArrowRight' });
    expect(view.getByTestId('live-form-day').textContent).toContain('2 dic');
  });

  it('points at the day a person clicks, so they can ask about it', () => {
    const view = draw('multi-line', 2);
    fireEvent.click(slot(view.container, 2));
    expect(slot(view.container, 2).hasAttribute('data-live-selected')).toBe(true);
    expect(slot(view.container, 3).hasAttribute('data-live-selected')).toBe(false);
  });
});

describe('DayReader — one day across the canvas', () => {
  it('marks the day read on one trend on another trend, and lets it go', () => {
    const first = draw('area-peak');
    const second = draw('multi-line', 2);
    const a = first.container;
    const b = second.container;
    expect(b.querySelector('[data-testid="live-form-day-echo"]')).toBeNull();
    fireEvent.pointerEnter(slot(a, 3));
    expect(b.querySelector('[data-testid="live-form-day-echo"]')).toBeTruthy();
    expect(a.querySelector('[data-testid="live-form-day-echo"]')).toBeNull();
    fireEvent.blur(slot(a, 3));
    expect(b.querySelector('[data-testid="live-form-day-echo"]')).toBeNull();
  });
});
