'use client';

import type { TemplateForgeBundle, TemplateSourceSummary } from '@continuum/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { FORGE_STALE_MS, forgeQueryKeys } from '@/components/forge/queryKeys';
import { fetchTemplateForgeBundle, fetchTemplateRun } from '@/lib/library/templateSources';
import { subscribeToRowBroadcasts } from '@/lib/supabase/realtime';

const PARKED = new Set(['needs_input', 'failed', 'draft_ready', 'review_ready']);

export function bundlePollInterval(
  bundle: TemplateForgeBundle | null | undefined,
  pushed: boolean,
) {
  if (bundle?.activation?.state === 'published') return false;
  // Bundle children can advance elsewhere without a broadcast for the mirrored run.
  if (
    pushed &&
    bundle &&
    !bundle.activation &&
    bundle.children.every((child) => PARKED.has(child.state))
  )
    return 60_000;
  return 5_000;
}

function stalePin(error: Error | null) {
  return error && 'code' in error && error.code === 'template_source_version_stale';
}

/** The run and its bundle share a pin, a realtime subscription and one invalidation. */
export function useForgeRun(
  brandId: string,
  assetId: string | null,
  source?: Pick<TemplateSourceSummary, 'versionId' | 'forgeRunId'>,
  multiDelivery = false,
) {
  const [pushed, setPushed] = useState(false);
  const queryClient = useQueryClient();
  const versionId = source?.versionId;
  const runId = source?.forgeRunId;
  const runKey = useMemo(
    () => forgeQueryKeys.run(brandId, assetId ?? 'none', versionId, runId),
    [assetId, brandId, versionId, runId],
  );
  const runQuery = useQuery({
    queryKey: runKey,
    queryFn: ({ signal }) => fetchTemplateRun(brandId, assetId!, source, signal),
    enabled: Boolean(assetId),
    staleTime: FORGE_STALE_MS.active,
    refetchInterval: ({ state }) => {
      if (!pushed || state.error) return 30_000;
      return state.data === null || state.data?.done ? 300_000 : 120_000;
    },
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    retry: false,
  });
  const bundleQuery = useQuery({
    queryKey: [...runKey, 'bundle'],
    queryFn: ({ signal }) => fetchTemplateForgeBundle(brandId, assetId!, source, signal),
    enabled: Boolean(assetId && runId && multiDelivery),
    refetchInterval: ({ state }) => bundlePollInterval(state.data, pushed && !state.error),
    retry: false,
  });
  const refresh = useCallback(async () => {
    if (!assetId) return;
    // Invalidation alone joins an unfinished first read, which may predate the write.
    await queryClient.cancelQueries({ queryKey: runKey });
    await queryClient.invalidateQueries({ queryKey: runKey });
  }, [assetId, queryClient, runKey]);

  const moved = stalePin(runQuery.error) || stalePin(bundleQuery.error);
  // A collaborator moved the head. Let the gallery supply the current pin before using new data.
  useEffect(() => {
    if (moved || (versionId && runQuery.data && runQuery.data.run_id !== runId)) {
      void queryClient.invalidateQueries(
        { queryKey: forgeQueryKeys.templateSources(brandId), exact: true },
        { cancelRefetch: false },
      );
    }
  }, [
    brandId,
    queryClient,
    runId,
    runQuery.data,
    runQuery.errorUpdatedAt,
    bundleQuery.errorUpdatedAt,
    moved,
    versionId,
  ]);

  useEffect(() => {
    if (!assetId) return;
    let pending: ReturnType<typeof setTimeout> | undefined;
    // The brand's topic; this asset's runs are picked out below. INSERT and UPDATE only: the
    // one DELETE is the cascade from a removed template source, and the trigger sends none.
    const unsubscribe = subscribeToRowBroadcasts({
      topic: `template_source_runs:${brandId}`,
      bindings: (['INSERT', 'UPDATE'] as const).map((event) => ({
        event,
        onRow: (row) => {
          // Notifications are hints, not authoritative snapshots. This also prevents an
          // older source run's late event from replacing the current run after a rebind.
          if (row.asset_id !== assetId || row.brand_id !== brandId || pending) return;
          pending = setTimeout(() => {
            pending = undefined;
            void refresh();
          }, 150);
        },
      })),
      onSubscribed: () =>
        queryClient.invalidateQueries({ queryKey: runKey }, { cancelRefetch: false }),
      onStatus: (status) => setPushed(status === 'SUBSCRIBED'),
    });

    return () => {
      clearTimeout(pending);
      setPushed(false);
      unsubscribe();
    };
  }, [assetId, brandId, queryClient, refresh, runKey]);

  return {
    run: assetId && !moved ? (runQuery.data ?? null) : null,
    bundle: multiDelivery && !moved ? (bundleQuery.data ?? null) : null,
    pushed,
    loading: runQuery.isFetching,
    refresh,
  };
}
