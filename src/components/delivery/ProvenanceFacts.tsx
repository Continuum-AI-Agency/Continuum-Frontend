'use client';

import type { ProvenanceSidecar } from '@continuum/contracts';
import { useQuery } from '@tanstack/react-query';
import { FileJson, Loader2 } from 'lucide-react';
import { useTranslations as useUiTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { apiRendersApi } from '@/StudioCanvas/nodes/api-render/apiRendersApi';
import { deliveryQueryKeys } from './useDeliveryExports';

// What made a file, from its `continuum.provenance/1` sidecar: the template and the exact
// version and commit it rendered from, how it was pinned, the renderer, the delivery spec and the
// file's generation. The same facts answer an export's Provenance and "Identify a file".

const short = (value: string | null | undefined, length = 12) =>
  value ? (value.length > length ? value.slice(0, length) : value) : null;

/** Saves the sidecar exactly as the Backend issued it, beside the file it describes. */
export function saveProvenanceJson(sidecar: ProvenanceSidecar): void {
  const url = URL.createObjectURL(
    new Blob([`${JSON.stringify(sidecar, null, 2)}\n`], { type: 'application/json' }),
  );
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${sidecar.file.fileName}.provenance.json`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function ProvenanceFacts({ sidecar }: { sidecar: ProvenanceSidecar }) {
  const translateUi = useUiTranslations('library');
  const { file, template, renderer } = sidecar;
  const facts: [string, string | null, string?][] = [
    [translateUi('deliveryFile'), file.fileName],
    [translateUi('deliverySha256'), short(file.sha256), file.sha256 ?? undefined],
    [translateUi('provenanceTemplate'), template?.name ?? template?.key ?? null],
    [
      translateUi('deliveryTemplateVersion'),
      short(template?.versionSha256),
      template?.versionSha256 ?? undefined,
    ],
    [translateUi('deliveryCommit'), short(template?.commitSha), template?.commitSha ?? undefined],
    [translateUi('deliveryPinState'), template?.pinState ?? null],
    [
      translateUi('deliveryRenderer'),
      renderer ? [renderer.name, short(renderer.version)].filter(Boolean).join(' · ') : null,
      renderer?.version ?? undefined,
    ],
    [
      translateUi('deliverySpec'),
      file.presetId ?? short(file.specHash),
      file.specHash ?? undefined,
    ],
    [
      translateUi('deliveryGeneration'),
      file.generation
        ? translateUi('deliveryGenerationValue', { generation: file.generation })
        : null,
    ],
    [
      translateUi('deliverySourceVersion'),
      sidecar.source.versionNumber === null
        ? null
        : translateUi('deliveryVersionNumber', { number: sidecar.source.versionNumber }),
    ],
  ];

  return (
    <dl
      data-testid="provenance-facts"
      className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs"
    >
      {facts.map(([label, value, title]) => (
        <div key={label} className="contents">
          <dt className="text-muted-foreground">{label}</dt>
          <dd
            className="m-0 min-w-0 truncate font-mono text-foreground tabular-nums"
            title={title ?? value ?? undefined}
          >
            {value ?? '—'}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function DownloadProvenanceButton({ sidecar }: { sidecar: ProvenanceSidecar }) {
  const translateUi = useUiTranslations('library');
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      className="gap-1.5 self-start"
      onClick={() => saveProvenanceJson(sidecar)}
    >
      <FileJson className="size-3.5" aria-hidden /> {translateUi('deliveryDownloadProvenance')}
    </Button>
  );
}

/** An export's provenance, read from its sidecar route when the dialog opens. */
export function ExportProvenanceDialog({
  brandId,
  exportId,
  onClose,
}: {
  brandId: string;
  exportId: string | null;
  onClose: () => void;
}) {
  const translateUi = useUiTranslations('library');
  const { data, isError } = useQuery({
    queryKey: deliveryQueryKeys.provenance(brandId, exportId ?? ''),
    queryFn: () => apiRendersApi.exportProvenance(brandId, exportId as string),
    enabled: exportId !== null,
    retry: false,
  });

  return (
    <Dialog open={exportId !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogTitle>{translateUi('deliveryProvenance')}</DialogTitle>
        <DialogDescription>{translateUi('deliveryProvenanceDescription')}</DialogDescription>
        {data ? (
          <>
            <ProvenanceFacts sidecar={data} />
            <DownloadProvenanceButton sidecar={data} />
          </>
        ) : isError ? (
          <p role="alert" className="m-0 text-xs text-destructive">
            {translateUi('deliveryProvenanceUnavailable')}
          </p>
        ) : (
          <Loader2 className="size-4 animate-spin text-muted-foreground" aria-hidden />
        )}
      </DialogContent>
    </Dialog>
  );
}
