// The one Ejecutar runner says how a write went. An undo is «Deshecho» only when the platform was
// read back at the earlier value; one nothing read back says it was sent, not confirmed (QE-02).
// Stand-ins: the HTTP client (it answers the undo route) and the toast.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import type { Execution, ExecutionVerification } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { EXECUTE_BRAND_ID, execution, step } from './__fixtures__/executions';
import type { Runner } from './parts';

const COLD_IMPORT_TIMEOUT_MS = 30_000;
const AT = '2026-12-16T15:05:00.000Z';

const read: ExecutionVerification = {
  at: AT,
  method: 'platform_read',
  matched: true,
  rows: [{ field: 'daily_budget', label: 'daily_budget', expected: 40000, actual: 40000 }],
};
const sentOnly: ExecutionVerification = { at: AT, method: 'receipt', matched: false, rows: [] };

const undoneWith = (undoVerified: ExecutionVerification): Execution =>
  execution({
    title: 'Subir el presupuesto',
    status: 'undone',
    steps: [
      step({
        title: 'Subir el presupuesto diario',
        status: 'undone',
        result: { summary: 'Aplicado.', platformRef: 'c-1', at: AT, verified: read, undoVerified },
      }),
    ],
  });

let answer: Execution = undoneWith(read);
mock.module('@/lib/api/http', () => {
  const request = async () => ({ execution: answer, events: [], access: { canApprove: true } });
  return { request, http: { request } };
});
const toasts: { title: string; variant?: string }[] = [];
mock.module('@/components/ui/ToastProvider', () => ({
  useToastContext: () => ({
    show: (toast: { title: string; variant?: string }) => toasts.push(toast),
  }),
  ToastProvider: ({ children }: { children: unknown }) => children,
}));

let useExecuteRunner: typeof import('./parts').useExecuteRunner;
beforeAll(async () => {
  ({ useExecuteRunner } = await import('./parts'));
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(() => {
  cleanup();
  toasts.length = 0;
});

async function undo(): Promise<void> {
  let runner: Runner | null = null;
  function Probe() {
    runner = useExecuteRunner(EXECUTE_BRAND_ID);
    return null;
  }
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="es" messages={{}} timeZone="UTC">
        <Probe />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  await act(async () => {
    await (runner as Runner | null)?.run({ kind: 'undo', id: answer.id }, 'Deshecho.');
  });
}

describe('the Ejecutar runner after an undo', () => {
  it('says «Deshecho.» when the platform was read back at the earlier value', async () => {
    answer = undoneWith(read);
    await undo();
    expect(toasts.map((toast) => toast.title)).toEqual(['Deshecho.']);
  });

  it('says the undo was sent, not confirmed, when nothing read it back (QE-02)', async () => {
    answer = undoneWith(sentOnly);
    await undo();
    expect(toasts).toEqual([{ title: 'Deshacer enviado · sin confirmar.', variant: 'info' }]);
  });
});
