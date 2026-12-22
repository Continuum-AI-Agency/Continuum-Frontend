// The trend radar, drawn from shape fixtures (invented data: the Frontend repo is public): rows in
// the Backend's order with growth and confidence, the honest empty state with its exact reason, the
// stale-report note, and the button: the cost is on screen BEFORE anything is sent, "Send to inbox"
// files ONE request with the trend's key and platform, a plan without drafts closes it, and the
// inbox opens from the confirmation.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import commonEn from '../../../../messages/common/en.json';
import commonEs from '../../../../messages/common/es.json';
import dashboardEn from '../../../../messages/dashboard/en.json';
import dashboardEs from '../../../../messages/dashboard/es.json';
import {
  BLOCKED_RADAR,
  EMPTY_RADAR,
  SYNTHETIC_ACTION,
  SYNTHETIC_BRAND_ID,
  SYNTHETIC_RADAR,
} from './__fixtures__/radar';
import type * as TrendsModule from './index';

/** The first import compiles the module graph, which is slow when many files run at once. */
const COLD_IMPORT_TIMEOUT_MS = 30_000;

const requests: Array<{ path: string; method?: string; body?: unknown }> = [];
let radarAnswer: unknown = SYNTHETIC_RADAR;
let creativeFails = false;
let radarFailure: { status: number; code: string } | null = null;

mock.module('@/lib/api/http', () => ({
  request: async ({ path, method, body }: { path: string; method?: string; body?: unknown }) => {
    requests.push({ path, method, body });
    if (path.startsWith('/api/live/trends/radar')) {
      if (radarFailure) {
        const { ApiError } = await import('@/lib/api/errors');
        throw new ApiError('refused', radarFailure.status, radarFailure.code);
      }
      return radarAnswer;
    }
    if (path.startsWith('/api/live/trends/creative')) {
      if (creativeFails) throw new Error('boom');
      return { action: SYNTHETIC_ACTION, cost: SYNTHETIC_RADAR.cost };
    }
    throw new Error(`unexpected request ${path}`);
  },
}));

let Trends: typeof TrendsModule;
beforeAll(async () => {
  Trends = await import('./index');
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(() => {
  cleanup();
  requests.length = 0;
  radarAnswer = SYNTHETIC_RADAR;
  creativeFails = false;
  radarFailure = null;
});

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

describe('TrendsRadarView', () => {
  it('draws the rows in the answer’s order, with growth for signals and confidence for topics', () => {
    render(
      <Providers>
        <Trends.TrendsRadarView brandId={SYNTHETIC_BRAND_ID} radar={SYNTHETIC_RADAR} />
      </Providers>,
    );
    const rows = screen.getAllByTestId('trend-row');
    expect(rows.map((row) => row.getAttribute('data-kind'))).toEqual([
      'hashtag',
      'sound',
      'topic',
      'hashtag',
    ]);
    expect(rows.map((row) => row.getAttribute('data-growing'))).toEqual([
      'true',
      'true',
      'false',
      'false',
    ]);
    expect(within(rows[0] as HTMLElement).getByText('#tagrapido')).toBeTruthy();
    expect(within(rows[0] as HTMLElement).getByText('+150%')).toBeTruthy();
    expect(within(rows[0] as HTMLElement).getByText('40 publicaciones en la muestra')).toBeTruthy();
    expect(within(rows[2] as HTMLElement).getByText('85%')).toBeTruthy();
    expect(within(rows[2] as HTMLElement).getByText('Confianza')).toBeTruthy();
    expect(within(rows[3] as HTMLElement).getByText('0%')).toBeTruthy();
    expect(screen.getByText('2 más fuera de esta lista')).toBeTruthy();
  });

  it('says how old a stale report is, and in English when asked', () => {
    render(
      <Providers locale="en">
        <Trends.TrendsRadarView brandId={SYNTHETIC_BRAND_ID} radar={SYNTHETIC_RADAR} />
      </Providers>,
    );
    expect(screen.getByTestId('trends-notes').textContent).toContain('20 días');
    expect(screen.getAllByText('Make me a creative of this').length).toBeGreaterThan(0);
  });

  it('draws the empty radar with the Backend’s exact reason', () => {
    render(
      <Providers>
        <Trends.TrendsRadarView brandId={SYNTHETIC_BRAND_ID} radar={EMPTY_RADAR} />
      </Providers>,
    );
    expect(screen.getByTestId('trends-empty').textContent).toContain('intel_trend_discovery');
    expect(screen.queryAllByTestId('trend-row')).toHaveLength(0);
  });
});

describe('the "hazme un creativo de esto" button', () => {
  const open = (radar = SYNTHETIC_RADAR) => {
    render(
      <Providers>
        <Trends.TrendsRadarView brandId={SYNTHETIC_BRAND_ID} radar={radar} />
      </Providers>,
    );
    fireEvent.click(screen.getAllByTestId('trend-make-creative')[0] as HTMLElement);
  };

  it('shows the cost before anything is sent, and sends nothing on opening', async () => {
    open();
    const cost = await screen.findByTestId('trends-cost');
    expect(cost.textContent).toContain('7 créditos');
    expect(cost.textContent).toContain('500 créditos');
    expect(requests.filter((r) => r.path.startsWith('/api/live/trends/creative'))).toHaveLength(0);
  });

  it('files ONE request with the trend key and the chosen platform, then offers the inbox', async () => {
    const listener = mock(() => undefined);
    window.addEventListener('live:open-inbox', listener);
    open();
    await screen.findByTestId('trends-cost');
    fireEvent.click(screen.getByTestId('trends-platform-tiktok'));
    fireEvent.click(screen.getByTestId('trends-send'));
    await screen.findByTestId('trends-sent');
    const sent = requests.filter((r) => r.path.startsWith('/api/live/trends/creative'));
    expect(sent).toHaveLength(1);
    expect(sent[0]?.method).toBe('POST');
    expect(sent[0]?.body).toEqual({
      brandId: SYNTHETIC_BRAND_ID,
      trendKey: 'signal:sig-fast',
      platform: 'tiktok',
    });
    expect(screen.getByTestId('trends-sent').textContent).toContain('ningún crédito');
    fireEvent.click(screen.getByTestId('trends-open-inbox'));
    await waitFor(() => expect(listener).toHaveBeenCalledTimes(1));
    window.removeEventListener('live:open-inbox', listener);
  });

  it('closes the button when the plan cannot draft, with the reason on screen', async () => {
    open(BLOCKED_RADAR);
    const cost = await screen.findByTestId('trends-cost');
    expect(cost.textContent).toContain('Organic Plus');
    expect((screen.getByTestId('trends-send') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByTestId('trends-send'));
    expect(requests.filter((r) => r.path.startsWith('/api/live/trends/creative'))).toHaveLength(0);
  });

  it('says so when the request fails and offers no inbox', async () => {
    creativeFails = true;
    open();
    await screen.findByTestId('trends-cost');
    fireEvent.click(screen.getByTestId('trends-send'));
    const refusal = await screen.findByTestId('trends-refusal');
    expect(refusal.textContent).toContain('No se pudo enviar');
    expect(screen.queryByTestId('trends-open-inbox')).toBeNull();
  });
});

describe('TrendsRadar and TrendsButton', () => {
  it('reads the radar for the brand in the reader’s language', async () => {
    render(
      <Providers locale="en">
        <Trends.TrendsRadar brandId={SYNTHETIC_BRAND_ID} />
      </Providers>,
    );
    await screen.findByTestId('trends-radar');
    expect(requests[0]?.path).toBe(
      `/api/live/trends/radar?brandId=${SYNTHETIC_BRAND_ID}&locale=en`,
    );
  });

  it('opens the sheet from the header button and reads the radar only then', async () => {
    render(
      <Providers>
        <Trends.TrendsButton brandId={SYNTHETIC_BRAND_ID} />
      </Providers>,
    );
    expect(requests).toHaveLength(0);
    fireEvent.click(screen.getByTestId('trends-button'));
    await screen.findByTestId('trends-radar');
    expect(requests.some((r) => r.path.startsWith('/api/live/trends/radar'))).toBe(true);
  });

  it('tells a brand without Live that it is not enabled, and offers no retry', async () => {
    radarFailure = { status: 403, code: 'live_not_enabled' };
    render(
      <Providers>
        <Trends.TrendsRadar brandId={SYNTHETIC_BRAND_ID} />
      </Providers>,
    );
    const error = await screen.findByTestId('trends-error', {}, { timeout: 5000 });
    expect(error.textContent).toContain('Live todavía no está habilitado');
    expect(within(error).queryByRole('button')).toBeNull();
  });
});
