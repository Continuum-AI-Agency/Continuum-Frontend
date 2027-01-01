'use client';
import { useUiErrorMessage } from '@/i18n/errors';

// The Overview's one multi-platform read: public.optimizer_get_account_platform_metrics, parsed
// with the contract both sides share. Four states, each a different fact: still reading; the
// RPC is not deployed yet (a known state until the migration ships, never retried); the read
// failed or came back in a shape the contract refuses; and ready.

import {
  type AccountPlatformMetrics,
  AccountPlatformMetricsSchema,
  type PaidAccountOverview,
} from '@continuum/contracts';
import { useQueries, useQuery } from '@tanstack/react-query';
import { fetchPaidAccountOverview } from '@/lib/paid-media/paid-overview.client';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import {
  type MetaAccountRead,
  type MetaPortfolioRef,
  metaAccountsToRead,
  metaKindOf,
  withMetaAccountRead,
} from './metaAccountRead';
import { isMissingRpcError, MissingRpcError } from './multiplatformRead';

const FIVE_MINUTES = 5 * 60 * 1000;
const RPC = 'optimizer_get_account_platform_metrics';

export type MetricsWindowLabel = 'd3' | 'd7' | 'd14';

export type AccountPlatformMetricsState =
  | { status: 'loading' }
  | { status: 'unavailable' }
  | { status: 'error'; message: string }
  | { status: 'ready'; metrics: AccountPlatformMetrics };

type RpcClient = {
  rpc: (
    fn: string,
    args: Record<string, unknown>,
  ) => PromiseLike<{ data: unknown; error: unknown }>;
};

export const accountPlatformMetricsKey = (brandId: string, window: MetricsWindowLabel) =>
  ['optimizer', 'account-platform-metrics', brandId, window] as const;

export async function fetchAccountPlatformMetrics(
  brandId: string,
  window: MetricsWindowLabel,
  client: RpcClient = createSupabaseBrowserClient() as unknown as RpcClient,
): Promise<AccountPlatformMetrics> {
  const { data, error } = await client.rpc(RPC, { p_brand_id: brandId, p_window: window });
  if (error) {
    if (isMissingRpcError(error)) throw new MissingRpcError(RPC);
    throw new Error('Could not read the multi-platform numbers.');
  }
  const parsed = AccountPlatformMetricsSchema.safeParse(data);
  if (!parsed.success) {
    throw new Error('The multi-platform numbers came back in a shape this page does not know.');
  }
  return parsed.data;
}

export function metricsStateOf(
  query: {
    data: AccountPlatformMetrics | undefined;
    error: unknown;
    isError: boolean;
  },
  formatError?: (error: unknown) => string,
): AccountPlatformMetricsState {
  if (query.isError) {
    if (query.error instanceof MissingRpcError) return { status: 'unavailable' };
    return {
      status: 'error',
      message: formatError
        ? formatError(query.error)
        : query.error instanceof Error
          ? query.error.message
          : 'Unknown error',
    };
  }
  if (!query.data) return { status: 'loading' };
  return { status: 'ready', metrics: query.data };
}

export function useAccountPlatformMetrics(
  brandId: string,
  window: MetricsWindowLabel = 'd7',
): AccountPlatformMetricsState {
  const formatUiError = useUiErrorMessage();
  const query = useQuery({
    queryKey: accountPlatformMetricsKey(brandId, window),
    queryFn: () => fetchAccountPlatformMetrics(brandId, window),
    enabled: Boolean(brandId),
    staleTime: FIVE_MINUTES,
    retry: (failures, error) => !(error instanceof MissingRpcError) && failures < 1,
  });
  return metricsStateOf(query, formatUiError);
}

type AccountReadQuery = { data: PaidAccountOverview | undefined; isPending: boolean };

/**
 * The frame the overview draws: the producer's, with Meta read from its ad accounts when no
 * Meta portfolio cycled in the window (metaAccountRead.ts). While those reads are out the frame
 * stays loading, so the page never says "Meta was not read" and then, a second later, a figure.
 * A read that fails, or a fold the contract refuses, leaves the producer's frame as it is.
 */
export function overviewMetricsState(
  base: AccountPlatformMetricsState,
  accounts: readonly string[],
  reads: readonly AccountReadQuery[],
  kind: string | null,
): AccountPlatformMetricsState {
  if (base.status !== 'ready' || accounts.length === 0) return base;
  if (reads.some((read) => read.isPending)) return { status: 'loading' };
  const landed: MetaAccountRead[] = [];
  accounts.forEach((accountId, index) => {
    const overview = reads[index]?.data;
    if (overview) landed.push({ accountId, overview });
  });
  if (landed.length !== accounts.length) return base;
  const parsed = AccountPlatformMetricsSchema.safeParse(
    withMetaAccountRead(base.metrics, landed, kind),
  );
  return parsed.success ? { status: 'ready', metrics: parsed.data } : base;
}

export const metaAccountReadKey = (
  brandId: string,
  accountId: string,
  since: string,
  until: string,
) => ['optimizer', 'meta-account-read', brandId, accountId, since, until] as const;

export function useOverviewPlatformMetrics(
  brandId: string,
  portfolios: readonly MetaPortfolioRef[],
  window: MetricsWindowLabel = 'd7',
): AccountPlatformMetricsState {
  const base = useAccountPlatformMetrics(brandId, window);
  const metrics = base.status === 'ready' ? base.metrics : null;
  const accounts = metrics ? metaAccountsToRead(metrics, portfolios) : [];
  const reads = useQueries({
    queries: accounts.map((accountId) => ({
      queryKey: metaAccountReadKey(
        brandId,
        accountId,
        metrics?.window.since ?? '',
        metrics?.window.until ?? '',
      ),
      queryFn: () =>
        fetchPaidAccountOverview({
          brandId,
          adAccountId: accountId,
          platform: 'meta',
          range: {
            preset: 'custom',
            since: metrics?.window.since ?? '',
            until: metrics?.window.until ?? '',
          },
        }),
      enabled: metrics != null,
      staleTime: FIVE_MINUTES,
      retry: false,
    })),
  });
  return overviewMetricsState(base, accounts, reads, metaKindOf(portfolios));
}
