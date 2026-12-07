// The funnel to the sale and the offline-sales upload, against invented shape answers (no client
// data). The funnel is drawn by the V1 funnel renderer; the HTTP client is the only stub.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import { liveModuleSchema } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { FUNNEL_BRAND_ID, FUNNEL_WITH_SALES, FUNNEL_WITHOUT_SALES } from './__fixtures__/funnel';
import type * as FunnelModule from './index';

/** The first import compiles the module graph, which is slow when many files run at once. */
const COLD_IMPORT_TIMEOUT_MS = 30_000;

type Sent = { path: string; method: string; body?: unknown };
const sent: Sent[] = [];

mock.module('@/lib/api/http', () => ({
  request: async ({
    path,
    method = 'GET',
    body,
  }: {
    path: string;
    method?: string;
    body?: unknown;
  }) => {
    sent.push({ path, method, body });
    if (method === 'POST' && path === '/api/live/offline-sales') {
      return {
        accepted: 2,
        replaced: 0,
        rejectedCount: 1,
        rejected: [{ line: 4, reason: 'unreadable date "ayer"' }],
        from: '2026-11-01',
        to: '2026-11-02',
        channels: ['tienda', 'whatsapp'],
      };
    }
    throw new Error(`unexpected ${method} ${path}`);
  },
}));

let Funnel: typeof FunnelModule;
beforeAll(async () => {
  Funnel = await import('./index');
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(() => {
  cleanup();
  sent.length = 0;
});

function Providers({ locale, children }: { locale: string; children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale={locale} messages={{}} timeZone="UTC">
        {children}
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

const CSV =
  'fecha,canal,leads,citas,ventas\n01/11/2026,WhatsApp,10,4,2\n2026-11-02,tienda,,,1\nayer,x,1,1,1\n';

describe('funnel to the sale', () => {
  it('the fixtures are contract modules', () => {
    expect(liveModuleSchema.safeParse(FUNNEL_WITH_SALES).success).toBe(true);
    expect(liveModuleSchema.safeParse(FUNNEL_WITHOUT_SALES).success).toBe(true);
  });

  it('draws every stage through the V1 funnel renderer, the biggest drop marked, no offer', () => {
    render(
      <Providers locale="es">
        <Funnel.FunnelToSale brandId={FUNNEL_BRAND_ID} module={FUNNEL_WITH_SALES} />
      </Providers>,
    );
    const root = screen.getByTestId('funnel-to-sale');
    const stages = [...root.querySelectorAll('[data-stage]')].map((el) =>
      el.getAttribute('data-stage'),
    );
    expect(stages).toEqual(['impressions', 'clicks', 'conversations', 'appointments', 'sales']);
    expect(root.querySelector('[data-leak="true"]')?.getAttribute('data-stage')).toBe('sales');
    expect(screen.queryByTestId('funnel-sales-offer')).toBeNull();
  });

  it('ends where the data ends and offers to load the sales', async () => {
    render(
      <Providers locale="es">
        <Funnel.FunnelToSale brandId={FUNNEL_BRAND_ID} module={FUNNEL_WITHOUT_SALES} />
      </Providers>,
    );
    const offer = screen.getByTestId('funnel-sales-offer');
    expect(offer.textContent).toContain('El embudo termina donde terminan los datos');
    expect(offer.textContent).toContain('Carga tus ventas (CSV)');
    fireEvent.click(within(offer).getByRole('button', { name: 'Cargar ventas (CSV)' }));
    expect(await screen.findByTestId('offline-sales-upload')).toBeTruthy();
  });

  it('previews the CSV with the contract parser, uploads it, and reports the answer', async () => {
    render(
      <Providers locale="es">
        <Funnel.OfflineSalesUpload brandId={FUNNEL_BRAND_ID} />
      </Providers>,
    );
    const input = screen.getByLabelText('Elegir archivo CSV') as HTMLInputElement;
    const file = new File([CSV], 'ventas.csv', { type: 'text/csv' });
    fireEvent.change(input, { target: { files: [file] } });
    const preview = await screen.findByTestId('offline-sales-preview');
    expect(preview.textContent).toContain('2 filas listas, 1 con problemas.');
    expect(preview.textContent).toContain('Línea 4');
    fireEvent.click(screen.getByRole('button', { name: 'Cargar ventas' }));
    const done = await screen.findByTestId('offline-sales-done');
    expect(done.textContent).toBe('Listo: 2 filas, del 2026-11-01 al 2026-11-02.');
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]?.body).toEqual({
      brandId: FUNNEL_BRAND_ID,
      filename: 'ventas.csv',
      csv: CSV,
      defaultCurrency: 'MXN',
    });
  });

  it('speaks English', () => {
    render(
      <Providers locale="en">
        <Funnel.FunnelToSale brandId={FUNNEL_BRAND_ID} module={FUNNEL_WITHOUT_SALES} />
      </Providers>,
    );
    expect(screen.getByRole('button', { name: 'Upload sales (CSV)' })).toBeTruthy();
  });
});
