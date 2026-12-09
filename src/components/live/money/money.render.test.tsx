// Live money (V2, lane M) — the scenario's apply bar and the draggable Watchman threshold, drawn
// the way a person sees them: charts laid out in a measured container (happy-dom has no layout,
// see archetypes/__fixtures__/measuredChart.ts), sliders moved, the handle dragged and keyed.
// Payloads are the SYNTHETIC shape fixtures (generic names, no brand, no real figure); the Backend
// routes are replaced by a recording stand-in for '@/lib/api/http'.

import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import {
  ArchetypeDataSchemas,
  type LiveInboxAction,
  type LiveModule,
  type ScenarioData,
} from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { moduleOf } from '../archetypes/__fixtures__';
import { measureChartContainers } from '../archetypes/__fixtures__/measuredChart';
import {
  SCENARIO,
  SYNTHETIC,
  SYNTHETIC_BRAND_ID,
  TIMESERIES_WITH_MARKS,
} from '../archetypes/__fixtures__/v2';
import { LIVE_RECIPE_CHAT_EVENT } from '../recipe/RecipeBar';

type Call = { path: string; method: string; body: Record<string, unknown> | undefined };
const calls: Call[] = [];
/** How the stand-in inbox decides a threshold move: executed, or left proposed (a viewer). */
let thresholdDecision: 'executed' | 'proposed' = 'executed';

const synthAction = (id: string): LiveInboxAction => ({
  id,
  brandId: SYNTHETIC_BRAND_ID,
  origin: 'live_executable',
  sourceRef: { id: '00000000-0000-4000-8000-0000000000a1' },
  kind: 'budget',
  title: 'Portfolio A: daily budget',
  target: { platform: 'meta', level: 'portfolio', id: 'prospecting', name: 'Prospecting' },
  before: [{ label: 'Daily budget', value: '400' }],
  after: [{ label: 'Daily budget', value: '480' }],
  projectedImpact: null,
  status: 'proposed',
  confirm: { tool: 'live_execute', action: 'confirm', token: 'synthetic-token', args: {} },
  writesPlatform: false,
  requiresAdmin: false,
  adminReasons: [],
  sessionRef: null,
  proposedBy: { agent: 'user', userId: null },
  decidedBy: null,
  decidedAt: null,
  note: null,
  error: null,
  receipt: null,
  revertOf: null,
  revertedBy: null,
  expiresAt: null,
  createdAt: '2026-12-03T00:00:00.000Z',
  updatedAt: '2026-12-03T00:00:00.000Z',
  seq: 1,
});

mock.module('@/lib/api/http', () => ({
  request: async ({
    path,
    method = 'GET',
    body,
  }: {
    path: string;
    method?: string;
    body?: Record<string, unknown>;
  }) => {
    calls.push({ path, method, body });
    if (path === '/api/live/scenario/apply') {
      return {
        actions: [synthAction('00000000-0000-4000-8000-0000000000b1')],
        pending: 1,
        access: { role: 'owner', canApprove: true, canApproveAdmin: true },
        sources: [],
      };
    }
    if (path.endsWith('/threshold')) {
      const threshold = Number(body?.threshold);
      return {
        rule: {
          id: '00000000-0000-4000-8000-0000000000c1',
          brandId: SYNTHETIC_BRAND_ID,
          metric: 'cpl',
          scope: { level: 'portfolio', id: 'p', name: 'Portfolio A' },
          op: 'above',
          threshold,
          window: 'd7',
          action: 'notify',
          channels: ['live'],
          origin: 'user',
          enabled: true,
          createdAt: '2026-12-01T00:00:00.000Z',
        },
        previous: 20,
        chatNote: {
          es: `Moví la alerta de CPL en Portfolio A de 20 a ${threshold}.`,
          en: `Moved the CPL alert on Portfolio A from 20 to ${threshold}.`,
        },
        action: {
          ...synthAction('00000000-0000-4000-8000-0000000000d1'),
          kind: 'watch_rule',
          status: thresholdDecision,
          confirm: {
            tool: 'watchman_manage',
            action: 'rule_update',
            args: { ruleId: 'rule-demo', patch: { threshold } },
          },
        },
      };
    }
    if (/\/api\/live\/modules\/.+\/refresh/.test(path)) return { module: timeseriesModule() };
    throw new Error(`unexpected request ${method} ${path}`);
  },
}));

const money = await import('./index');

const carrier = (archetype: 'timeseries' | 'scenario') => {
  const entry = SYNTHETIC.find(
    (candidate) =>
      candidate.archetype === archetype &&
      (archetype !== 'timeseries' || candidate.type.includes('marks')),
  );
  if (!entry) throw new Error(`no synthetic ${archetype}`);
  return moduleOf(entry);
};
const timeseriesModule = (): LiveModule => carrier('timeseries');

let restoreMeasure: (() => void) | null = null;
beforeAll(() => {
  restoreMeasure = measureChartContainers();
});
afterAll(() => restoreMeasure?.());
afterEach(() => {
  cleanup();
  calls.length = 0;
  thresholdDecision = 'executed';
});

function Providers({ children, locale = 'es' }: { children: ReactNode; locale?: string }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return (
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale={locale} messages={{}} timeZone="UTC">
        {children}
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

describe('threshold geometry', () => {
  it('converts rows and values with the line’s own pair and the plot’s zero', () => {
    const line = { value: 20, y: 30 };
    expect(money.valueAtRow(30, line, 130)).toBe(20);
    expect(money.valueAtRow(130, line, 130)).toBe(0);
    expect(money.valueAtRow(5, line, 130)).toBe(25);
    expect(money.rowOfValue(25, line, 130)).toBe(5);
    expect(money.thresholdStep(20)).toBe(1);
    expect(money.thresholdStep(4.5)).toBe(0.1);
    expect(money.thresholdStep(600)).toBe(50);
    expect(money.snapThreshold(24.6, 1)).toBe(25);
    expect(money.snapThreshold(-3, 1)).toBe(1);
  });

  it('offers a handle only for Watchman thresholds on a chart that starts at zero', () => {
    const data = ArchetypeDataSchemas.timeseries.parse(TIMESERIES_WITH_MARKS);
    expect(money.draggableThresholds(data).map((t) => t.ruleId)).toEqual(['rule-demo']);
    const negative = {
      ...data,
      series: [{ ...data.series[0]!, points: [{ t: '2026-11-26', value: -1 }] }],
    };
    expect(money.draggableThresholds(negative)).toEqual([]);
  });
});

describe('ThresholdTimeseries', () => {
  const data = ArchetypeDataSchemas.timeseries.parse(TIMESERIES_WITH_MARKS);

  function draw() {
    return render(
      <Providers>
        <money.ThresholdTimeseries data={data} module={timeseriesModule()} size="L" />
      </Providers>,
    );
  }

  it('reads the drawn line and puts a handle on it at its value', async () => {
    const { container } = draw();
    const handle = await waitFor(() => {
      const found = container.querySelector<HTMLButtonElement>(
        '[data-threshold-handle="rule-demo"] button',
      );
      if (!found) throw new Error('no handle yet');
      return found;
    });
    expect(handle.getAttribute('aria-valuenow')).toBe('20');
    const geometry = money.readChartGeometry(
      container.querySelector('[data-testid="live-threshold-chart"]') as HTMLElement,
    );
    expect(geometry?.lines).toEqual([{ value: 20, y: expect.any(Number) }]);
    expect(geometry?.plotBottom).toBeGreaterThan(geometry?.lines[0]?.y ?? Infinity);
  });

  it('keys the line up to 25, confirms it in Watchman and leaves the line in the chat', async () => {
    const notes: unknown[] = [];
    const listen = (event: Event) => notes.push((event as CustomEvent).detail);
    window.addEventListener(LIVE_RECIPE_CHAT_EVENT, listen);
    try {
      const { container, findByTestId } = draw();
      const handle = await waitFor(() => {
        const found = container.querySelector<HTMLButtonElement>(
          '[data-threshold-handle="rule-demo"] button',
        );
        if (!found) throw new Error('no handle yet');
        return found;
      });
      for (let i = 0; i < 5; i += 1) fireEvent.keyDown(handle, { key: 'ArrowUp' });
      expect(handle.getAttribute('aria-valuenow')).toBe('25');
      expect(container.querySelector('[data-threshold-preview="25"]')).not.toBeNull();
      expect(calls).toHaveLength(0);
      fireEvent.keyDown(handle, { key: 'Enter' });
      await findByTestId('live-threshold-status');
      await waitFor(() => expect(notes).toHaveLength(1));
      const patch = calls.find((call) => call.method === 'PATCH');
      expect(patch?.path).toBe('/api/live/watchman/rules/rule-demo/threshold');
      expect(patch?.body).toEqual({ brandId: SYNTHETIC_BRAND_ID, threshold: 25 });
      expect(notes[0]).toMatchObject({
        brandId: SYNTHETIC_BRAND_ID,
        kind: 'changed',
        note: { es: expect.stringContaining('de 20 a 25') },
      });
      await waitFor(() => expect(calls.some((call) => call.path.endsWith('/refresh'))).toBe(true));
      expect((await findByTestId('live-threshold-status')).textContent).toContain('25');
    } finally {
      window.removeEventListener(LIVE_RECIPE_CHAT_EVENT, listen);
    }
  });

  it('a move the person may not approve waits in the inbox and keeps the line', async () => {
    thresholdDecision = 'proposed';
    const { container, findByTestId } = draw();
    const handle = await waitFor(() => {
      const found = container.querySelector<HTMLButtonElement>(
        '[data-threshold-handle="rule-demo"] button',
      );
      if (!found) throw new Error('no handle yet');
      return found;
    });
    fireEvent.keyDown(handle, { key: 'ArrowUp' });
    fireEvent.keyDown(handle, { key: 'Enter' });
    await waitFor(async () =>
      expect((await findByTestId('live-threshold-status')).textContent).toContain('Bandeja'),
    );
    expect(calls.some((call) => call.path.endsWith('/refresh'))).toBe(false);
  });

  it('drags the line with the pointer and confirms on release; Escape cancels a keyed move', async () => {
    const { container } = draw();
    const handle = await waitFor(() => {
      const found = container.querySelector<HTMLButtonElement>(
        '[data-threshold-handle="rule-demo"] button',
      );
      if (!found) throw new Error('no handle yet');
      return found;
    });
    const root = container.querySelector('[data-testid="live-threshold-chart"]') as HTMLElement;
    const geometry = money.readChartGeometry(root);
    const line = geometry?.lines[0];
    if (!geometry || !line) throw new Error('no geometry');
    fireEvent.keyDown(handle, { key: 'ArrowDown' });
    fireEvent.keyDown(handle, { key: 'Escape' });
    expect(handle.getAttribute('aria-valuenow')).toBe('20');
    const row = money.rowOfValue(15, line, geometry.plotBottom);
    await act(async () => {
      fireEvent.pointerDown(handle, { pointerId: 1, clientY: geometry.offsetTop + line.y });
    });
    await act(async () => {
      fireEvent.pointerMove(handle, {
        pointerId: 1,
        clientY: geometry.offsetTop + row * geometry.scale,
      });
    });
    expect(handle.getAttribute('aria-valuenow')).toBe('15');
    await act(async () => {
      fireEvent.pointerUp(handle, { pointerId: 1 });
    });
    await waitFor(() =>
      expect(calls.find((call) => call.method === 'PATCH')?.body).toEqual({
        brandId: SYNTHETIC_BRAND_ID,
        threshold: 15,
      }),
    );
  });

  it('draws a plain timeseries when no threshold comes from Watchman', () => {
    const plain = {
      ...data,
      eventMarks: {
        events: [],
        thresholds: data.eventMarks?.thresholds.map(({ ruleId: _r, ...t }) => t) ?? [],
      },
    };
    const { container } = render(
      <Providers>
        <money.ThresholdTimeseries data={plain} module={timeseriesModule()} size="L" />
      </Providers>,
    );
    expect(container.querySelector('[data-testid="live-threshold-chart"]')).toBeNull();
    expect(container.querySelector('[data-testid="live-timeseries-chart"]')).not.toBeNull();
  });
});

describe('ScenarioWithApply', () => {
  const data = ArchetypeDataSchemas.scenario.parse(SCENARIO);

  it('files the moved budgets in the inbox and says how many wait for approval', async () => {
    const { container, getByRole, findByTestId } = render(
      <Providers>
        <money.ScenarioWithApply data={data} module={carrier('scenario')} size="L" />
      </Providers>,
    );
    const button = getByRole('button', { name: 'Aplicar este escenario' }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    const input = container.querySelector('[data-slider="prospecting"] input') as HTMLInputElement;
    await act(async () => {
      fireEvent.change(input, { target: { value: '600' } });
      await new Promise((resolve) => setTimeout(resolve, 5));
    });
    await waitFor(() => expect(button.disabled).toBe(false));
    fireEvent.click(button);
    const applied = await findByTestId('live-scenario-applied');
    expect(applied.textContent).toBe('1 cambio de presupuesto espera aprobación en la Bandeja.');
    const post = calls.find((call) => call.path === '/api/live/scenario/apply');
    expect(post?.body).toEqual({
      brandId: SYNTHETIC_BRAND_ID,
      level: 'portfolio',
      settings: [{ entityKey: 'prospecting', dailySpend: 600 }],
      locale: 'es',
    });
  });

  it('works out ROAS and gross profit from the payload’s economics as the knobs move', () => {
    const withEconomics: ScenarioData = {
      ...data,
      sliders: [
        ...data.sliders,
        {
          key: 'ticket',
          label: 'Ticket',
          entityKey: 'economics:ticket',
          unit: 'currency',
          currency: 'MXN',
          min: 100,
          max: 300,
          step: 10,
          current: 200,
        },
        {
          key: 'margin',
          label: 'Margen',
          entityKey: 'economics:margin',
          unit: 'percent',
          min: 0,
          max: 100,
          step: 1,
          current: 50,
        },
      ],
      // 28 results a day on 600 a day, 10% close at a 200 ticket: 560 / 600.
      outcomes: [{ label: 'ROAS', value: 560 / 600, unit: 'multiplier' }],
    };
    const today = money.scenarioEconomics(withEconomics, {});
    expect(today.roas).toBeCloseTo(560 / 600, 9);
    expect(today.profitPerDay).toBeCloseTo(280 - 600, 9);
    const dearer = money.scenarioEconomics(withEconomics, { ticket: 300 });
    expect(dearer.roas).toBeCloseTo(840 / 600, 9);
    expect(money.scenarioEconomics(data, {}).roas).toBeNull();
  });

  it('sends only the portfolios a slider moved', () => {
    const moved = money.scenarioSettings(data, { prospecting: 400, retargeting: 10 });
    expect(moved.map((setting) => setting.entityKey)).toEqual(['retargeting']);
    expect(moved[0]?.dailySpend).toBeCloseTo(220, 9);
    expect(money.scenarioSettings(data, {})).toEqual([]);
  });
});

describe('MoneyModuleBody', () => {
  const ready = (module: LiveModule, data: unknown): LiveModule => ({
    ...module,
    envelope: { ...module.envelope, status: 'ready', data },
  });

  it('draws the money views where they apply and the plain body everywhere else', () => {
    const scenario = ready(carrier('scenario'), SCENARIO);
    const marked = ready(timeseriesModule(), TIMESERIES_WITH_MARKS);
    const plain = ready(timeseriesModule(), {
      ...TIMESERIES_WITH_MARKS,
      eventMarks: { events: [], thresholds: [] },
    });
    expect(money.moneyViewOf(scenario)?.kind).toBe('scenario');
    expect(money.moneyViewOf(marked)?.kind).toBe('threshold');
    expect(money.moneyViewOf(plain)).toBeNull();
    expect(
      money.moneyViewOf({
        ...scenario,
        envelope: { ...scenario.envelope, status: 'pending', data: undefined },
      }),
    ).toBeNull();
    const { container } = render(
      <Providers>
        <money.MoneyModuleBody module={scenario} />
        <money.MoneyModuleBody module={plain} />
      </Providers>,
    );
    expect(
      container.querySelector('[data-money-view="scenario"] [data-testid="live-scenario-apply"]'),
    ).not.toBeNull();
    expect(container.querySelectorAll('[data-body-archetype="timeseries"]')).toHaveLength(1);
    expect(container.querySelector('[data-money-view="threshold"]')).toBeNull();
  });
});
