'use client';

// <OfflineSalesUpload brandId> — the offline-sales standard (F37): a CSV of date, channel, leads or
// conversations, appointments, sales and revenue. The file is parsed in the browser with the same
// contract parser the Backend stores with (parseOfflineSalesCsv), so the person sees which lines
// will be rejected before anything is sent; the Backend's answer is shown line by line.

import { parseOfflineSalesCsv } from '@continuum/contracts';
import { Upload } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { useUploadOfflineSales } from './api';
import { useFunnelCopy } from './copy';

const MAX_BYTES = 2_000_000;
const REJECTIONS_SHOWN = 5;

export function OfflineSalesUpload({
  brandId,
  defaultCurrency = 'MXN',
  onUploaded,
  className,
}: {
  brandId: string;
  defaultCurrency?: string;
  onUploaded?: () => void;
  className?: string;
}) {
  const copy = useFunnelCopy();
  const fileId = useId();
  const currencyId = useId();
  const upload = useUploadOfflineSales(brandId);
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const [currency, setCurrency] = useState(defaultCurrency);
  const preview = useMemo(
    () => (file ? parseOfflineSalesCsv(file.text, currency.toUpperCase()) : null),
    [file, currency],
  );

  return (
    <div className={cn('flex flex-col gap-3', className)} data-testid="offline-sales-upload">
      <div className="flex flex-col gap-0.5">
        <p className="text-sm font-medium text-foreground">{copy.uploadTitle}</p>
        <p className="text-xs text-muted-foreground">{copy.uploadHelp}</p>
        <p className="text-xs text-muted-foreground">{copy.columns}</p>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <Label htmlFor={fileId}>{copy.chooseFile}</Label>
          <Input
            id={fileId}
            type="file"
            accept=".csv,text/csv,text/plain"
            onChange={async (event) => {
              const picked = event.target.files?.[0];
              upload.reset();
              if (!picked || picked.size > MAX_BYTES) return setFile(null);
              setFile({ name: picked.name, text: await picked.text() });
            }}
          />
        </div>
        <div className="flex w-24 flex-col gap-1">
          <Label htmlFor={currencyId}>{copy.currency}</Label>
          <Input
            id={currencyId}
            value={currency}
            maxLength={3}
            onChange={(event) => setCurrency(event.target.value.toUpperCase())}
          />
        </div>
      </div>

      {preview ? (
        <div className="flex flex-col gap-1 text-xs" data-testid="offline-sales-preview">
          {preview.fatal ? (
            <p className="text-destructive">
              {copy.fatal}: {preview.fatal}
            </p>
          ) : (
            <p className="text-muted-foreground">
              {copy.preview(preview.rows.length, preview.rejected.length)}
            </p>
          )}
          {preview.rejected.slice(0, REJECTIONS_SHOWN).map((r) => (
            <p key={r.line} className="text-amber-800 dark:text-amber-300">
              {copy.rejectedLine(r.line, r.reason)}
            </p>
          ))}
        </div>
      ) : null}

      <div className="flex items-center gap-3">
        <Button
          size="sm"
          variant="cta"
          disabled={
            !file ||
            !preview ||
            Boolean(preview.fatal) ||
            preview.rows.length === 0 ||
            upload.isPending ||
            currency.length !== 3
          }
          onClick={() =>
            file &&
            upload.mutate(
              { filename: file.name, csv: file.text, defaultCurrency: currency },
              { onSuccess: () => onUploaded?.() },
            )
          }
        >
          <Upload aria-hidden="true" />
          {upload.isPending ? copy.uploading : copy.upload}
        </Button>
        {upload.isSuccess ? (
          <p
            className="text-xs text-emerald-700 dark:text-emerald-300"
            role="status"
            data-testid="offline-sales-done"
          >
            {copy.done(
              upload.data.accepted,
              upload.data.replaced,
              upload.data.from,
              upload.data.to,
            )}
          </p>
        ) : null}
        {upload.isError ? <p className="text-xs text-destructive">{copy.failed}</p> : null}
      </div>
    </div>
  );
}
