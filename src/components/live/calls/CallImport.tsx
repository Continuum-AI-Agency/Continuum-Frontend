'use client';

// F38 (post-call) — paste or upload a transcript (txt, vtt, srt or a .docx), name the call and when
// it happened; the Backend extracts questions, requests and decisions with their spans and opens the
// session. The answer is shown for review right here (CallReview).

import type { LiveCallFormat, LiveCallSource } from '@continuum/contracts';
import { useRef, useState } from 'react';
import { ArrowUpFromLine } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useBrandRole } from '@/lib/library/useBrandRole';
import { cn } from '@/lib/utils';
import { useCreateCall } from './api';
import { CallReview, type CallReviewProps } from './CallReview';
import { useCallsCopy } from './copy';
import { useOptionalLiveContext } from '../shell/LiveContext';
import { formatOfText, readTranscriptFile } from './transcriptFile';

export type CallImportProps = {
  brandId: string;
  onOpenSession?: CallReviewProps['onOpenSession'];
  onShare?: CallReviewProps['onShare'];
  className?: string;
};

const localNow = () => {
  const now = new Date();
  now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
  return now.toISOString().slice(0, 16);
};

export function CallImport({ brandId, onOpenSession, onShare, className }: CallImportProps) {
  const copy = useCallsCopy();
  const create = useCreateCall(brandId);
  const [title, setTitle] = useState('');
  const [occurredAt, setOccurredAt] = useState(localNow);
  const [text, setText] = useState('');
  const [file, setFile] = useState<{ name: string; format: LiveCallFormat } | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  // The people on the call know it is transcribed and kept: asked before anything is filed.
  const [consent, setConsent] = useState(false);
  // The browser's own file input speaks the browser's language ("Choose File"): it stays hidden and
  // a button in Live's words opens it.
  const fileInput = useRef<HTMLInputElement>(null);

  const pick = async (picked: File | undefined) => {
    setFileError(null);
    if (!picked) return;
    try {
      const read = await readTranscriptFile(picked);
      if (!read) {
        setFileError(copy.fileUnsupported);
        return;
      }
      setText(read.text);
      setFile({ name: picked.name, format: read.format });
      if (!title.trim()) setTitle(picked.name.replace(/\.[^.]+$/, ''));
    } catch {
      setFileError(copy.fileUnsupported);
    }
  };

  // A brand's client files no calls (the Backend refuses them): no form that can only fail. The
  // role is widened as BoardPrivacy reads it (brand_role also answers `client`); while it loads, or
  // when it cannot be read, the form shows and the server still decides.
  const role: string | null | undefined = useBrandRole(brandId);
  const clientView = useOptionalLiveContext()?.audience === 'client';
  if (role === 'client' || clientView) return null;

  const submit = () => {
    const source: LiveCallSource = file ? 'upload' : 'paste';
    create.mutate({
      brandId,
      source,
      format: file?.format ?? formatOfText(text),
      text,
      title: title.trim() || copy.callTitlePlaceholder,
      occurredAt: new Date(occurredAt).toISOString(),
      consent: true,
    });
  };

  return (
    <section className={cn('flex flex-col gap-3', className)} aria-labelledby="call-import-title">
      <header>
        <h2 id="call-import-title" className="text-lg font-semibold">
          {copy.title}
        </h2>
        <p className="text-sm text-muted-foreground">{copy.description}</p>
      </header>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="call-title">{copy.callTitle}</Label>
          <Input
            id="call-title"
            value={title}
            maxLength={200}
            placeholder={copy.callTitlePlaceholder}
            onChange={(event) => setTitle(event.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="call-occurred-at">{copy.occurredAt}</Label>
          <Input
            id="call-occurred-at"
            type="datetime-local"
            value={occurredAt}
            onChange={(event) => setOccurredAt(event.target.value)}
          />
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="call-transcript">{copy.paste}</Label>
        <Textarea
          id="call-transcript"
          rows={8}
          value={text}
          placeholder={copy.pastePlaceholder}
          onChange={(event) => {
            setText(event.target.value);
            setFile(null);
          }}
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={fileInput}
          id="call-file"
          type="file"
          accept=".txt,.vtt,.srt,.docx"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          data-testid="call-file-input"
          onChange={(event) => {
            void pick(event.target.files?.[0]);
            event.target.value = '';
          }}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => fileInput.current?.click()}
          data-testid="call-file-pick"
        >
          <ArrowUpFromLine aria-hidden="true" />
          {copy.upload}
        </Button>
        <span className="text-xs text-muted-foreground">
          {file ? copy.fileRead(file.name) : copy.uploadHint}
        </span>
        {fileError ? <span className="text-xs text-destructive">{fileError}</span> : null}
      </div>
      <label className="flex cursor-pointer items-start gap-2 text-sm">
        <input
          type="checkbox"
          checked={consent}
          onChange={(event) => setConsent(event.target.checked)}
          className="mt-0.5 size-4 shrink-0 accent-[var(--primary)]"
          data-testid="call-consent"
        />
        <span>{copy.consent}</span>
      </label>
      <div>
        <Button onClick={submit} disabled={!text.trim() || !consent || create.isPending}>
          {create.isPending ? copy.submitting : copy.submit}
        </Button>
      </div>
      {create.isError ? <p className="text-sm text-destructive">{copy.failed}</p> : null}
      {create.data ? (
        <CallReview
          call={create.data.call}
          {...(onOpenSession ? { onOpenSession } : {})}
          {...(onShare ? { onShare } : {})}
        />
      ) : null}
    </section>
  );
}
