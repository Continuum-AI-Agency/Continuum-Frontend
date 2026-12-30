'use client';

// A call's transcript opened from a «min 22:02» link in a chat answer (L6), beside the chat and over
// the canvas, without leaving Live: the line that minute falls on lit, the decision it holds tagged,
// and «Abrir en la Biblioteca» for the whole call. Once the brand no longer keeps the call's words
// (L6b) it says so and shows what stayed at that minute — the decision, who and the minute, never a
// quote. Same read as the Library's page (GET …/calls/:id): the client role gets nothing.

import {
  type CallPageItem,
  type CallPageResponse,
  callLibraryHref,
  chatCallMinuteLabel,
} from '@continuum/contracts';
import { useEffect, useMemo, useRef } from 'react';
import {
  ArrowDownToLine,
  FileText,
  FileX,
  ListChecks,
  Lock,
  Pause,
  StickyNote,
  X,
} from '@/components/icons';
import { useCallLibraryApi, useCallPage } from '@/components/library/calls/api';
import { type CallsCopy, callsCopy } from '@/components/library/calls/copy';
import {
  type CallsLang,
  dayLabel,
  durationLabel,
  lineAt,
  minuteClock,
  saveText,
  shortDate,
} from '@/components/library/calls/format';
import { itemPill, PLATFORM_NAME, StatePill } from '@/components/library/calls/parts';
import { Button, buttonVariants } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { Link } from '@/i18n/navigation';
import { ApiError } from '@/lib/api/errors';
import { cn } from '@/lib/utils';

export type CallTranscriptSheetProps = {
  brandId: string;
  callId: string;
  /** The second the cited minute stands for; null opens the call at its top. */
  atSeconds: number | null;
  lang: CallsLang;
  onClose: () => void;
};

export function CallTranscriptSheet({
  brandId,
  callId,
  atSeconds,
  lang,
  onClose,
}: CallTranscriptSheetProps) {
  const copy = callsCopy(lang);
  const page = useCallPage(brandId, callId);
  const minute = atSeconds === null ? null : chatCallMinuteLabel(atSeconds);
  const data = page.data ?? null;
  const kept = data ? data.call.words.state === 'kept' : true;
  const status = page.error instanceof ApiError ? page.error.status : null;
  return (
    // Not modal: the chat beside it stays live (its other «min» links open their own line), and a
    // click or focus there leaves the transcript open. Esc and the X close it.
    <Sheet
      open
      modal={false}
      disablePointerDismissal
      onOpenChange={(open) => (open ? null : onClose())}
    >
      <SheetContent
        side="right"
        showCloseButton={false}
        className="gap-0 overflow-hidden rounded-2xl border border-border p-0 data-[side=right]:top-[62px] data-[side=right]:right-[18px] data-[side=right]:bottom-[18px] data-[side=right]:h-auto data-[side=right]:w-[calc(100%-36px)] data-[side=right]:sm:max-w-[600px]"
        data-testid="call-transcript-sheet"
      >
        <header className="relative border-b border-border px-4 pt-3.5 pb-3">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">
            <FileText aria-hidden="true" className="size-3.5" />
            {copy.sheet.kicker(minute, kept)}
          </p>
          <SheetTitle className="mt-1 pr-8 text-[17px] font-semibold text-foreground">
            {data?.call.title ?? (page.isPending ? copy.sheet.loading : '')}
          </SheetTitle>
          <SheetDescription className="mt-0.5 text-[12.5px] text-muted-foreground">
            {data ? subline(data, copy, lang) : ''}
          </SheetDescription>
          <Button
            variant="ghost"
            size="icon-sm"
            className="absolute top-3 right-3"
            onClick={onClose}
            aria-label={copy.sheet.close}
            data-testid="call-transcript-close"
          >
            <X className="size-4" />
          </Button>
        </header>
        <div className="flex min-h-0 flex-1 flex-col">
          {data ? (
            kept ? (
              <Lines page={data} atSeconds={atSeconds} copy={copy} />
            ) : (
              <Gone page={data} atSeconds={atSeconds} copy={copy} lang={lang} />
            )
          ) : page.isError ? (
            <p className="m-auto max-w-xs text-center text-sm text-muted-foreground" role="alert">
              {status === 404
                ? copy.sheet.missing
                : status === 403
                  ? copy.sheet.refused
                  : copy.sheet.failed}
            </p>
          ) : (
            <p className="m-auto text-sm text-muted-foreground" aria-live="polite">
              {copy.sheet.loading}
            </p>
          )}
        </div>
        <Foot
          brandId={brandId}
          callId={callId}
          atSeconds={atSeconds}
          page={data}
          copy={copy}
          lang={lang}
        />
      </SheetContent>
    </Sheet>
  );
}

/** «mié 25 nov · 52 min · pegada por Ana · Ana López, Diego Gómez y Laura Peña». */
function subline(page: CallPageResponse, copy: CallsCopy, lang: CallsLang): string {
  const { call } = page;
  const source =
    call.source === 'listen'
      ? copy.sheet.heardBy(call.byName)
      : call.source === 'granola'
        ? copy.sheet.fromGranola
        : call.source === 'paste'
          ? copy.sheet.pastedBy(call.byName)
          : copy.sheet.uploadedBy(call.byName);
  const names = [...new Set(call.participants.map((person) => person.name))];
  return [
    dayLabel(call.occurredAt, lang),
    durationLabel(call.durationSeconds),
    source,
    copy.sheet.people(names),
  ]
    .filter(Boolean)
    .join(' · ');
}

const MARK_STYLE = {
  decision: 'bg-[var(--live-chrome-accent-soft)] text-[var(--live-chrome-accent-ink)]',
  request: 'bg-[color-mix(in_oklab,var(--live-info)_12%,transparent)] text-[var(--live-info-ink)]',
  platform: 'bg-[var(--live-chrome-good-soft)] text-[var(--live-chrome-good)]',
} as const;

function Lines({
  page,
  atSeconds,
  copy,
}: {
  page: CallPageResponse;
  atSeconds: number | null;
  copy: CallsCopy;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const focusRef = useRef<HTMLDivElement>(null);
  const focus = lineAt(page.lines, atSeconds);
  const platformOf = useMemo(() => {
    const out = new Map<number, string>();
    for (const item of page.platform)
      if (item.lineIdx !== null) out.set(item.lineIdx, PLATFORM_NAME[item.platform ?? 'meta']);
    return out;
  }, [page.platform]);
  // The cited line sits a third down the box, so the lines before it read as its lead-in.
  useEffect(() => {
    const box = boxRef.current;
    const line = focusRef.current;
    if (!box || !line) return;
    box.scrollTop = Math.max(0, line.offsetTop - box.clientHeight / 3);
  }, []);
  return (
    <div
      ref={boxRef}
      className="relative min-h-0 flex-1 overflow-y-auto py-1.5"
      data-testid="call-transcript-lines"
    >
      {page.lines.map((line) => {
        const isFocus = line.idx === focus;
        return (
          <div
            key={line.idx}
            ref={isFocus ? focusRef : undefined}
            data-focus={isFocus || undefined}
            className={cn(
              'grid grid-cols-[62px_minmax(0,1fr)] gap-2.5 border-l-[3px] border-transparent py-[7px] pr-4 pl-3.5 text-[13.5px] leading-[1.45]',
              isFocus && 'border-[var(--live-chrome-warn)] bg-[var(--live-chrome-warn-soft)]',
            )}
          >
            <span className="pt-0.5 font-mono text-[11.5px] text-muted-foreground">
              {line.atSeconds === null ? '' : minuteClock(line.atSeconds)}
            </span>
            <div>
              <div
                className={cn(
                  'text-[13px] font-semibold',
                  line.side === 'client' && 'text-[var(--live-chrome-bad)]',
                )}
              >
                {line.speaker ?? '—'}
                {line.side ? (
                  <small className="ml-1 text-[11px] font-medium text-muted-foreground">
                    {copy.side(line.side)}
                  </small>
                ) : null}
                {line.mark ? (
                  <span
                    className={cn(
                      'ml-2 inline-flex h-[18px] items-center gap-1 rounded-[5px] px-1.5 align-[1px] text-[10.5px] font-semibold',
                      MARK_STYLE[line.mark],
                    )}
                  >
                    {line.mark === 'decision' ? (
                      <StickyNote aria-hidden="true" className="size-[11px]" />
                    ) : line.mark === 'request' ? (
                      <ListChecks aria-hidden="true" className="size-[11px]" />
                    ) : (
                      <Pause aria-hidden="true" className="size-[11px]" />
                    )}
                    {line.mark === 'platform'
                      ? copy.marks.platform(platformOf.get(line.idx) ?? 'Meta')
                      : copy.marks[line.mark]}
                  </span>
                ) : null}
              </div>
              {line.text}
            </div>
          </div>
        );
      })}
    </div>
  );
}

type Kind = 'decision' | 'platform' | 'task';

/** What stayed at the cited minute (or, with nothing there, every decision): what L6b lists. */
export function itemsAt(
  page: CallPageResponse,
  atSeconds: number | null,
): { kind: Kind; item: CallPageItem }[] {
  const all: { kind: Kind; item: CallPageItem }[] = [
    ...page.decisions.map((item) => ({ kind: 'decision' as const, item })),
    ...page.platform.map((item) => ({ kind: 'platform' as const, item })),
    ...page.tasks.map((item) => ({ kind: 'task' as const, item })),
  ];
  const at =
    atSeconds === null ? [] : all.filter(({ item }) => item.atSeconds === Math.floor(atSeconds));
  return at.length > 0 ? at : all.filter(({ kind }) => kind === 'decision');
}

function Gone({
  page,
  atSeconds,
  copy,
  lang,
}: {
  page: CallPageResponse;
  atSeconds: number | null;
  copy: CallsCopy;
  lang: CallsLang;
}) {
  const words = page.call.words;
  const byPerson = words.state === 'gone' && words.reason === 'person';
  const when = words.state === 'gone' ? dayLabel(words.at, lang) : '';
  return (
    <div
      className="flex min-h-0 flex-1 flex-col overflow-y-auto px-[18px] pt-[30px] pb-4"
      data-testid="call-transcript-gone"
    >
      <div className="mx-auto grid size-[52px] place-items-center rounded-xl bg-[var(--live-sunken)] text-muted-foreground">
        <FileX aria-hidden="true" className="size-6" />
      </div>
      <h3 className="mt-3.5 text-center text-base font-semibold text-foreground">
        {copy.goneTitle(page.retention.retainDays, byPerson)}
      </h3>
      <p className="mt-2 text-center text-[13px] text-muted-foreground">
        {copy.sheet.goneBody(when)}
      </p>
      <ul className="mt-6 flex flex-col gap-2.5">
        {itemsAt(page, atSeconds).map(({ kind, item }) => {
          const pill = itemPill(item, kind, copy, lang);
          const at = item.atSeconds === null ? null : chatCallMinuteLabel(item.atSeconds);
          return (
            <li
              key={`${kind}|${item.atSeconds ?? ''}|${item.title}`}
              className="rounded-xl border border-border px-3.5 py-3"
              data-testid="call-transcript-item"
            >
              <p className="flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">
                <StickyNote aria-hidden="true" className="size-3.5" />
                {copy.sheet.itemKicker(kind, at)}
              </p>
              <div className="mt-1.5 flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-[13.5px] font-semibold text-foreground">{item.title}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {item.who ? copy.who(item.who, item.side === 'client') : null}
                    {item.who && at ? ' · ' : ''}
                    {at ? <b className="font-semibold text-primary">{at}</b> : null}
                  </p>
                </div>
                <StatePill tone={pill.tone}>{pill.label}</StatePill>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Foot({
  brandId,
  callId,
  atSeconds,
  page,
  copy,
  lang,
}: {
  brandId: string;
  callId: string;
  atSeconds: number | null;
  page: CallPageResponse | null;
  copy: CallsCopy;
  lang: CallsLang;
}) {
  const api = useCallLibraryApi();
  const words = page?.call.words ?? null;
  const kept = words?.state === 'kept';
  return (
    <footer className="flex items-center gap-2 border-t border-border px-4 py-2.5 text-[12.5px] text-muted-foreground">
      <Lock aria-hidden="true" className="size-3.5 shrink-0" />
      <span className="min-w-0 flex-1 truncate">
        {words?.state === 'kept'
          ? copy.sheet.footKept(words.until ? shortDate(words.until, lang) : null)
          : copy.sheet.footGone}
      </span>
      <Link
        href={callLibraryHref(callId, atSeconds)}
        className="font-semibold text-primary hover:underline"
        data-testid="call-transcript-library"
      >
        {copy.sheet.openInLibrary}
      </Link>
      {kept ? (
        <button
          type="button"
          className={cn(
            buttonVariants({ variant: 'outline', size: 'sm' }),
            'h-7 gap-1 px-2 text-xs',
          )}
          aria-label={copy.sheet.downloadTxt}
          onClick={async () => {
            const file = await api.transcript(brandId, callId);
            saveText(file.name, file.text);
          }}
          data-testid="call-transcript-txt"
        >
          <ArrowDownToLine aria-hidden="true" className="size-3.5" />
          {copy.sheet.txt}
        </button>
      ) : null}
    </footer>
  );
}
