'use client';

import type { FileBySha256Response } from '@continuum/contracts';
import { FileSearch, Loader2 } from 'lucide-react';
import { useTranslations as useUiTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { useUiErrorMessage } from '@/i18n/errors';
import { sha256OfBlob } from '@/lib/delivery/sha256';
import { cn } from '@/lib/utils';
import { apiRendersApi } from '@/StudioCanvas/nodes/api-render/apiRendersApi';
import { DownloadProvenanceButton, ProvenanceFacts } from './ProvenanceFacts';

// "Identify a file": drop any file and see which template, version and render made it. The file
// is hashed here, in the browser, and only its sha256 goes to the Backend (by-sha256), so nothing
// is uploaded. An export answers as an export, a Library original as its version, else unknown.

type Phase =
  | { kind: 'idle' }
  | { kind: 'hashing'; fileName: string; progress: number }
  | { kind: 'looking'; fileName: string; sha256: string }
  | { kind: 'done'; fileName: string; sha256: string; answer: FileBySha256Response }
  | { kind: 'error'; message: string };

export function IdentifyFileDialog({ brandId }: { brandId: string }) {
  const translateUi = useUiTranslations('library');
  const uiErrorText = useUiErrorMessage();
  const inputId = useId();
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  const [dragging, setDragging] = useState(false);
  const running = useRef<AbortController | null>(null);
  useEffect(() => () => running.current?.abort(), []);

  const identify = async (file: File) => {
    running.current?.abort();
    const controller = new AbortController();
    running.current = controller;
    try {
      setPhase({ kind: 'hashing', fileName: file.name, progress: 0 });
      const sha256 = await sha256OfBlob(file, {
        signal: controller.signal,
        onProgress: (progress) => setPhase({ kind: 'hashing', fileName: file.name, progress }),
      });
      setPhase({ kind: 'looking', fileName: file.name, sha256 });
      const answer = await apiRendersApi.fileBySha256(brandId, sha256);
      if (!controller.signal.aborted)
        setPhase({ kind: 'done', fileName: file.name, sha256, answer });
    } catch (error) {
      if (!controller.signal.aborted) setPhase({ kind: 'error', message: uiErrorText(error) });
    }
  };

  return (
    <Dialog
      onOpenChange={(open) => {
        if (open) return;
        running.current?.abort();
        setPhase({ kind: 'idle' });
      }}
    >
      <DialogTrigger
        render={
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="library-identify-file"
            title={translateUi('deliveryIdentifyHint')}
          >
            <FileSearch className="size-4" />
            <span className="hidden sm:inline">{translateUi('deliveryIdentify')}</span>
          </Button>
        }
      />
      <DialogContent className="sm:max-w-md">
        <DialogTitle>{translateUi('deliveryIdentifyTitle')}</DialogTitle>
        <DialogDescription>{translateUi('deliveryIdentifyDescription')}</DialogDescription>
        <label
          htmlFor={inputId}
          data-testid="identify-drop"
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            const file = event.dataTransfer.files[0];
            if (file) void identify(file);
          }}
          className={cn(
            'flex cursor-pointer flex-col items-center gap-1 rounded-md border border-dashed border-border p-6 text-center text-xs text-muted-foreground hover:bg-muted/50',
            dragging && 'border-primary bg-primary/5',
          )}
        >
          <FileSearch className="size-5" aria-hidden />
          {translateUi('deliveryIdentifyDrop')}
          <input
            id={inputId}
            type="file"
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void identify(file);
              event.target.value = '';
            }}
          />
        </label>
        {phase.kind === 'hashing' || phase.kind === 'looking' ? (
          <p
            className="m-0 flex items-center gap-1.5 text-xs text-muted-foreground"
            aria-live="polite"
          >
            <Loader2 className="size-3.5 animate-spin" aria-hidden />
            {phase.kind === 'hashing'
              ? translateUi('deliveryIdentifyHashing', {
                  percent: Math.round(phase.progress * 100),
                })
              : translateUi('deliveryIdentifyLooking')}
          </p>
        ) : phase.kind === 'error' ? (
          <p role="alert" className="m-0 text-xs text-destructive">
            {translateUi('deliveryIdentifyFailed', { message: phase.message })}
          </p>
        ) : phase.kind === 'done' ? (
          <section data-testid="identify-result" className="flex flex-col gap-2">
            {phase.answer.match && phase.answer.provenance ? (
              <>
                <p className="m-0 text-xs font-medium">
                  {translateUi('deliveryIdentifyMatch', { match: phase.answer.match })}
                </p>
                <ProvenanceFacts sidecar={phase.answer.provenance} />
                <DownloadProvenanceButton sidecar={phase.answer.provenance} />
              </>
            ) : (
              <>
                <p className="m-0 text-xs font-medium">{translateUi('deliveryIdentifyUnknown')}</p>
                <p className="m-0 break-all font-mono text-2xs text-muted-foreground">
                  {translateUi('deliveryIdentifySha', {
                    fileName: phase.fileName,
                    sha256: phase.sha256,
                  })}
                </p>
              </>
            )}
          </section>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
