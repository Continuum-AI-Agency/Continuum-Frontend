'use client';

import { useTranslations as useUiTranslations } from 'next-intl';
import { useId, useRef } from 'react';
import { ArrowUpToLine, Spinner } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

// A render refused for faces the render engine lacks, and the two ways past it (cq B61, owner
// option 3, 2026-12-29 mockup «fuente faltante» B): upload the faces, so the render uses exactly the
// template's type, or tick that a replacement is fine for this render (`acceptMissingFonts`, signed
// into the render's token and recorded on its job). Nothing is pre-ticked: a substituted face
// rendered silently is the 2026-09-15 failure. Any brand member may take either way (owner, 12-30).

export function MissingFontsChoices({
  missing,
  accepted,
  onAcceptedChange,
  onUpload,
  uploading = false,
  disabled = false,
  compact = false,
  className,
}: {
  /** The faces nobody holds, verbatim: a face's name is never translated. */
  missing: readonly string[];
  accepted: boolean;
  onAcceptedChange: (accepted: boolean) => void;
  onUpload: (files: File[]) => void | Promise<void>;
  uploading?: boolean;
  disabled?: boolean;
  /** The canvas node's narrow column: smaller type, same two choices. */
  compact?: boolean;
  className?: string;
}) {
  const translateUi = useUiTranslations('forge');
  const fileInput = useRef<HTMLInputElement>(null);
  const acceptId = useId();
  const count = missing.length;

  return (
    <section
      aria-label={translateUi('missingFontsTitle', { count })}
      className={cn('flex flex-col gap-2', compact ? 'text-2xs' : 'text-xs', className)}
    >
      <div className="flex flex-col gap-0.5">
        <h3 className={cn('font-semibold text-foreground', compact ? 'text-xs' : 'text-sm')}>
          {count > 0
            ? translateUi('missingFontsTitle', { count })
            : translateUi('missingFontsUnnamedTitle')}
        </h3>
        {count > 0 ? <p className="text-muted-foreground">{missing.join(', ')}</p> : null}
      </div>

      <div className="flex flex-col gap-1.5 rounded-md border border-border bg-card p-2.5">
        <p className="font-semibold text-foreground">{translateUi('missingFontsUploadTitle')}</p>
        <p className="text-muted-foreground">{translateUi('missingFontsUploadBody')}</p>
        <Button
          type="button"
          size="xs"
          className="w-fit gap-1"
          disabled={disabled || uploading}
          onClick={() => fileInput.current?.click()}
        >
          {uploading ? (
            <Spinner className="size-3 animate-spin" aria-hidden />
          ) : (
            <ArrowUpToLine className="size-3" aria-hidden />
          )}
          {translateUi('missingFontsUploadButton')}
        </Button>
        <input
          ref={fileInput}
          type="file"
          multiple
          accept=".ttf,.otf"
          className="sr-only"
          tabIndex={-1}
          aria-label={translateUi('font_files_5870d625')}
          onChange={(event) => {
            const files = Array.from(event.target.files ?? []);
            event.target.value = '';
            if (files.length) void onUpload(files);
          }}
        />
      </div>

      <div className="flex flex-col gap-1.5 rounded-md border border-border bg-card p-2.5">
        <p className="font-semibold text-foreground">
          {translateUi('missingFontsReplacementTitle')}
        </p>
        <p className="text-muted-foreground">{translateUi('missingFontsReplacementBody')}</p>
        <div className="flex items-start gap-2">
          <Checkbox
            id={acceptId}
            checked={accepted}
            disabled={disabled}
            onCheckedChange={(on) => onAcceptedChange(on === true)}
          />
          <Label htmlFor={acceptId} className={cn('font-normal', compact ? 'text-2xs' : 'text-xs')}>
            {translateUi('missingFontsAccept')}
          </Label>
        </div>
      </div>
    </section>
  );
}
