// The Ejecutar tab's number: proposals plus Executions waiting, and no number at all while half of
// it is unknown (a partial total is a different wrong number).

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import type { Audience } from './model';

const BRAND = '00000000-0000-4000-8000-000000000001';
const paths: string[] = [];
let countFails = false;

mock.module('@/lib/api/http', () => ({
  request: async ({ path }: { path: string }) => {
    paths.push(path);
    if (path.startsWith('/api/live/actions/sync')) return { sources: [], changed: 0 };
    if (path.startsWith('/api/live/actions/count')) {
      if (countFails) throw new Error('unreadable');
      return { pending: 43 };
    }
    return {
      executions: [
        { status: 'pending_approval', source: 'live_chat' },
        { status: 'pending_approval', source: 'live_chat' },
        { status: 'running', source: 'live_chat' },
      ],
    };
  },
}));

let useExecuteTabCount: typeof import('./count').useExecuteTabCount;
beforeAll(async () => {
  ({ useExecuteTabCount } = await import('./count'));
}, 30_000);
afterEach(() => {
  cleanup();
  paths.length = 0;
  countFails = false;
});

function Count({ audience }: { audience: Audience }) {
  return <output data-testid="n">{String(useExecuteTabCount(BRAND, audience, true))}</output>;
}
const draw = (audience: Audience) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Count audience={audience} />
    </QueryClientProvider>,
  );
const shown = () => screen.getByTestId('n').textContent;

describe('useExecuteTabCount', () => {
  it('adds the proposals to the Executions waiting; a running one is not counted', async () => {
    draw('agency');
    expect(shown()).toBe('null');
    await waitFor(() => expect(shown()).toBe('45'));
  });

  it('shows no number when the proposals cannot be read', async () => {
    countFails = true;
    draw('agency');
    await waitFor(() => expect(paths.some((p) => p.includes('/count'))).toBe(true));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(shown()).toBe('null');
  });

  it('never asks for the proposals in the client view', async () => {
    draw('client');
    await waitFor(() => expect(shown()).toBe('2'));
    expect(paths.some((p) => p.includes('/live/actions'))).toBe(false);
  });
});
