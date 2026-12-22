// The network panel drawn from invented answers (__fixtures__/shapes.ts — no real brand, id or
// figure; the real-data run is live:v3:network:bench): the agency-only notice comes first, a banded
// metric draws its p25–p75 band with the own figure on it, a refused metric shows the Backend's
// reason and no band, the rubro picker reads the segment, and nothing on the page is an id.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import { liveNetworkBenchmarksResponseSchema } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import commonEn from '../../../../messages/common/en.json';
import commonEs from '../../../../messages/common/es.json';
import dashboardEn from '../../../../messages/dashboard/en.json';
import dashboardEs from '../../../../messages/dashboard/es.json';
import { BANDED, NO_INDUSTRY } from './__fixtures__/shapes';
import type * as NetworkModule from './index';

/** The first import compiles the module graph, which is slow when many files run at once. */
const COLD_IMPORT_TIMEOUT_MS = 30_000;

const BRAND_A = '00000000-0000-4000-8000-00000000000a';
const BRAND_NO_RUBRO = '00000000-0000-4000-8000-00000000000b';
const requests: string[] = [];

mock.module('@/lib/api/http', () => ({
  request: async ({ path }: { path: string }) => {
    requests.push(path);
    if (path.startsWith('/api/live/network/benchmarks')) {
      return path.includes(BRAND_NO_RUBRO) ? NO_INDUSTRY : BANDED;
    }
    throw new Error(`unexpected request ${path}`);
  },
}));

let Network: typeof NetworkModule;
beforeAll(async () => {
  Network = await import('./index');
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(() => {
  cleanup();
  requests.length = 0;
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

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

describe('fixtures hold their contract', () => {
  it('every answer parses', () => {
    expect(liveNetworkBenchmarksResponseSchema.safeParse(BANDED).success).toBe(true);
    expect(liveNetworkBenchmarksResponseSchema.safeParse(NO_INDUSTRY).success).toBe(true);
  });
});

describe('NetworkBenchmarks', () => {
  it('says it is agency only, draws the bands, and shows the refusal with its reason', async () => {
    render(
      <Providers>
        <Network.NetworkBenchmarks brandId={BRAND_A} />
      </Providers>,
    );
    const rows = await screen.findAllByTestId('network-metric');
    expect(rows.map((row) => row.getAttribute('data-status'))).toEqual(['band', 'band', 'refused']);
    expect(screen.getByTestId('network-notice').textContent).toContain('Solo vista de agencia');
    expect(screen.getAllByText('Solo agencia').length).toBeGreaterThan(0);

    const cpa = rows[0] as HTMLElement;
    expect(within(cpa).getByText('Costo por lead · Meta')).toBeTruthy();
    expect(within(cpa).getByText('10+ cuentas')).toBeTruthy();
    expect(within(cpa).getByText('Por debajo')).toBeTruthy();
    const band = within(cpa).getByTestId('network-band');
    expect(band.getAttribute('aria-label')).toContain('mejor que la mayoría');
    const range = within(cpa).getByTestId('network-band-range') as HTMLElement;
    expect(range.style.left).not.toBe('');
    expect(within(cpa).getByTestId('network-band-own')).toBeTruthy();

    const cpm = rows[2] as HTMLElement;
    expect(within(cpm).queryByTestId('network-band')).toBeNull();
    expect(within(cpm).getByTestId('network-refusal').textContent).toContain('Menos de 5 cuentas');

    expect(screen.getByTestId('network-country').textContent).toBe('México');
    expect(requests[0]).toContain(`brandId=${BRAND_A}`);
    expect(requests[0]).toContain('window=d14');
  });

  it('a brand with no rubro reads only refusals, in English too', async () => {
    render(
      <Providers locale="en">
        <Network.NetworkBenchmarks brandId={BRAND_NO_RUBRO} />
      </Providers>,
    );
    const rows = await screen.findAllByTestId('network-metric');
    expect(rows.every((row) => row.getAttribute('data-status') === 'refused')).toBe(true);
    expect(screen.queryByTestId('network-band')).toBeNull();
    expect(screen.getByText('Network benchmarks')).toBeTruthy();
    expect(screen.getByTestId('network-country').textContent).toBe('Mexico (from the timezone)');
    expect(screen.getAllByText(/pick one to compare it/).length).toBe(3);
  });

  it('puts no id of anyone on the page', async () => {
    const { container } = render(
      <Providers>
        <Network.NetworkBenchmarks brandId={BRAND_A} />
      </Providers>,
    );
    await screen.findAllByTestId('network-metric');
    expect(container.textContent ?? '').not.toMatch(UUID);
    expect(container.innerHTML).not.toMatch(UUID);
  });
});
