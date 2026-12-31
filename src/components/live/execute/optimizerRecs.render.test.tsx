// The Optimizer's recommendations in Ejecutar (owner 2026-12-30): a pending one says when it may go,
// in the warning tone in its last hours. Every role sees the same card; in the sheet, a role that
// cannot run a platform change sees «Aprobar y ejecutar» disabled with the reason, and approves.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import type { Execution } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import commonEs from '../../../../messages/common/es.json';
import { execution, step } from './__fixtures__/executions';
import type { Runner } from './parts';

const COLD_IMPORT_TIMEOUT_MS = 30_000;

mock.module('@/lib/api/http', () => {
  const request = async () => {
    throw new Error('the board draws what it is given');
  };
  return { request, http: { request } };
});

let ExecuteBoard: typeof import('./ExecuteBoard').ExecuteBoard;
let ExecutionSheet: typeof import('./ExecutionSheet').ExecutionSheet;
beforeAll(async () => {
  ({ ExecuteBoard } = await import('./ExecuteBoard'));
  ({ ExecutionSheet } = await import('./ExecutionSheet'));
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(cleanup);

const runner: Runner = {
  run: async () => null,
  pending: false,
  refused: null,
  clearRefusal: () => {},
};
const now = new Date(2026, 11, 30, 12, 0);
const hhmm = (d: Date) =>
  d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });

const soon = new Date(2026, 11, 30, 16, 30);
const later = new Date(2027, 0, 5, 9, 0);
const recommendation = (title: string, at: Date): Execution =>
  execution({
    title,
    source: 'optimizer',
    status: 'pending_approval',
    sourceRef: { kind: 'optimizer_recommendation', id: title },
    expiry: { at: at.toISOString(), why: 'review' },
  });

function Providers({ children }: { children: React.ReactNode }) {
  return (
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <NextIntlClientProvider locale="es" timeZone="UTC" messages={{ common: commonEs }}>
        {children}
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

function Board({ shown }: { shown: Execution[] }) {
  return (
    <Providers>
      <ExecuteBoard
        executions={shown}
        toDecide={0}
        unavailable={[]}
        now={now}
        runner={runner}
        onOpen={() => {}}
        onOpenInbox={() => {}}
      />
    </Providers>
  );
}

function Sheet({ shown, canRun }: { shown: Execution; canRun: boolean }) {
  return (
    <Providers>
      <ExecutionSheet
        brandId="brand-1"
        executionId={shown.id}
        fallback={shown}
        canApprove
        canPropose={canRun}
        canRun={canRun}
        runner={runner}
        onClose={() => {}}
      />
    </Providers>
  );
}

const pause = (status: Execution['status'] = 'pending_approval') =>
  execution({
    ...recommendation('Pausar el conjunto «A»', soon),
    status,
    steps: [step({ title: 'Pausar el conjunto «A»' })],
  });

describe("Ejecutar — the Optimizer's recommendations", () => {
  it('say when they may go, in the warning tone in their last hours', () => {
    render(
      <Board
        shown={[
          recommendation('Pausar el conjunto «A»', soon),
          recommendation('Renovar los creativos de «B»', later),
        ]}
      />,
    );
    const chips = screen.getAllByTestId('execute-card-expiry');
    expect(chips.map((chip) => chip.textContent)).toEqual([
      `Vence hoy ${hhmm(soon)}`,
      'Vence 5 ene',
    ]);
    expect(chips.map((chip) => chip.getAttribute('data-near'))).toEqual(['true', 'false']);
  });

  it('are not marked internal: they wait for the brand like any proposal', () => {
    render(<Board shown={[recommendation('Pausar el conjunto «A»', soon)]} />);
    expect(screen.getByText('Pausar el conjunto «A»')).toBeTruthy();
    expect(screen.queryByTestId('execute-internal')).toBeNull();
  });

  it('a role that cannot run it approves it; «Aprobar y ejecutar» is disabled with the reason', () => {
    render(<Sheet shown={pause()} canRun={false} />);
    const run = screen.getByTestId('execute-sheet-approve-run') as HTMLButtonElement;
    expect(run.disabled).toBe(true);
    expect((screen.getByTestId('execute-sheet-approve') as HTMLButtonElement).disabled).toBe(false);
    expect(screen.getByTestId('execute-sheet-team-runs').textContent).toBe(
      'Solo el equipo hace cambios en la plataforma: queda en espera hasta que alguien del equipo lo ejecute.',
    );
  });

  it('approved and waiting, «Ejecutar ahora» stays disabled for that role with the same reason', () => {
    render(<Sheet shown={pause('scheduled')} canRun={false} />);
    expect((screen.getByTestId('execute-sheet-run') as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId('execute-sheet-team-runs')).toBeTruthy();
  });

  it('the team runs it: both enabled, no reason line', () => {
    render(<Sheet shown={pause()} canRun />);
    expect((screen.getByTestId('execute-sheet-approve-run') as HTMLButtonElement).disabled).toBe(
      false,
    );
    expect(screen.queryByTestId('execute-sheet-team-runs')).toBeNull();
  });
});
