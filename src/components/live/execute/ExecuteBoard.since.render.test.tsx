// A running or failed card says since when, in the viewer's language: «desde el 12» in Spanish,
// "since Dec 12" in English. English used to keep only the day number ("since 12"), cut out of the
// Spanish-shaped "Sat 12".

import { afterEach, beforeAll, describe, expect, it } from 'bun:test';
import { cleanup, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { EXECUTE_NOW, execution, step } from './__fixtures__/executions';
import type { Runner } from './parts';

const COLD_IMPORT_TIMEOUT_MS = 30_000;

let ExecuteBoard: typeof import('./ExecuteBoard').ExecuteBoard;
beforeAll(async () => {
  ({ ExecuteBoard } = await import('./ExecuteBoard'));
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(cleanup);

const runner: Runner = {
  run: async () => null,
  pending: false,
  refused: null,
  clearRefusal: () => {},
};

const started = '2026-12-12T12:00:00.000Z';
const running = execution({
  title: 'Measure the new headline',
  source: 'manual',
  status: 'running',
  steps: [step({ title: 'Measure 7 days', status: 'running', startedAt: started })],
});
const failed = execution({
  title: 'Cut the test budget',
  source: 'live_chat',
  status: 'failed',
  steps: [step({ title: 'Daily budget to 120', status: 'failed', startedAt: started })],
});

function Board({ locale }: { locale: 'es' | 'en' }) {
  return (
    <NextIntlClientProvider locale={locale} timeZone="UTC" messages={{}}>
      <ExecuteBoard
        executions={[running, failed]}
        toDecide={0}
        unavailable={[]}
        now={EXECUTE_NOW}
        runner={runner}
        onOpen={() => {}}
        onOpenInbox={() => {}}
      />
    </NextIntlClientProvider>
  );
}

describe('ExecuteBoard: since when a card has been running', () => {
  it('names the month in English', () => {
    render(<Board locale="en" />);
    expect(screen.getAllByText('since Dec 12')).toHaveLength(2);
    expect(screen.queryByText('since 12')).toBeNull();
  });

  it('keeps «desde el 12» in Spanish', () => {
    render(<Board locale="es" />);
    expect(screen.getAllByText('desde el 12')).toHaveLength(2);
  });
});
