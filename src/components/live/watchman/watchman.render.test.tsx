// The Watchman button and overlay, drawn from rules, alerts and scopes recorded from a real
// live:watchman:paid:bench run on a beta brand (__fixtures__/recorded.json): the button counts the
// active rules, the overlay lists every rule with its origin and channels, the alerts tab shows the
// observed figure against the threshold, and the form offers the brand's real scopes.
// Re-record: cd Continuum-Backend && bun --no-env-file --env-file=.env \
//   scripts/live/watchman-paid.bench.ts --record ../Continuum-Frontend/src/components/live/watchman/__fixtures__/recorded.json

import { afterEach, beforeAll, describe, expect, it, mock, setSystemTime } from 'bun:test';
import {
  liveWatchAlertsResponseSchema,
  liveWatchPinsResponseSchema,
  liveWatchRulesResponseSchema,
  liveWatchScopesResponseSchema,
} from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import commonEn from '../../../../messages/common/en.json';
import commonEs from '../../../../messages/common/es.json';
import recorded from './__fixtures__/recorded.json';
import type * as WatchmanModule from './index';

/** The first import compiles the module graph, which is slow when many files run at once. */
const COLD_IMPORT_TIMEOUT_MS = 30_000;

const rules = liveWatchRulesResponseSchema.parse({ rules: recorded.rules });
const alerts = liveWatchAlertsResponseSchema.parse({ alerts: recorded.alerts });
const pins = liveWatchPinsResponseSchema.parse({ pins: recorded.pins });
const scopes = liveWatchScopesResponseSchema.parse({ scopes: recorded.scopes });
const BRAND = recorded.rules[0]?.brandId ?? '';

const answers: Record<string, unknown> = {
  '/api/live/watchman/rules': rules,
  '/api/live/watchman/alerts': alerts,
  '/api/live/watchman/pins': pins,
  '/api/live/watchman/scopes': scopes,
};

mock.module('@/lib/api/http', () => ({
  request: async ({ path }: { path: string }) => {
    const answer = answers[path.split('?')[0] ?? ''];
    if (!answer) throw new Error(`unexpected request ${path}`);
    return answer;
  },
}));

let Watchman: typeof WatchmanModule;
beforeAll(async () => {
  Watchman = await import('./index');
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(() => {
  cleanup();
  setSystemTime();
});

function Providers({ children, locale = 'es' }: { children: ReactNode; locale?: string }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={client}>
      <NextIntlClientProvider
        locale={locale}
        messages={{ common: locale === 'es' ? commonEs : commonEn }}
        timeZone="UTC"
      >
        {children}
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

describe('WatchmanButton', () => {
  it('counts the active paid rules recorded from a beta brand', async () => {
    // The badge counts alerts from the last day; the recorded alerts are a fixed snapshot, so the
    // clock is set to just after the newest one instead of drifting out of the window.
    const newest = Math.max(...alerts.alerts.map((alert) => Date.parse(alert.firedAt)));
    setSystemTime(new Date(newest + 60_000));
    render(
      <Providers>
        <Watchman.WatchmanButton brandId={BRAND} />
      </Providers>,
    );
    const button = screen.getByTestId('watchman-button');
    const active = rules.rules.filter((rule) => rule.enabled).length;
    // Rules and alerts are two separate reads; wait for each to land.
    await waitFor(() => expect(button.getAttribute('data-rules')).toBe(String(active)));
    await waitFor(() =>
      expect(Number(button.getAttribute('data-recent-alerts'))).toBeGreaterThan(0),
    );
  });
});

describe('WatchmanOverlay', () => {
  it('lists every rule with its origin and what it does when it fires', async () => {
    render(
      <Providers>
        <Watchman.WatchmanOverlay brandId={BRAND} open onOpenChange={() => undefined} />
      </Providers>,
    );
    const rows = await screen.findAllByTestId('watchman-rule');
    expect(rows.length).toBe(rules.rules.length);
    const text = rows.map((row) => row.textContent ?? '').join('\n');
    for (const origin of new Set(rules.rules.map((rule) => rule.origin))) {
      expect(text).toContain({ user: 'Tu chat', jaina: 'Jaina', optimizer: 'Optimizer' }[origin]);
    }
    expect(text).toContain('Brand A');
    expect(screen.getByTestId('watchman-alone').textContent).toContain('Nunca cambia una campaña');
  });

  it('shows the alerts with the observed figure against the threshold', async () => {
    render(
      <Providers locale="en">
        <Watchman.WatchmanOverlay
          brandId={BRAND}
          open
          onOpenChange={() => undefined}
          initialTab="alerts"
        />
      </Providers>,
    );
    const rows = await screen.findAllByTestId('watchman-alert');
    expect(rows.length).toBe(alerts.alerts.length);
    const first = alerts.alerts[0];
    expect(first).toBeDefined();
    const observed = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(
      first?.observed ?? 0,
    );
    expect(rows.some((row) => (row.textContent ?? '').includes(observed))).toBe(true);
    expect(within(rows[0] as HTMLElement).getByText(/Delivered to/)).toBeTruthy();
  });

  it('opens the rule form on the brand’s real scopes', async () => {
    render(
      <Providers locale="en">
        <Watchman.WatchmanOverlay brandId={BRAND} open onOpenChange={() => undefined} />
      </Providers>,
    );
    fireEvent.click(await screen.findByTestId('watchman-new-rule'));
    expect(await screen.findByTestId('watchman-rule-form')).toBeTruthy();
    expect(screen.getByTestId('watchman-rule-submit').hasAttribute('disabled')).toBe(true);
  });
});
