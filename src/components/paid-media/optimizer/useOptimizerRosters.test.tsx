// The rosters behind a list of portfolios: one read for the selected account however many
// portfolios it holds, and one more only for a portfolio that lives elsewhere.

import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';

const BRAND = '11111111-1111-4111-8111-111111111111';
const id = (n: number) => `22222222-2222-4222-8222-${String(n).padStart(12, '0')}`;
let answer: unknown;
const rpc = mock(async (name: string, _args: Record<string, unknown>) =>
  name === 'optimizer_list_account_enrollments'
    ? { data: answer, error: null }
    : {
        data: [{ adset_id: 'far', adset_name: null, active: true }],
        error: null,
      },
);
mock.module('@/lib/supabase/client', () => ({ createSupabaseBrowserClient: () => ({ rpc }) }));
const { useOptimizerRosters } = await import('./useOptimizerData');

const read = (portfolios: { id: string; ad_account_id: string | null }[]) => {
  const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
  return renderHook(() => useOptimizerRosters(BRAND, '900', portfolios), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
};
const calls = (name: string) => rpc.mock.calls.filter(([called]) => called === name).length;

beforeEach(() => {
  rpc.mockClear();
  answer = Array.from({ length: 10 }, (_, n) => ({
    adset_id: `adset-${n}`,
    portfolio_id: id(n),
    portfolio_name: 'P',
    same_brand: true,
    can_release: true,
  }));
});
afterEach(cleanup);

describe('useOptimizerRosters', () => {
  it('reads ten portfolios of one account in one request', async () => {
    const { result } = read(
      Array.from({ length: 10 }, (_, n) => ({ id: id(n), ad_account_id: 'act_900' })),
    );
    await waitFor(() => expect(result.current.pending).toBe(false));
    expect(result.current.memberIds.get(id(3))).toEqual(['adset-3']);
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it('asks for a portfolio on another account by itself', async () => {
    const { result } = read([
      { id: id(0), ad_account_id: '900' },
      { id: id(77), ad_account_id: '901' },
    ]);
    await waitFor(() => expect(result.current.pending).toBe(false));
    expect(result.current.memberIds.get(id(77))).toEqual(['far']);
    expect(calls('optimizer_list_account_enrollments')).toBe(1);
    expect(calls('optimizer_list_portfolio_adsets')).toBe(1);
  });

  it('keeps an unreadable roster unknown, never empty', async () => {
    answer = [{ nonsense: true }];
    const { result } = read([{ id: id(0), ad_account_id: '900' }]);
    await waitFor(() => expect(result.current.pending).toBe(false));
    expect(result.current.memberIds.get(id(0))).toBeNull();
  });
});
