// Scout on the Now canvas: "Qué cambió anoche" draws each finding with before → after and why it
// matters (or the empty sentence), and a module's "Avisame si esto cambia" form opens prefilled,
// creates the watch through POST /api/live/scout/watches and shows "Scout vigila esto".
// Synthetic brand and figures only.

import { afterEach, beforeAll, beforeEach, describe, expect, it, mock } from 'bun:test';
import type { LiveModule, ScoutFinding } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import commonEs from '../../../../messages/common/es.json';
import { LiveContextProvider } from '../shell/LiveContext';
import type * as ScoutModule from './index';

const COLD_IMPORT_TIMEOUT_MS = 30_000;
const BRAND = '11111111-1111-4111-8111-111111111111';
const MODULE_ID = '44444444-4444-4444-8444-444444444444';
const RULE_ID = '33333333-3333-4333-8333-333333333333';

const finding: ScoutFinding = {
  id: '55555555-5555-4555-8555-555555555555',
  ruleId: RULE_ID,
  firedAt: '2026-12-14T03:00:00.000Z',
  metric: 'cpl',
  metricLabel: 'CPL',
  unit: 'currency',
  currency: 'USD',
  entity: { level: 'campaign', id: 'c1', name: 'Campaña A' },
  window: 'd7',
  windowSince: '2026-12-07',
  windowUntil: '2026-12-13',
  before: 20,
  after: 26.4,
  threshold: null,
  changePct: 32,
  direction: 'up',
  good: false,
  headline: 'CPL de Campaña A subió 32% en los últimos 7 días',
  why: 'Cada resultado cuesta más: con el mismo presupuesto llegan menos.',
  action: { kind: 'inbox', label: 'Ver en Acciones recomendadas' },
  moduleId: null,
};

const rule = {
  id: RULE_ID,
  brandId: BRAND,
  metric: 'cpl',
  scope: { level: 'campaign', id: 'c1', name: 'Campaña A' },
  op: 'change_up_pct',
  threshold: 20,
  window: 'd7',
  action: 'notify',
  channels: ['live', 'bell'],
  origin: 'user',
  enabled: true,
  createdAt: '2026-12-14T00:00:00.000Z',
};

let overnight: { findings: ScoutFinding[] } = { findings: [finding] };
let watches: Array<{ moduleId: string; rule: typeof rule }> = [];
const sent: Array<{ path: string; method?: string; body?: unknown }> = [];

mock.module('@/lib/api/http', () => ({
  request: async ({ path, method, body }: { path: string; method?: string; body?: unknown }) => {
    sent.push({ path, method, body });
    const route = path.split('?')[0];
    if (route === '/api/live/scout/overnight')
      return { since: '2026-12-13T20:00:00.000Z', firstVisit: false, unread: false, ...overnight };
    if (route === '/api/live/scout/watches' && method === 'POST') {
      watches = [{ moduleId: MODULE_ID, rule }];
      return { watch: watches[0] };
    }
    if (route === '/api/live/scout/watches') return { watches };
    if (route === '/api/live/watchman/scopes')
      return { scopes: [{ level: 'campaign', id: 'c1', name: 'Campaña A' }] };
    if (route === `/api/live/watchman/rules/${RULE_ID}` && method === 'DELETE') {
      watches = [];
      return { rule };
    }
    throw new Error(`unexpected request ${method ?? 'GET'} ${path}`);
  },
}));

let Scout: typeof ScoutModule;
beforeAll(async () => {
  Scout = await import('./index');
}, COLD_IMPORT_TIMEOUT_MS);
beforeEach(() => {
  overnight = { findings: [finding] };
  watches = [];
  sent.length = 0;
});
afterEach(cleanup);

function Providers({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="es" messages={{ common: commonEs }} timeZone="UTC">
        <LiveContextProvider value={{ brandId: BRAND, canvasId: null, canvasLocked: false }}>
          {children}
        </LiveContextProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

describe('ScoutOvernight', () => {
  it('draws a finding with before → after, the change, why it matters and its action', async () => {
    render(
      <Providers>
        <Scout.ScoutOvernight brandId={BRAND} />
      </Providers>,
    );
    const card = await screen.findByTestId('scout-finding');
    const text = card.textContent ?? '';
    expect(screen.getByText('Qué cambió anoche')).toBeTruthy();
    expect(text).toContain('Antes');
    expect(text).toContain('Ahora');
    expect(text).toContain('Campaña A');
    expect(text).toContain('cuesta más');
    expect(screen.getByTestId('scout-change').textContent).toContain('32');
    const action = screen.getByTestId('scout-finding-action');
    expect(action.getAttribute('data-action')).toBe('inbox');
    let opened = false;
    window.addEventListener('live:open-inbox', () => {
      opened = true;
    });
    fireEvent.click(action);
    expect(opened).toBe(true);
  });

  it('says Scout found nothing when nothing changed', async () => {
    overnight = { findings: [] };
    render(
      <Providers>
        <Scout.ScoutOvernight brandId={BRAND} />
      </Providers>,
    );
    expect((await screen.findByTestId('scout-overnight-empty')).textContent).toBe(
      'Scout no encontró cambios importantes anoche.',
    );
  });
});

describe('ScoutModuleWatch', () => {
  const module = {
    id: MODULE_ID,
    brandId: BRAND,
    type: 'opt-result',
    title: 'Resultado',
    params: { adAccountId: 'act_1', campaignId: 'c1', metric: 'cpl', window: 'last_7d' },
    spec: { tool: 'x', args: {} },
  } as unknown as LiveModule;

  it('opens prefilled from the module, creates the watch and shows it on the module', async () => {
    render(
      <Providers>
        <Scout.ScoutWatchMenuItem module={module} />
        <Scout.ScoutModuleWatch module={module} />
      </Providers>,
    );
    fireEvent.click(screen.getByTestId('scout-watch-menu-item'));
    expect(await screen.findByTestId('scout-watch-form')).toBeTruthy();
    expect((screen.getByTestId('scout-watch-threshold') as HTMLInputElement).value).toBe('20');
    const submit = screen.getByTestId('scout-watch-submit');
    await waitFor(() => expect(submit.hasAttribute('disabled')).toBe(false));
    await act(async () => {
      fireEvent.click(submit);
    });
    const post = sent.find((s) => s.method === 'POST');
    expect(post?.body).toMatchObject({
      brandId: BRAND,
      moduleId: MODULE_ID,
      metric: 'cpl',
      scopeLevel: 'campaign',
      scopeId: 'c1',
      op: 'change_up_pct',
      threshold: 20,
      window: 'd7',
      channels: ['live'],
      adAccountId: 'act_1',
    });
    const badge = await screen.findByTestId('scout-watch-badge');
    expect(badge.textContent).toContain('Scout vigila esto');
    await act(async () => {
      fireEvent.click(screen.getByTestId('scout-watch-remove'));
    });
    await waitFor(() => expect(screen.queryByTestId('scout-watch-badge')).toBeNull());
  }, 20_000);
});
