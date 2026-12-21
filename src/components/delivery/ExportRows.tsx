'use client';

import type { DeliveryPreset, Export } from '@continuum/contracts';
import { Download, FileSearch, Loader2, RotateCcw } from 'lucide-react';
import { useLocale as useUiLocale, useTranslations as useUiTranslations } from 'next-intl';
import { Pill } from '@/components/kibo-ui/pill';
import { formatBytes } from '@/components/library/detail/assetFileMeta';
import { Button } from '@/components/ui/button';
import type { UiLocale } from '@/i18n/config';
import { cn } from '@/lib/utils';
import { CustomExportDialog } from './CustomExportDialog';
import { ExportProvenanceDialog } from './ProvenanceFacts';
import type { DeliveryExports } from './useDeliveryExports';

// The exports of one render output or Library version, newest first: each with its state while
// the renderer makes it, then its download and provenance. Also hosts the two dialogs the menu
// opens (Custom…, Provenance), so whichever surface shows the rows shows those too.

export function exportLabel(
  row: Pick<Export, 'presetId' | 'ext'>,
  presets: readonly DeliveryPreset[] | undefined,
  custom: (ext: string) => string,
): string {
  return (
    presets?.find((preset) => preset.id === row.presetId)?.label ?? custom(row.ext.toUpperCase())
  );
}

export function ExportRows({
  exports,
  className,
}: {
  exports: DeliveryExports;
  className?: string;
}) {
  const translateUi = useUiTranslations('library');
  const locale = useUiLocale() as UiLocale;
  const presets = exports.capabilities.data?.presets;
  const brandId = exports.target?.brandId ?? '';

  return (
    <>
      {exports.rows.length ? (
        <ul
          aria-label={translateUi('deliveryExports')}
          className={cn('m-0 flex list-none flex-col gap-1.5 p-0 text-xs', className)}
        >
          {exports.rows.map((row) => (
            <li
              key={row.id}
              data-testid={`export-row-${row.id}`}
              data-state={row.state}
              className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1"
            >
              <span className="min-w-0 truncate font-medium" title={row.fileName}>
                {exportLabel(row, presets, (ext) => translateUi('deliveryCustomLabel', { ext }))}
              </span>
              {row.state === 'processing' ? (
                <Pill variant="muted">
                  <Loader2 className="size-3 animate-spin" aria-hidden />
                  {translateUi('deliveryStateProcessing')}
                </Pill>
              ) : row.state === 'ready' ? (
                <Pill variant="muted">
                  {translateUi('deliveryStateReady')}
                  {row.sizeBytes === null ? '' : ` · ${formatBytes(row.sizeBytes, locale)}`}
                </Pill>
              ) : (
                <span role="alert" className="text-destructive" title={row.error?.code}>
                  {translateUi('deliveryStateFailed')}
                  {row.error ? `: ${row.error.message}` : ''}
                </span>
              )}
              <span className="ml-auto flex items-center gap-2">
                {row.state === 'ready' ? (
                  <>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-auto gap-1 px-0 py-0 text-xs text-primary"
                      onClick={() => void exports.download(row)}
                    >
                      <Download className="size-3" aria-hidden /> {translateUi('deliveryDownload')}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-auto gap-1 px-0 py-0 text-xs text-primary"
                      onClick={() => exports.setProvenanceId(row.id)}
                    >
                      <FileSearch className="size-3" aria-hidden />{' '}
                      {translateUi('deliveryProvenance')}
                    </Button>
                  </>
                ) : row.state === 'failed' ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={exports.requesting}
                    className="h-auto gap-1 px-0 py-0 text-xs text-primary"
                    onClick={() => void exports.retry(row)}
                  >
                    <RotateCcw className="size-3" aria-hidden /> {translateUi('deliveryRetry')}
                  </Button>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      <CustomExportDialog exports={exports} />
      <ExportProvenanceDialog
        brandId={brandId}
        exportId={exports.provenanceId}
        onClose={() => exports.setProvenanceId(null)}
      />
    </>
  );
}
