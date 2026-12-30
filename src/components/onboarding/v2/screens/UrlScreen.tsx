'use client';

// The one place a brand starts from, and the box that adds to it later. Anything goes in, in any
// mix; what it is gets worked out, never asked.

import type { OnboardingIntake } from '@continuum/contracts';
import { useTranslations } from 'next-intl';
import { type ReactNode, useId, useRef, useState } from 'react';
import { BrandFileRow, BrandFileTray } from '@/components/documents/BrandFileTray';
import { horizonDisplayFont } from '@/components/horizon/fonts';
import { ArrowRight, CircleAlert, Spinner } from '@/components/icons';
import { InputGroup, InputGroupButton, InputGroupTextarea } from '@/components/ui/input-group';
import { Label } from '@/components/ui/label';
import { ACCEPTED_DOCUMENT_EXTENSIONS } from '@/lib/documents/uploadLimits';
import {
  buildUniversalIntake,
  type UniversalIntakeInput,
  type UniversalIntakeResult,
} from '@/lib/onboarding/universalIntake';
import { cn } from '@/lib/utils';
import { useDraft, useHoldingFiles } from '../drafts';

export const STAGE_HEADING = cn(
  horizonDisplayFont.className,
  'text-balance text-[clamp(2rem,1.4rem+2vw,3.25rem)] font-normal leading-[1.05] tracking-tight',
);

const PROBLEM_KEY = {
  empty: 'paste_a_link_add_brand_files_or_describe_your_b67d908',
  unsupported_social: 'use_an_instagram_profile_or_a_facebook_busine_00b16b5',
  too_long: 'm_1bb1dfefec',
} as const satisfies Record<Extract<UniversalIntakeResult, { ok: false }>['reason'], string>;

type IntakeComposerProps = {
  /** Names the box's draft. */
  draft: string;
  label: string;
  placeholder: string;
  submitLabel: string;
  busyLabel: string;
  defaultText?: string;
  fallbackName: string;
  /** Files already with the brand, such as a Drive import: enough to start from on their own. */
  hasDocuments?: boolean;
  /** Without it the box takes text only. */
  allowFiles?: boolean;
  /** More ways in, beside the attach button. */
  sources?: ReactNode;
  importing?: boolean;
  autoFocus?: boolean;
  /** Resolves once saved, or with why it was not. That and a rejection keep what was typed. */
  onSubmit: (input: UniversalIntakeInput, files: File[]) => Promise<UniversalIntakeResult>;
};

export function IntakeComposer({
  draft,
  label,
  placeholder,
  submitLabel,
  busyLabel,
  defaultText = '',
  fallbackName,
  hasDocuments = false,
  allowFiles = false,
  sources,
  importing = false,
  autoFocus,
  onSubmit,
}: IntakeComposerProps) {
  const tUi = useTranslations('onboarding');
  const id = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { text, setText, clear } = useDraft(draft, defaultText);
  const [files, setFiles] = useState<File[]>([]);
  useHoldingFiles(draft, files.length > 0);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragActive, setDragActive] = useState(false);

  const addFiles = (list: FileList | null) => {
    if (!list?.length) return;
    const added = Array.from(list);
    setFiles((current) => {
      const unique = new Map(
        [...current, ...added].map((file) => [
          JSON.stringify([file.name, file.size, file.lastModified]),
          file,
        ]),
      );
      return [...unique.values()];
    });
    setProblem(null);
  };

  const submit = async () => {
    if (busy || importing) return;
    const input = { text, fallbackName, hasDocuments: hasDocuments || files.length > 0 };
    const built = buildUniversalIntake(input);
    if (!built.ok) {
      setProblem(tUi(PROBLEM_KEY[built.reason]));
      return;
    }
    setBusy(true);
    try {
      const result = await onSubmit(input, files);
      if (!result.ok) {
        setProblem(tUi(PROBLEM_KEY[result.reason]));
        return;
      }
      clear();
      setFiles([]);
    } catch {
      // The save already said what went wrong; the text stays for another try.
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="space-y-2"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <Label htmlFor={id} className="sr-only">
        {label}
      </Label>
      <section
        aria-label={allowFiles ? tUi('xpUploadTitle') : undefined}
        onDragOver={(event) => {
          if (allowFiles && event.dataTransfer.types.includes('Files')) {
            event.preventDefault();
            setDragActive(true);
          }
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null))
            setDragActive(false);
        }}
        onDrop={(event) => {
          if (!allowFiles) return;
          event.preventDefault();
          setDragActive(false);
          if (!busy) addFiles(event.dataTransfer.files);
        }}
        className="space-y-3"
      >
        <InputGroup
          data-testid="intake-composer"
          className="rounded-xl bg-card/60 has-[[data-slot=input-group-control]:focus-visible]:ring-1 has-[[data-slot=input-group-control]:focus-visible]:ring-foreground/20 has-[[data-slot=input-group-control]:focus-visible]:border-foreground/40 motion-safe:transition-[box-shadow,border-color]"
        >
          <InputGroupTextarea
            id={id}
            value={text}
            rows={1}
            disabled={busy}
            // biome-ignore lint/a11y/noAutofocus: the first screen has one thing to do.
            autoFocus={autoFocus}
            placeholder={placeholder}
            className="max-h-44 min-h-11 px-3 text-base md:text-base"
            aria-invalid={Boolean(problem)}
            aria-describedby={problem ? `${id}-problem` : undefined}
            onChange={(event) => {
              setText(event.target.value);
              setProblem(null);
            }}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
              event.preventDefault();
              void submit();
            }}
          />
        </InputGroup>
        {allowFiles && (
          <BrandFileTray
            sources={sources}
            active={dragActive}
            disabled={busy}
            onBrowse={() => fileInputRef.current?.click()}
          >
            {files.map((file, index) => (
              <BrandFileRow
                key={JSON.stringify([file.name, file.size, file.lastModified])}
                name={file.name}
                bytes={file.size}
                statusLabel={tUi('xpQueuedFile')}
                onRemove={
                  busy
                    ? undefined
                    : () => setFiles((current) => current.filter((_, i) => i !== index))
                }
              />
            ))}
          </BrandFileTray>
        )}
        {files.length > 0 && (
          <p role="status" className="text-sm text-muted-foreground">
            {tUi('xpUploadNote')}
          </p>
        )}
        <div className="flex items-center justify-end gap-2">
          {files.length > 1 && (
            <button
              type="button"
              disabled={busy}
              className="mr-auto px-1 text-[12px] text-muted-foreground hover:text-foreground"
              onClick={() => setFiles([])}
            >
              {tUi('xpRemoveAll')}
            </button>
          )}
          <InputGroupButton
            type="submit"
            size="sm"
            variant="default"
            disabled={busy || importing}
            aria-busy={busy || importing}
            className="ml-auto min-h-9 shrink-0 rounded-full bg-orange-400 px-5 text-neutral-950 hover:bg-orange-300"
          >
            {busy ? (
              <Spinner className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
            ) : null}
            {busy ? busyLabel : submitLabel}
            {busy ? null : <ArrowRight className="size-4" aria-hidden />}
          </InputGroupButton>
        </div>
      </section>
      {allowFiles ? (
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept={ACCEPTED_DOCUMENT_EXTENSIONS}
          className="hidden"
          tabIndex={-1}
          onChange={(event) => {
            addFiles(event.target.files);
            event.target.value = '';
          }}
        />
      ) : null}
      {problem ? (
        <p id={`${id}-problem`} role="alert" className="flex gap-2 text-sm text-foreground">
          <CircleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
          {problem}
        </p>
      ) : null}
    </form>
  );
}

/** What an earlier visit gave, as one text the box can take back. */
function textOf(intake: OnboardingIntake | null | undefined): string {
  return [intake?.url, intake?.reference_url, ...(intake?.source_urls ?? []), intake?.description]
    .filter((part, index, all) => part && all.indexOf(part) === index)
    .join('\n');
}

type UrlScreenProps = {
  defaultIntake?: OnboardingIntake | null;
  fallbackName: string;
  documentCount: number;
  /** Google Drive, beside the attach button. */
  sources?: ReactNode;
  importing?: boolean;
  /** Optional ways in, below the box. */
  children?: ReactNode;
  onSubmit: IntakeComposerProps['onSubmit'];
};

export function UrlScreen({
  defaultIntake,
  fallbackName,
  documentCount,
  sources,
  importing = false,
  children,
  onSubmit,
}: UrlScreenProps) {
  const tUi = useTranslations('onboarding');
  return (
    <div className="space-y-4">
      <div className="space-y-3">
        <h1 tabIndex={-1} className={cn(STAGE_HEADING, 'outline-none')}>
          {tUi('xpTitle')}
        </h1>
        <p className="max-w-[46ch] text-base text-muted-foreground">{tUi('xpIntro')}</p>
      </div>
      <div className="space-y-2">
        <IntakeComposer
          draft="intake"
          label={tUi('xpInputLabel')}
          placeholder={tUi('xpPlaceholder')}
          submitLabel={tUi('xpSubmit')}
          busyLabel={tUi('xpStarting')}
          defaultText={textOf(defaultIntake)}
          fallbackName={fallbackName}
          hasDocuments={documentCount > 0}
          allowFiles
          importing={importing}
          sources={sources}
          autoFocus
          onSubmit={onSubmit}
        />
        <p role="status" className="text-sm text-muted-foreground empty:hidden">
          {documentCount > 0 ? tUi('xpFilesAdded', { count: documentCount }) : null}
        </p>
      </div>
      {children}
    </div>
  );
}
