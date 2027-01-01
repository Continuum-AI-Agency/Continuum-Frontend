// The optimizer's ad-platform writes ask for a brand admin (owner decision, 2027-01-01). The
// database refuses a member with `needs_admin` (SQLSTATE 42501) and the optimizer edges answer
// 403 `{ error: 'needs_admin' }`. Every write here surfaces that refusal under the one code the
// shared error copy reads, never as "could not reach the optimizer" or "this ad account isn't
// assigned to this brand", which is what a bare 42501 or 403 used to read as.
import { afterEach, describe, expect, it, mock } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { renderHook } from '@/i18n/__tests__/render';
import { uiErrorKey } from '@/i18n/errorMessages';

const rpc = mock(async (..._args: unknown[]) => ({
  data: null as unknown,
  error: null as unknown,
}));
const invoke = mock(async (..._args: unknown[]) => ({
  data: null as unknown,
  error: null as unknown,
}));

mock.module('@/lib/supabase/client', () => ({
  createSupabaseBrowserClient: () => ({
    rpc,
    schema: () => ({ rpc }),
    functions: { invoke },
  }),
}));

const {
  useApplyApproved,
  useApplyRun,
  useAudienceProposalMutations,
  useFlashCreativeMutations,
  useOptimizerMutations,
} = await import('./useOptimizerData');

const BRAND = '22222222-2222-4222-8222-222222222222';
const PORTFOLIO = '11111111-1111-4111-8111-111111111111';
const RUN = '33333333-3333-4333-8333-333333333333';

/** What PostgREST hands back for 20270101120000's refusal. */
const DB_REFUSAL = {
  message: 'needs_admin',
  code: '42501',
  details: 'daily_budget rises 50% (10000 → 15000); limit is +30%',
  hint: 'An admin of the brand approves this change.',
};

/** What supabase-js hands back for an edge's 403: the body lives on `context`. */
function edgeRefusal() {
  return Object.assign(new Error('Edge Function returned a non-2xx status code'), {
    name: 'FunctionsHttpError',
    context: new Response(
      JSON.stringify({
        error: 'needs_admin',
        message: 'An admin of the brand approves this change.',
        reasons: ['runs an armed autopilot cycle, which writes budgets on its own'],
      }),
      { status: 403, headers: { 'content-type': 'application/json' } },
    ),
  });
}

function wrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  };
}

afterEach(() => {
  cleanup();
  rpc.mockReset();
  invoke.mockReset();
});

const refusedWith = async (write: () => Promise<unknown>) =>
  uiErrorKey(
    await write().then(
      () => 'it went through',
      (error: unknown) => error,
    ),
  );

describe('a database refusal reads as "an admin approves this"', () => {
  const mutations = () =>
    renderHook(() => useOptimizerMutations(BRAND, 'act_1'), { wrapper: wrapper() }).result;

  it('approving one budget change', async () => {
    rpc.mockResolvedValue({ data: null, error: DB_REFUSAL });
    const result = mutations();
    expect(
      await refusedWith(() =>
        result.current.requestApply.mutateAsync({ run_id: RUN, adset_id: '1' }),
      ),
    ).toBe('adWriteNeedsAdmin');
  });

  it('approving a batch', async () => {
    rpc.mockResolvedValue({ data: null, error: DB_REFUSAL });
    const result = mutations();
    expect(
      await refusedWith(() =>
        result.current.requestApplyItems.mutateAsync({ run_id: RUN, adset_ids: ['1', '2'] }),
      ),
    ).toBe('adWriteNeedsAdmin');
  });

  it('arming autopilot', async () => {
    rpc.mockResolvedValue({ data: null, error: DB_REFUSAL });
    const result = mutations();
    expect(
      await refusedWith(() =>
        result.current.update.mutateAsync({
          portfolio_id: PORTFOLIO,
          patch: { apply_mode: 'autopilot' } as never,
        }),
      ),
    ).toBe('adWriteNeedsAdmin');
  });

  it('opening a portfolio on autopilot (not "this ad account is not assigned")', async () => {
    rpc.mockResolvedValue({ data: null, error: DB_REFUSAL });
    const result = mutations();
    expect(
      await refusedWith(() =>
        result.current.create.mutateAsync({
          brand_id: BRAND,
          ad_account_id: 'act_1',
          config: {} as never,
        } as never),
      ),
    ).toBe('adWriteNeedsAdmin');
  });

  it('resuming autopilot', async () => {
    rpc.mockResolvedValue({ data: null, error: DB_REFUSAL });
    const result = mutations();
    expect(
      await refusedWith(() =>
        result.current.setPaused.mutateAsync({ portfolio_id: PORTFOLIO, paused: false }),
      ),
    ).toBe('adWriteNeedsAdmin');
  });

  it("switching an audience's new ad set on", async () => {
    rpc.mockResolvedValue({ data: null, error: DB_REFUSAL });
    const { result } = renderHook(() => useAudienceProposalMutations(BRAND), {
      wrapper: wrapper(),
    });
    expect(await refusedWith(() => result.current.activate.mutateAsync('p-1'))).toBe(
      'adWriteNeedsAdmin',
    );
  });

  it('approving a creative swap on a brand with an approval chain', async () => {
    rpc.mockResolvedValue({ data: null, error: DB_REFUSAL });
    const { result } = renderHook(() => useFlashCreativeMutations(BRAND), { wrapper: wrapper() });
    expect(
      await refusedWith(() =>
        result.current.implement.mutateAsync({
          jobId: 'j-1',
          assetId: 'a-1',
          targetAdsetId: '1',
          predecessorAdId: null,
          manifest: {} as never,
        }),
      ),
    ).toBe('adWriteNeedsAdmin');
  });
});

describe('an edge refusal reads the same', () => {
  it('applying a run', async () => {
    invoke.mockResolvedValue({ data: null, error: edgeRefusal() });
    const { result } = renderHook(() => useApplyRun(), { wrapper: wrapper() });
    expect(
      await refusedWith(() =>
        result.current.mutateAsync({ portfolio_id: PORTFOLIO, dryRun: false }),
      ),
    ).toBe('adWriteNeedsAdmin');
  });

  it('applying the approved changes', async () => {
    invoke.mockResolvedValue({ data: null, error: edgeRefusal() });
    const { result } = renderHook(() => useApplyApproved(), { wrapper: wrapper() });
    expect(
      await refusedWith(() =>
        result.current.mutateAsync({ portfolio_id: PORTFOLIO, dryRun: false }),
      ),
    ).toBe('adWriteNeedsAdmin');
  });

  it('Run now on an armed autopilot is its own outcome, not "the account is not connected"', async () => {
    invoke.mockResolvedValue({ data: null, error: edgeRefusal() });
    const { result } = renderHook(() => useOptimizerMutations(BRAND, 'act_1'), {
      wrapper: wrapper(),
    });
    result.current.run.mutate(PORTFOLIO);
    await waitFor(() => expect(result.current.run.isSuccess).toBe(true));
    expect(result.current.run.data).toEqual({ status: 'unavailable', kind: 'needs_admin' });
  });

  it('a 403 for another reason is still "forbidden"', async () => {
    invoke.mockResolvedValue({
      data: null,
      error: Object.assign(new Error('non-2xx'), {
        context: new Response(JSON.stringify({ error: 'Ad account not visible' }), { status: 403 }),
      }),
    });
    const { result } = renderHook(() => useOptimizerMutations(BRAND, 'act_1'), {
      wrapper: wrapper(),
    });
    result.current.run.mutate(PORTFOLIO);
    await waitFor(() => expect(result.current.run.isSuccess).toBe(true));
    expect(result.current.run.data).toEqual({ status: 'unavailable', kind: 'forbidden' });
  });
});
