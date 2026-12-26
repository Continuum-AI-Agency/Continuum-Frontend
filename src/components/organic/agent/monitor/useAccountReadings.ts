import { type OrganicMetricPlatform, organicMetricPlatformSchema } from '@continuum/contracts';
import { type UseQueryResult, useQueries } from '@tanstack/react-query';
import { useMemo } from 'react';
import { fetchOrganicAnalytics } from '@/lib/api/organicAnalytics.client';
import { consumePrefetched } from '@/lib/prefetch/organic-metrics-cache';
import type { OrganicMetricsResponse } from '@/lib/schemas/organicMetrics';
import type { AccountReading } from './monitorModel';

const STALE_TIME_MS = 15 * 60_000;
const GC_TIME_MS = 30 * 60_000;
const POSTS_LIMIT = 25;

const SCOPES = ['kpis', 'posts'] as const;
type Scope = (typeof SCOPES)[number];
const PRESET = { kpis: 'last_7d', posts: 'last_30d' } as const;

const summarizeResults = (results: UseQueryResult<OrganicMetricsResponse>[]) =>
  results.map(({ data, isError, isFetching, refetch }) => ({ data, isError, isFetching, refetch }));

/** X charges the brand for every read, so nothing here may start one on its own. */
const isReadable = (platform: OrganicMetricPlatform) => platform !== 'x';

// Collapsed monitors can join an existing Metrics request but never initiate one.
export function useAccountReadings(input: {
  brandId: string;
  accounts: Record<string, string>;
  active: boolean;
  wants: Record<Scope, boolean>;
}) {
  const { brandId, active, wants } = input;
  const { accounts, skippedPlatforms, reads } = useMemo(() => {
    const chosen = Object.entries(input.accounts).flatMap(([key, accountId]) => {
      const platform = organicMetricPlatformSchema.safeParse(key);
      return platform.success && accountId ? [{ platform: platform.data, accountId }] : [];
    });
    const readable = chosen.filter(({ platform }) => isReadable(platform));
    return {
      accounts: readable,
      skippedPlatforms: chosen
        .filter(({ platform }) => !isReadable(platform))
        .map(({ platform }) => platform),
      reads: readable.flatMap((account) => SCOPES.map((scope) => ({ account, scope }))),
    };
  }, [input.accounts]);
  const results = useQueries({
    queries: reads.map(({ account: { platform, accountId }, scope }) => {
      const preset = PRESET[scope];
      const warm = wants[scope] && consumePrefetched(brandId, accountId, platform, preset, scope);
      return {
        queryKey: ['organic-monitor', scope, brandId, platform, accountId] as const,
        queryFn: ({ signal }: { signal: AbortSignal }) =>
          warm ||
          fetchOrganicAnalytics(
            {
              brandId,
              integrationAccountId: accountId,
              platform,
              range: { preset },
              scope,
              ...(scope === 'posts' ? { postsLimit: POSTS_LIMIT } : {}),
            },
            { signal },
          ),
        enabled: wants[scope] && (active || !!warm),
        staleTime: STALE_TIME_MS,
        gcTime: GC_TIME_MS,
        retry: false,
        refetchOnWindowFocus: false,
      };
    }),
    combine: summarizeResults,
  });

  // `results` keeps its identity until an answer changes, so the readings do too and the checks
  // built on them do not run again for every keystroke in the composer.
  const readings = useMemo(
    () =>
      accounts.map((account): AccountReading => {
        const dataOf = (scope: Scope) =>
          results[reads.findIndex((read) => read.account === account && read.scope === scope)]
            ?.data;
        return { ...account, kpis: dataOf('kpis'), posts: dataOf('posts') };
      }),
    [accounts, reads, results],
  );
  const wanted = reads.flatMap(({ account, scope }, index) => {
    const result = results[index];
    return result && wants[scope] ? [{ platform: account.platform, result }] : [];
  });
  const failed = wanted.filter(({ result }) => result.isError && !result.isFetching);

  return {
    readings,
    isReading: wanted.some(({ result }) => result.isFetching),
    failedPlatforms: [...new Set(failed.map(({ platform }) => platform))],
    skippedPlatforms,
    retry: () => {
      for (const { result } of failed) void result.refetch();
    },
  };
}
