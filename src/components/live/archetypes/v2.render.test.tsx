// The V2 archetypes (sankey, scenario, retention, bubble_map, board) and the event_marks overlay,
// drawn the way a person sees them: charts drawn (the forms' own SVG, which needs no layout
// engine), marks counted, sliders moved. Payloads are the
// SYNTHETIC shape fixtures in __fixtures__/v2.ts (generic names, no brand, no real figure); each
// is parsed by its contract schema first, as the registry does. The archetype matrix
// (archetypes.render.test.tsx) covers every size, locale and envelope state; this file covers
// what each renderer must draw and must refuse to draw.

import { afterEach, describe, expect, it, spyOn } from 'bun:test';
import {
  type ArchetypeData,
  ArchetypeDataSchemas,
  type LiveArchetype,
  projectLinearScenario,
} from '@continuum/contracts';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ComponentType, ReactNode } from 'react';
import { moduleOf } from './__fixtures__';
import {
  BOARD,
  BUBBLE_MAP,
  COMPARISON_WITH_MARKS,
  RETENTION,
  RETENTION_NO_QUARTILES,
  SANKEY,
  SCENARIO,
  SYNTHETIC,
  TIMESERIES_WITH_MARKS,
} from './__fixtures__/v2';
import { BoardView } from './renderers/Board';
import { BubbleMapView, placeBubbles } from './renderers/BubbleMap';
import { ComparisonView } from './renderers/Comparison';
import { snapEventsToInstants } from './renderers/EventMarks';
import { RetentionView, retentionCurve } from './renderers/Retention';
import { SankeyView, sankeyGraph } from './renderers/Sankey';
import { ScenarioView, scenarioRatios } from './renderers/Scenario';
import { TimeseriesView } from './renderers/Timeseries';
import type { ArchetypeSize, ArchetypeViewProps } from './types';

afterEach(cleanup);

function Provider({ locale, children }: { locale: string; children: ReactNode }) {
  return (
    <NextIntlClientProvider locale={locale} messages={{}} timeZone="UTC">
      {children}
    </NextIntlClientProvider>
  );
}

const carrier = (archetype: LiveArchetype) => {
  const entry = SYNTHETIC.find((candidate) => candidate.archetype === archetype);
  if (!entry) throw new Error(`no synthetic ${archetype}`);
  return moduleOf(entry);
};

function draw<A extends LiveArchetype>(
  archetype: A,
  View: ComponentType<ArchetypeViewProps<A>>,
  data: ArchetypeData[A],
  size: ArchetypeSize = 'L',
  locale = 'es',
) {
  const errors: unknown[][] = [];
  const errorSpy = spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
    errors.push(args);
  });
  const warnSpy = spyOn(console, 'warn').mockImplementation((...args: unknown[]) => {
    errors.push(args);
  });
  try {
    const parsed = ArchetypeDataSchemas[archetype].parse(data) as ArchetypeData[A];
    const view = render(
      <Provider locale={locale}>
        <View data={parsed} module={carrier(archetype)} size={size} />
      </Provider>,
    );
    return { ...view, errors };
  } finally {
    errorSpy.mockRestore();
    warnSpy.mockRestore();
  }
}

describe('sankey', () => {
  it('draws one band per measured, acyclic flow and never the loop or the unmeasured one', () => {
    const graph = sankeyGraph(SANKEY);
    expect(graph.links.map((link) => link.key)).not.toContain('leads-loop');
    expect(graph.links.map((link) => link.key)).not.toContain('search-unmeasured');
    expect(graph.links.length).toBe(9);
    const { container, errors } = draw('sankey', SankeyView, SANKEY);
    expect(errors).toEqual([]);
    expect(container.querySelector('[data-testid="live-sankey-chart"] svg')).not.toBeNull();
    const links = [...container.querySelectorAll('[data-sankey-link]')];
    expect(links.length).toBe(graph.links.length);
    expect(container.querySelectorAll('[data-sankey-node]').length).toBe(SANKEY.nodes.length);
    // Wider band for more money: the 3000 MXN flow is wider than the 1500 one.
    const width = (key: string) =>
      Number(container.querySelector(`[data-sankey-link="${key}"]`)?.getAttribute('stroke-width'));
    expect(width('meta-prospecting')).toBeGreaterThan(width('meta-retargeting'));
    // The highlighted flow leads the list and says why.
    const first = container.querySelector('[data-testid="live-sankey-flows"] [data-flow]');
    expect(first?.getAttribute('data-flow')).toBe('meta-prospecting');
    expect(first?.textContent).toContain('El Optimizer subió el presupuesto');
  });

  it('at S lists the flows without a diagram', () => {
    const { container } = draw('sankey', SankeyView, SANKEY, 'S');
    expect(container.querySelector('[data-testid="live-sankey-chart"]')).toBeNull();
    expect(container.querySelectorAll('[data-flow]').length).toBe(3);
  });

  it('says no money moved when no flow was measured', () => {
    const { container } = draw('sankey', SankeyView, {
      nodes: SANKEY.nodes,
      flows: [
        {
          key: 'x',
          from: 'budget',
          to: 'meta',
          amount: { label: 'Gasto', value: null, unit: 'currency', currency: 'MXN' },
        },
      ],
    });
    expect(container.querySelector('[data-testid="live-sankey-chart"]')).toBeNull();
    expect(container.querySelector('[data-not-measured]')).not.toBeNull();
  });
});

describe('scenario', () => {
  it('draws observed, projected and band, with the method sentence and no computed figure', () => {
    const { container, errors } = draw('scenario', ScenarioView, SCENARIO);
    expect(errors).toEqual([]);
    const chart = container.querySelector('[data-testid="live-scenario-chart"]');
    expect(chart?.querySelectorAll('[data-form-series]').length).toBe(2);
    expect(
      chart
        ?.querySelector('[data-form-series="projected"] polyline')
        ?.getAttribute('stroke-dasharray'),
    ).toBe('5 4');
    expect(chart?.querySelector('[data-trend-band] polygon')).not.toBeNull();
    expect(container.textContent).toContain('Proyección lineal sobre 28 días');
    expect(container.querySelector('[data-testid="live-scenario-projection"]')).toBeNull();
  });

  it('re-projects with the shared model when a slider moves, and resets', () => {
    const { container, getByRole } = draw('scenario', ScenarioView, SCENARIO);
    const slider = container.querySelector('[data-slider="prospecting"] input') as HTMLInputElement;
    fireEvent.change(slider, { target: { value: '800' } });
    const panel = container.querySelector('[data-testid="live-scenario-projection"]');
    expect(panel).not.toBeNull();
    // Same answer the contract's projectLinearScenario gives the Backend.
    const expected = projectLinearScenario(SCENARIO.models, { prospecting: 800, retargeting: 200 });
    const shown = panel?.querySelector('[data-live-figure]')?.getAttribute('data-figure-raw');
    expect(Number(shown)).toBeCloseTo(expected.results as number, 6);
    // Spending more on a rising line buys fewer results per peso: the ratio grows less than 2×.
    const ratios = scenarioRatios(SCENARIO, { prospecting: 800, retargeting: 0 });
    expect(ratios?.value).toBeGreaterThan(1);
    expect(ratios?.value).toBeLessThan(2);
    fireEvent.click(getByRole('button', { name: /Restablecer/ }));
    expect(container.querySelector('[data-testid="live-scenario-projection"]')).toBeNull();
  });

  it("a percent slider moves today's spend", () => {
    const { container } = draw('scenario', ScenarioView, SCENARIO);
    const slider = container.querySelector('[data-slider="retargeting"] input') as HTMLInputElement;
    fireEvent.change(slider, { target: { value: '50' } });
    const expected = projectLinearScenario(SCENARIO.models, { prospecting: 400, retargeting: 300 });
    const shown = container
      .querySelector('[data-testid="live-scenario-projection"] [data-live-figure]')
      ?.getAttribute('data-figure-raw');
    expect(Number(shown)).toBeCloseTo(expected.results as number, 6);
  });
});

describe('retention', () => {
  it('draws the curve over the video from plays through every quartile', () => {
    expect(retentionCurve(RETENTION).map((point) => point.at)).toEqual([
      0, 0.25, 0.5, 0.75, 0.95, 1,
    ]);
    const { container, errors } = draw('retention', RetentionView, RETENTION);
    expect(errors).toEqual([]);
    expect(container.querySelector('[data-testid="live-retention-curve"]')).not.toBeNull();
    expect(container.querySelectorAll('[data-testid="live-retention-marks"] li').length).toBe(5);
    expect(container.textContent).toContain('Gancho');
  });

  it('without quartiles draws hook and hold only and says why', () => {
    const { container } = draw('retention', RetentionView, RETENTION_NO_QUARTILES);
    expect(container.querySelector('[data-testid="live-retention-curve"]')).toBeNull();
    expect(container.querySelector('[data-not-measured]')?.textContent).toContain(
      'no devolvió cuartiles',
    );
    expect(container.querySelector('[data-live-figure="Gancho"]')).not.toBeNull();
  });
});

describe('bubble_map', () => {
  it('places measured bubbles by owner and lists the unplaced one instead of drawing it at zero', () => {
    const placed = placeBubbles(BUBBLE_MAP);
    expect(placed.own.length).toBe(2);
    expect(placed.competitor.length).toBe(2);
    expect(placed.unplaced.map((bubble) => bubble.key)).toEqual(['b-comunidad']);
    const { container, errors } = draw('bubble_map', BubbleMapView, BUBBLE_MAP);
    expect(errors).toEqual([]);
    expect(container.querySelectorAll('[data-bubble]').length).toBe(4);
    expect(container.querySelector('[data-bubble="b-comunidad"]')).toBeNull();
    // Area for the size: the 20-ad angle is drawn larger than the 5-ad one.
    const radius = (key: string) =>
      Number(container.querySelector(`[data-bubble="${key}"]`)?.getAttribute('r'));
    expect(radius('a-garantia')).toBeGreaterThan(radius('own-precio'));
    expect(container.querySelector('[data-quadrant="topRight"]')?.textContent).toBe(
      'Espacio libre',
    );
    expect(container.querySelector('[data-unplaced]')?.textContent).toContain('Comunidad');
    expect(
      container.querySelector('[data-testid="live-bubble-list"] [data-owner]')?.textContent,
    ).toContain('Garantía');
  });
});

describe('decorative charts', () => {
  it('hide their drawing from assistive tech with nothing in it the keyboard can reach', () => {
    for (const [testId, drawn] of [
      ['live-sankey-chart', () => draw('sankey', SankeyView, SANKEY)],
      ['live-scenario-chart', () => draw('scenario', ScenarioView, SCENARIO)],
      ['live-bubble-chart', () => draw('bubble_map', BubbleMapView, BUBBLE_MAP)],
    ] as const) {
      const hidden = drawn().container.querySelector(`[data-testid="${testId}"]`);
      expect(hidden?.getAttribute('aria-hidden')).toBe('true');
      expect(hidden?.querySelector('svg')).not.toBeNull();
      const reachable = [...(hidden?.querySelectorAll('[tabindex]') ?? [])]
        .filter((node) => Number(node.getAttribute('tabindex')) >= 0)
        .map((node) => `${testId} ${node.tagName}`);
      expect(reachable).toEqual([]);
      cleanup();
    }
  });
});

describe('board', () => {
  it('lays columns side by side at L and counts the cards beyond the ones shown', () => {
    const { container, errors } = draw('board', BoardView, BOARD);
    expect(errors).toEqual([]);
    expect(container.querySelector('[data-layout="columns"]')).not.toBeNull();
    expect(container.querySelectorAll('[data-column]').length).toBe(3);
    expect(container.querySelectorAll('[data-column="todo"] [data-card]').length).toBe(3);
    expect(
      container.querySelector('[data-column="todo"] [data-more]')?.getAttribute('data-more'),
    ).toBe('2');
    expect(container.querySelector('[data-column="done"]')?.textContent).toContain('Nada aquí');
  });

  it('stacks at M and summarises at S', () => {
    expect(
      draw('board', BoardView, BOARD, 'M').container.querySelector('[data-layout="stacked"]'),
    ).not.toBeNull();
    cleanup();
    const small = draw('board', BoardView, BOARD, 'S').container;
    expect(small.querySelector('[data-layout="summary"]')).not.toBeNull();
    expect(small.querySelectorAll('[data-card]').length).toBe(0);
  });
});

describe('event_marks overlay', () => {
  it('snaps events to the instant they fall in and leaves out-of-window ones off the chart', () => {
    const instants = TIMESERIES_WITH_MARKS.series[0]?.points.map((point) => point.t) ?? [];
    const placed = snapEventsToInstants(
      TIMESERIES_WITH_MARKS.eventMarks?.events ?? [],
      instants,
      'day',
    );
    expect([...placed.keys()].sort()).toEqual(['2026-11-28', '2026-11-29', '2026-11-30']);
  });

  it('draws event lines and the threshold on a timeseries, and lists every mark', () => {
    const { container, errors } = draw('timeseries', TimeseriesView, TIMESERIES_WITH_MARKS);
    expect(errors).toEqual([]);
    // 3 events in the window + 1 threshold line.
    expect(container.querySelectorAll('[data-threshold-value]').length).toBe(1);
    expect(container.querySelectorAll('[data-event-mark]').length).toBe(3);
    const list = container.querySelector('[data-testid="live-event-marks"]');
    expect(list?.querySelectorAll('[data-event-type]').length).toBe(4);
    expect(list?.textContent).toContain('Watchman');
    expect(
      list?.querySelector('[data-live-figure="Tope de CPL"]')?.getAttribute('data-figure-raw'),
    ).toBe('20');
  });

  it('marks the comparison cell past the threshold, with words', () => {
    const { container, errors } = draw('comparison', ComparisonView, COMPARISON_WITH_MARKS);
    expect(errors).toEqual([]);
    const past = [...container.querySelectorAll('[data-past-threshold]')];
    expect(past.length).toBe(1);
    expect(past[0]?.textContent).toContain('Pasó el umbral');
    expect(container.querySelector('[data-row-threshold]')).not.toBeNull();
    expect(container.querySelector('[data-testid="live-event-marks"]')?.textContent).toContain(
      'Nuevo video',
    );
  });

  it('a V1 payload without marks draws exactly as before (no list, no extra line)', () => {
    const { eventMarks: _drop, ...plain } = TIMESERIES_WITH_MARKS;
    const { container } = draw('timeseries', TimeseriesView, plain);
    expect(container.querySelector('[data-testid="live-event-marks"]')).toBeNull();
    expect(container.querySelectorAll('[data-threshold-value], [data-event-mark]').length).toBe(0);
  });
});
