// The agency views drawn from invented shape fixtures (__fixtures__/shapes.ts — no real brand or
// figure; the real-data run is live:v2:agency:bench): the portfolio keeps the Backend's urgency
// order and opens Live only for beta brands, the handoff lists its five stops in order, the rule
// diagram edits in place, and the backtest says how many times the rule would have fired.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import {
  handoffPlanSchema,
  liveCallSchema,
  portfolioCardSchema,
  spokenRuleSchema,
  timeseriesDataSchema,
} from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import commonEn from '../../../../messages/common/en.json';
import commonEs from '../../../../messages/common/es.json';
import dashboardEn from '../../../../messages/dashboard/en.json';
import dashboardEs from '../../../../messages/dashboard/es.json';
import { BACKTEST, CALL, CALL_PLAIN, HANDOFF, PORTFOLIO, RULE } from './__fixtures__/shapes';
import type * as AgencyModule from './index';

/** The first import compiles the module graph, which is slow when many files run at once. */
const COLD_IMPORT_TIMEOUT_MS = 30_000;

mock.module('@/lib/api/http', () => ({
  request: async ({ path }: { path: string }) => {
    if (path.startsWith('/api/live/agency/portfolio')) return { cards: PORTFOLIO };
    throw new Error(`unexpected request ${path}`);
  },
}));

let Agency: typeof AgencyModule;
beforeAll(async () => {
  Agency = await import('./index');
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(cleanup);

function Providers({ children, locale = 'es' }: { children: ReactNode; locale?: string }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={client}>
      <NextIntlClientProvider
        locale={locale}
        messages={
          locale === 'es'
            ? { common: commonEs, dashboard: dashboardEs }
            : { common: commonEn, dashboard: dashboardEn }
        }
        timeZone="UTC"
      >
        {children}
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

describe('fixtures hold their contracts', () => {
  it('every shape parses', () => {
    for (const card of PORTFOLIO) expect(portfolioCardSchema.safeParse(card).success).toBe(true);
    expect(handoffPlanSchema.safeParse(HANDOFF).success).toBe(true);
    expect(spokenRuleSchema.safeParse(RULE).success).toBe(true);
    expect(timeseriesDataSchema.safeParse(BACKTEST).success).toBe(true);
    expect(liveCallSchema.safeParse(CALL).success).toBe(true);
    expect(CALL_PLAIN.slice(15, 44)).toBe(CALL.extraction?.questions[0]?.span.quote ?? '');
  });
});

describe('AgencyPortfolio', () => {
  it('keeps the urgency order and enters every brand through Live, beta or not', async () => {
    // Owner 2027-01-01: the old Inicio is gone, so a brand off the beta opens Live too (its
    // not-yet state), never a classic Home.
    const opened: string[] = [];
    render(
      <Providers>
        <Agency.AgencyPortfolio onOpenBrand={(id) => opened.push(id)} />
      </Providers>,
    );
    const cards = await screen.findAllByTestId('portfolio-card');
    expect(cards.map((card) => card.getAttribute('data-health'))).toEqual([
      'bad',
      'warning',
      'good',
    ]);
    expect(within(cards[0] as HTMLElement).getByText('Marca Alfa')).toBeTruthy();
    expect(within(cards[0] as HTMLElement).getByText('1 alerta')).toBeTruthy();
    expect(within(cards[1] as HTMLElement).getByText('2 pendientes')).toBeTruthy();
    fireEvent.click(within(cards[0] as HTMLElement).getByRole('button', { name: 'Abrir Live' }));
    expect(
      within(cards[2] as HTMLElement).getByText('Live no está activo para esta marca'),
    ).toBeTruthy();
    expect(
      within(cards[2] as HTMLElement).queryByRole('button', { name: 'Abrir Inicio' }),
    ).toBeNull();
    fireEvent.click(within(cards[2] as HTMLElement).getByRole('button', { name: 'Abrir Live' }));
    expect(opened).toEqual([PORTFOLIO[0]?.brandId, PORTFOLIO[2]?.brandId]);
  });

  it('speaks English', async () => {
    render(
      <Providers locale="en">
        <Agency.AgencyPortfolio onOpenBrand={() => undefined} />
      </Providers>,
    );
    await waitFor(() => expect(screen.getAllByText('Open Live')).toHaveLength(3));
    expect(screen.getByText('Your brands')).toBeTruthy();
  });
});

describe('HandoffStops', () => {
  it('lists the five stops in reading order, each opening its canvas', () => {
    const opened: string[] = [];
    render(
      <Providers>
        <Agency.HandoffStops plan={HANDOFF} onOpenCanvas={(id) => opened.push(id)} />
      </Providers>,
    );
    const stops = screen.getAllByTestId('handoff-stop');
    expect(stops).toHaveLength(5);
    expect(within(stops[0] as HTMLElement).getByText('Parada 1 de 5')).toBeTruthy();
    expect(within(stops[2] as HTMLElement).getByText('0 módulos')).toBeTruthy();
    fireEvent.click(within(stops[4] as HTMLElement).getByRole('button', { name: 'Abrir' }));
    expect(opened).toEqual([HANDOFF.canvases[4]?.canvasId]);
  });
});

describe('RuleDiagram', () => {
  it('draws WHEN → conditions → THEN → actions and edits a threshold in place', () => {
    let current = RULE;
    render(
      <Providers>
        <Agency.RuleDiagram rule={RULE} onChange={(next) => (current = next)} />
      </Providers>,
    );
    expect(screen.getAllByTestId('rule-condition')).toHaveLength(2);
    expect(screen.getAllByTestId('rule-action')).toHaveLength(2);
    expect(screen.getByText('Cuando')).toBeTruthy();
    expect(screen.getByText('Entonces')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Umbral de CPL'), { target: { value: '25' } });
    expect(current.conditions[0]?.threshold).toBe(25);
    fireEvent.click(screen.getAllByRole('button', { name: 'Quitar condición' })[1] as HTMLElement);
    expect(current.conditions.map((c) => c.metric)).toEqual(['cpl']);
  });
});

describe('BacktestResult', () => {
  it('says how many times the rule would have fired and draws every day', () => {
    render(
      <Providers>
        <Agency.BacktestResult
          backtest={{
            status: 'ready',
            data: BACKTEST,
            source: { surface: 'http' },
            asOf: '2026-01-31T00:00:00Z',
          }}
        />
      </Providers>,
    );
    expect(screen.getByText('Se habría disparado 2 veces en 30 días')).toBeTruthy();
    const fired = screen.getByRole('list', { name: 'Se habría disparado' });
    expect(within(fired).getAllByRole('listitem')).toHaveLength(30);
    expect(screen.getByText(/CPL 25 MXN/)).toBeTruthy();
  });

  it('says why when there is no daily read', () => {
    render(
      <Providers>
        <Agency.BacktestResult
          backtest={{
            status: 'unavailable',
            reason: 'Sin lectura diaria.',
            source: { surface: 'http' },
          }}
        />
      </Providers>,
    );
    expect(screen.getByTestId('backtest-unavailable').textContent).toBe('Sin lectura diaria.');
  });
});
