// The Execute sheet's step rows say the change as a person reads it, in the tab's language: the
// field's name and the money in the account's currency (Meta's minor units scaled by its own
// offset table), never the raw "daily_budget 100 → 120". Stand-in: the HTTP client (never reached:
// the plan is a read-only mirror, so the sheet draws the list's copy without a read).

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import commonEn from '../../../../messages/common/en.json';
import commonEs from '../../../../messages/common/es.json';
import { EXECUTE_BRAND_ID, execution, step } from './__fixtures__/executions';
import type { Runner } from './parts';

const COLD_IMPORT_TIMEOUT_MS = 30_000;

mock.module('@/lib/api/http', () => {
  const request = async () => {
    throw new Error('the sheet must not read a read-only mirror');
  };
  return { request, http: { request } };
});

let ExecutionSheet: typeof import('./ExecutionSheet').ExecutionSheet;
beforeAll(async () => {
  ({ ExecutionSheet } = await import('./ExecutionSheet'));
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(cleanup);

const runner: Runner = { run: async () => null, pending: false, refused: null, clearRefusal: () => {} };

const plan = execution({
  title: 'Subir el presupuesto',
  readOnly: true,
  steps: [
    step({
      title: 'Subir el presupuesto diario',
      diff: {
        target: { platform: 'meta', level: 'campaign', id: 'c-1', name: 'DEMO', currency: 'JPY' },
        rows: [
          { field: 'daily_budget', label: 'daily_budget', before: '5000', after: 6000 },
          { field: 'status', label: 'status', before: 'PAUSED', after: 'ACTIVE' },
        ],
      },
    }),
  ],
});

function Sheet({ locale }: { locale: 'es' | 'en' }) {
  return (
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider
        locale={locale}
        timeZone="UTC"
        messages={{ common: locale === 'es' ? commonEs : commonEn }}
      >
        <ExecutionSheet
          brandId={EXECUTE_BRAND_ID}
          executionId={plan.id}
          fallback={plan}
          canApprove
          canPropose
          runner={runner}
          onClose={() => {}}
        />
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

const rows = () =>
  Array.from(screen.getByTestId('execute-step-diff').querySelectorAll('li')).map((li) => li.textContent);

describe('the Execute sheet says the change as a person reads it', () => {
  it('a zero-decimal currency in English: yen are not divided by 100', () => {
    render(<Sheet locale="en" />);
    expect(rows()).toEqual(['Daily budget¥5,000 JPY→¥6,000 JPY', 'StatusPaused→Active']);
  });

  it('in Spanish: the field, the money and the status agree with a campaign', () => {
    render(<Sheet locale="es" />);
    // Spanish groups from five digits on (CLDR): 5000, but 15.000.
    expect(rows()).toEqual(['Presupuesto diario¥5,000 JPY→¥6,000 JPY', 'EstadoPausada→Activa']);
  });
});
