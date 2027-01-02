// The Ejecutar tab's number: proposals plus Executions waiting, the same for every role, and no
// number at all while half of it is unknown (a partial total is a different wrong number). A role
// the inbox refuses (403) counts the Executions alone: the proposals are not theirs.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { ApiError } from '@/lib/api/errors';

const BRAND = '00000000-0000-4000-8000-000000000001';
const paths: string[] = [];
let countFails: 'no' | 'unreadable' | 'refused' = 'no';

mock.module('@/lib/api/http', () => ({
  request: async ({ path }: { path: string }) => {
    paths.push(path);
    if (path.startsWith('/api/live/actions/sync')) return { sources: [], changed: 0 };
    if (path.startsWith('/api/live/actions/count')) {
      if (countFails === 'unreadable') throw new Error('unreadable');
      if (countFails === 'refused')
        throw new ApiError('refused', 403, 'client_forbidden', { error: 'client_forbidden' });
      return { pending: 43 };
    }
    return {
      executions: [
        { status: 'pending_approval', source: 'live_chat' },
        { status: 'pending_approval', source: 'optimizer' },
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
  countFails = 'no';
});

function Count() {
  return <output data-testid="n">{String(useExecuteTabCount(BRAND, true))}</output>;
}
const draw = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Count />
    </QueryClientProvider>,
  );
const shown = () => screen.getByTestId('n').textContent;

describe('useExecuteTabCount', () => {
  it('adds the proposals to the Executions waiting, the Optimizer’s too; a running one is not counted', async () => {
    draw();
    expect(shown()).toBe('null');
    await waitFor(() => expect(shown()).toBe('45'));
  });

  it('reads the Executions with the plan kinds this Frontend draws, so a portfolio plan is counted', async () => {
    draw();
    await waitFor(() => expect(paths.some((p) => p.startsWith('/api/live/execute/executions'))).toBe(true));
    const list = paths.find((p) => p.startsWith('/api/live/execute/executions')) ?? '';
    expect(new URL(list, 'http://x').searchParams.get('planKinds')).toBe('optimizer_portfolio');
  });

  it('shows no number when the proposals cannot be read', async () => {
    countFails = 'unreadable';
    draw();
    await waitFor(() => expect(paths.some((p) => p.includes('/count'))).toBe(true));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(shown()).toBe('null');
  });

  it('counts the Executions alone when the inbox refuses the reader’s role', async () => {
    countFails = 'refused';
    draw();
    await waitFor(() => expect(shown()).toBe('2'));
    expect(paths.some((p) => p.includes('/live/actions/count'))).toBe(true);
  });
});
