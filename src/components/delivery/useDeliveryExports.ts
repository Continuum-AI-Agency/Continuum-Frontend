'use client';

import type {
  DeliveryCapabilities,
  DeliveryRefusal,
  DeliverySpec,
  Export,
} from '@continuum/contracts';
import { useQueries, useQuery } from '@tanstack/react-query';
import { useTranslations as useUiTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useToastContext } from '@/components/ui/ToastProvider';
import { useUiErrorMessage } from '@/i18n/errors';
import { ApiError } from '@/lib/api/errors';
import { saveSignedUrl } from '@/lib/library/assetDownload';
import { apiRendersApi, type ExportTarget } from '@/StudioCanvas/nodes/api-render/apiRendersApi';

// One "Download as…" control's state: the presets (cached per session), the exports of its
// target, each polled until it is ready or failed, and the download that follows. A ready export
// (the server's dedupe hit) downloads at once; one still processing downloads when it lands.

export type ExportChoice = { presetId: string } | { spec: DeliverySpec };

/** How often an export still processing is read again. */
export const EXPORT_POLL_MS = 2_000;

export const deliveryQueryKeys = {
  capabilities: ['delivery', 'capabilities'] as const,
  jobExports: (brandId: string, jobId: string, outputId: string) =>
    ['delivery', brandId, 'job-exports', jobId, outputId] as const,
  export: (brandId: string, exportId: string) => ['delivery', brandId, 'export', exportId] as const,
  provenance: (brandId: string, exportId: string) =>
    ['delivery', brandId, 'provenance', exportId] as const,
};

/** The presets and custom-form choices; they change only when micro-render is redeployed. */
export function useDeliveryCapabilities(enabled: boolean) {
  return useQuery<DeliveryCapabilities>({
    queryKey: deliveryQueryKeys.capabilities,
    queryFn: () => apiRendersApi.deliveryCapabilities(),
    enabled,
    staleTime: 30 * 60_000,
    retry: false,
  });
}

/** A 422 `spec_refused` from either export POST: what the renderer refused, and at which field. */
export function refusalOf(error: unknown): DeliveryRefusal | null {
  if (!(error instanceof ApiError) || error.status !== 422) return null;
  const payload = error.payload ?? {};
  if (payload.error !== 'spec_refused' || typeof payload.refused !== 'string') return null;
  return {
    refused: payload.refused,
    at: typeof payload.at === 'string' ? payload.at : null,
    ...(typeof payload.detail === 'string' ? { detail: payload.detail } : {}),
  };
}

const keyOf = (target: ExportTarget | null) =>
  !target
    ? ''
    : target.kind === 'job'
      ? `job:${target.jobId}:${target.outputId}`
      : `version:${target.assetId}:${target.versionId}`;

const upsert = (rows: Export[], row: Export) =>
  rows.some((candidate) => candidate.id === row.id)
    ? rows.map((candidate) => (candidate.id === row.id ? row : candidate))
    : [row, ...rows];

export function useDeliveryExports(target: ExportTarget | null) {
  const translateUi = useUiTranslations('library');
  const uiErrorText = useUiErrorMessage();
  const toast = useToastContext();
  const brandId = target?.brandId ?? '';
  const key = keyOf(target);

  // Nothing is read until the menu first opens: a render detail or an asset only shown costs no
  // request.
  const [opened, setOpened] = useState(false);
  const capabilities = useDeliveryCapabilities(opened && target !== null);
  const listed = useQuery({
    queryKey:
      target?.kind === 'job'
        ? deliveryQueryKeys.jobExports(brandId, target.jobId, target.outputId)
        : ['delivery', 'no-list'],
    queryFn: () =>
      target?.kind === 'job'
        ? apiRendersApi.listJobExports(brandId, target.jobId, target.outputId)
        : { exports: [] },
    enabled: opened && target?.kind === 'job',
    retry: false,
  });

  const [rowsByTarget, setRowsByTarget] = useState<Record<string, Export[]>>({});
  const rows = rowsByTarget[key] ?? [];
  const setRows = useCallback(
    (update: (rows: Export[]) => Export[]) =>
      setRowsByTarget((all) => ({ ...all, [key]: update(all[key] ?? []) })),
    [key],
  );
  useEffect(() => {
    const known = listed.data?.exports;
    if (!known?.length) return;
    // Listed oldest first; the rows read newest first, under anything asked for here.
    setRows((current) => [
      ...current,
      ...[...known].reverse().filter((row) => !current.some((mine) => mine.id === row.id)),
    ]);
  }, [listed.data, setRows]);

  const [requesting, setRequesting] = useState(false);
  const [refusal, setRefusal] = useState<DeliveryRefusal | null>(null);
  const [customOpen, setCustomOpen] = useState(false);
  const [provenanceId, setProvenanceId] = useState<string | null>(null);
  // Exports asked for here that download themselves once ready.
  const awaited = useRef(new Set<string>());

  const failed = useCallback(
    (error: unknown) =>
      toast?.show({
        title: translateUi('deliveryExportFailed'),
        description: uiErrorText(error),
        variant: 'error',
      }),
    [toast, translateUi, uiErrorText],
  );

  const download = useCallback(
    async (row: Export) => {
      try {
        const read = await apiRendersApi.readExport(brandId, row.id);
        setRows((current) => upsert(current, read.export));
        if (read.downloadUrl) saveSignedUrl(read.downloadUrl, read.export.fileName);
      } catch (error) {
        failed(error);
      }
    },
    [brandId, failed, setRows],
  );

  const request = useCallback(
    async (choice: ExportChoice): Promise<boolean> => {
      if (!target || requesting) return false;
      setRequesting(true);
      setRefusal(null);
      try {
        const { export: made } = await apiRendersApi.requestExport(target, choice);
        setRows((current) => upsert(current, made));
        if (made.state === 'ready') await download(made);
        else if (made.state === 'processing') awaited.current.add(made.id);
        return true;
      } catch (error) {
        const refused = refusalOf(error);
        // A custom spec's refusal is shown on its field; anything else is a toast.
        if (refused && 'spec' in choice) setRefusal(refused);
        else failed(error);
        return false;
      } finally {
        setRequesting(false);
      }
    },
    [target, requesting, download, failed, setRows],
  );

  const processing = rows.filter((row) => row.state === 'processing');
  const polled = useQueries({
    queries: processing.map((row) => ({
      queryKey: deliveryQueryKeys.export(brandId, row.id),
      queryFn: () => apiRendersApi.readExport(brandId, row.id),
      refetchInterval: EXPORT_POLL_MS,
      retry: 2,
    })),
  });
  const settled = polled.flatMap((result) =>
    result.data && result.data.export.state !== 'processing' ? [result.data] : [],
  );
  const settledKey = settled.map((read) => `${read.export.id}:${read.export.state}`).join(',');
  // biome-ignore lint/correctness/useExhaustiveDependencies: settledKey names exactly what changed in settled.
  useEffect(() => {
    for (const read of settled) {
      setRows((current) => upsert(current, read.export));
      if (!awaited.current.delete(read.export.id)) continue;
      if (read.export.state === 'ready' && read.downloadUrl)
        saveSignedUrl(read.downloadUrl, read.export.fileName);
      else if (read.export.state === 'failed')
        toast?.show({
          title: translateUi('deliveryExportFailed'),
          description: read.export.error?.message,
          variant: 'error',
        });
    }
  }, [settledKey]);

  return {
    target,
    /** Opens the reads: called when a menu opens. */
    load: useCallback(() => setOpened(true), []),
    capabilities,
    rows,
    requesting,
    request,
    download,
    retry: (row: Export) =>
      request(row.presetId ? { presetId: row.presetId } : { spec: row.spec }),
    refusal,
    clearRefusal: useCallback(() => setRefusal(null), []),
    customOpen,
    setCustomOpen,
    provenanceId,
    setProvenanceId,
  };
}

export type DeliveryExports = ReturnType<typeof useDeliveryExports>;
