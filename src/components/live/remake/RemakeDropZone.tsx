'use client';

// The drop zone of the remake gesture: drag a public Instagram post or reel link onto it (or paste
// it) and the cost dialog opens on it. A drop only extracts the link the browser carries; what the
// link is (a public post, a reel, anything else) is decided by the Backend's read. The paste field is
// the keyboard path to the same gesture. The same dialog takes a Library item (`openLibraryItem`).

import { Link2 } from 'lucide-react';
import { type DragEvent, type FormEvent, useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import type { RemakeSource } from './api';
import { useRemakeCopy } from './copy';
import { RemakeDialog } from './RemakeDialog';

const URL_IN_TEXT = /https?:\/\/[^\s<>"']+/i;

/** The first link a drop carries: a dragged link (uri-list) or text that holds one. */
export function linkFromDrop(transfer: Pick<DataTransfer, 'getData'>): string | null {
  const list = transfer.getData('text/uri-list');
  const fromList = list
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line !== '' && !line.startsWith('#'));
  const candidate = fromList ?? transfer.getData('text/plain');
  return candidate.match(URL_IN_TEXT)?.[0] ?? null;
}

export function RemakeDropZone({
  brandId,
  className,
  libraryAssetId,
}: {
  brandId: string;
  className?: string;
  /** A Library item to remake instead of a link (set by the Library's own action). */
  libraryAssetId?: string;
}) {
  const copy = useRemakeCopy();
  const inputId = useId();
  const [over, setOver] = useState(false);
  const [pasted, setPasted] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [source, setSource] = useState<RemakeSource | null>(
    libraryAssetId ? { libraryAssetId } : null,
  );
  const [open, setOpen] = useState(Boolean(libraryAssetId));

  const openOn = (next: RemakeSource) => {
    setError(null);
    setSource(next);
    setOpen(true);
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setOver(false);
    const link = linkFromDrop(event.dataTransfer);
    if (link) openOn({ url: link });
    else setError(copy.notALink);
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const link = pasted.match(URL_IN_TEXT)?.[0];
    if (link) {
      openOn({ url: link });
      setPasted('');
    } else setError(copy.notALink);
  };

  return (
    <>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: a drop target; the paste form below is its keyboard path */}
      <div
        className={cn(
          'grid gap-3 rounded-xl border border-dashed p-4 transition-colors',
          over ? 'border-primary bg-primary/5' : 'border-border bg-muted/20',
          className,
        )}
        data-over={over}
        data-testid="remake-dropzone"
        onDragLeave={() => setOver(false)}
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDrop={onDrop}
      >
        <div className="flex items-start gap-3">
          <Link2 aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
          <div className="min-w-0">
            <p className="text-sm font-medium">{over ? copy.dropActive : copy.dropTitle}</p>
            <p className="text-sm text-muted-foreground">{copy.dropHint}</p>
          </div>
        </div>
        <form className="flex flex-col gap-2 sm:flex-row" onSubmit={onSubmit}>
          <label className="sr-only" htmlFor={inputId}>
            {copy.inputLabel}
          </label>
          <Input
            id={inputId}
            inputMode="url"
            onChange={(event) => setPasted(event.target.value)}
            placeholder={copy.inputPlaceholder}
            value={pasted}
          />
          <Button disabled={pasted.trim() === ''} type="submit">
            {copy.submit}
          </Button>
        </form>
        {error ? (
          <p className="text-sm text-destructive" data-testid="remake-dropzone-error" role="alert">
            {error}
          </p>
        ) : null}
      </div>
      <RemakeDialog brandId={brandId} onOpenChange={setOpen} open={open} source={source} />
    </>
  );
}
