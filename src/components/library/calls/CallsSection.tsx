'use client';

// «Llamadas» in the brand's Library: the list (L1), the search across what was said (L2), one call
// (L3, L5 once its words are gone), how long the words are kept (L4), «Borrar», and uploading a
// transcript (CallImport, with the consent it now asks for). Which call is open lives in the URL
// (`?section=calls&call=&at=`): the Library page passes it and navigates; the harness keeps it local.
//
// The brand's client never reaches this: the sidebar never offers it, this refuses the role before
// any read, and the Backend refuses it on every route.

import type {
  CallExpireScope,
  CallLibraryRow,
  CallParticipant,
  CallWordsRetainDays,
} from '@continuum/contracts';
import { callLibraryOriginOf } from '@continuum/contracts';
import { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpFromLine,
  CalendarDays,
  ChevronDown,
  Clock,
  Lock,
  Search,
  Settings,
  Users,
  X,
} from '@/components/icons';
import { CallImport } from '@/components/live/calls/CallImport';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ApiError } from '@/lib/api/errors';
import { cn } from '@/lib/utils';
import {
  useCallLibrary,
  useCallLibraryApi,
  useCallPage,
  useCallSearch,
  useDeleteCall,
  useSetCallRetention,
} from './api';
import { CallDeleteDialog } from './CallDeleteDialog';
import { CallPage } from './CallPage';
import { CallRetentionDialog } from './CallRetentionDialog';
import { type CallsSearchOnly, CallsSearchResults } from './CallsSearchResults';
import { CallsTable } from './CallsTable';
import { callsCopy } from './copy';
import { type CallsLang, personColors } from './format';
import { CALLS_SCRIM, SourceIcon } from './parts';

type Origin = 'all' | 'listen' | 'file' | 'granola';
type Window = 'd30' | 'm3' | 'm6' | 'y1' | 'any';
const WINDOW_DAYS: Record<Window, number | null> = { d30: 30, m3: 92, m6: 183, y1: 366, any: null };

export type CallsSectionProps = {
  brandId: string;
  brandName: string;
  lang: CallsLang;
  /** The caller's role on the brand; `client` sees nothing, `undefined` while it loads. */
  brandRole: string | null | undefined;
  callId: string | null;
  atSeconds: number | null;
  onNavigate: (callId: string | null, atSeconds?: number | null) => void;
  onOpenBoard: (canvasId: string) => void;
  now?: () => Date;
  /** The harness's way to open a screen as the mockups draw it. */
  initial?: {
    q?: string;
    retentionOpen?: boolean;
    retentionChoice?: {
      retainDays: CallWordsRetainDays;
      scope: CallExpireScope;
      understood?: boolean;
    };
  };
};

export function CallsSection({
  brandId,
  brandName,
  lang,
  brandRole,
  callId,
  atSeconds,
  onNavigate,
  onOpenBoard,
  now = () => new Date(),
  initial,
}: CallsSectionProps) {
  const copy = callsCopy(lang);
  const refused = brandRole === 'client';
  const library = useCallLibrary(brandId, !refused && brandRole !== undefined);
  const [q, setQ] = useState(initial?.q ?? '');
  const [query, setQuery] = useState(initial?.q ?? '');
  const [only, setOnly] = useState<CallsSearchOnly>('all');
  const [origin, setOrigin] = useState<Origin>('all');
  const [window, setWindow] = useState<Window>('m6');
  const [searchWindow, setSearchWindow] = useState<Window>('any');
  const [person, setPerson] = useState<string>('');
  const [retentionOpen, setRetentionOpen] = useState(initial?.retentionOpen ?? false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const api = useCallLibraryApi();
  const setRetention = useSetCallRetention(brandId);
  const removal = useDeleteCall(brandId);
  const page = useCallPage(brandId, refused ? null : callId);

  useEffect(() => {
    const id = setTimeout(() => setQuery(q.trim()), 250);
    return () => clearTimeout(id);
  }, [q]);
  const searching = query.length >= 3 && !callId;
  const search = useCallSearch(
    brandId,
    searching ? query : '',
    only === 'all' ? undefined : only,
    lang,
  );

  const calls = library.data?.calls ?? [];
  const retention = library.data?.retention ?? page.data?.retention;
  const canChange = library.data?.canChange ?? false;
  const colors = useMemo(() => personColors(calls.flatMap((call) => call.participants)), [calls]);
  const people = useMemo(() => uniquePeople(calls), [calls]);
  const counts = useMemo(() => originCounts(calls), [calls]);
  const at = now();
  const shown = calls.filter(
    (call) =>
      (origin === 'all' || callLibraryOriginOf(call.source) === origin) &&
      within(call.occurredAt, window, at) &&
      (!person || call.participants.some((p) => p.name === person)),
  );

  if (refused) {
    return (
      <p className="rounded-xl border border-border px-4 py-6 text-sm text-muted-foreground">
        {copy.refused}
      </p>
    );
  }

  const head = (
    <div className="flex items-start gap-3.5">
      <div className="min-w-0 flex-1">
        <h1 className="flex items-center gap-2 text-base font-semibold tracking-[-0.01em]">
          {copy.sectionTitle}
          <span className="inline-flex h-5 items-center gap-1 rounded-full bg-[var(--live-sunken)] px-[7px] text-[11px] font-semibold text-muted-foreground">
            <Lock aria-hidden="true" className="size-[11px]" />
            {copy.agencyOnly}
          </span>
        </h1>
        <p className="mt-0.5 text-[12.5px] text-muted-foreground">{copy.subtitle(brandName)}</p>
      </div>
      <div className="flex items-center gap-2">
        <label
          className={cn(
            'flex h-8 w-[330px] items-center gap-2 rounded-lg border border-border bg-background px-2.5 text-[13px] text-muted-foreground',
            q &&
              'border-[color-mix(in_srgb,var(--primary)_55%,var(--border))] text-foreground shadow-[0_0_0_3px_color-mix(in_srgb,var(--primary)_14%,transparent)]',
          )}
        >
          <Search aria-hidden="true" className="size-[15px] shrink-0" />
          <input
            value={q}
            onChange={(event) => {
              setQ(event.target.value);
              if (callId) onNavigate(null);
            }}
            placeholder={copy.searchPlaceholder}
            aria-label={copy.searchPlaceholder}
            className="min-w-0 flex-1 bg-transparent text-foreground outline-none placeholder:text-muted-foreground"
            data-testid="calls-search-input"
          />
          {q ? (
            <button
              type="button"
              aria-label={copy.clearSearch}
              onClick={() => setQ('')}
              className="ml-auto"
            >
              <X aria-hidden="true" className="size-[15px]" />
            </button>
          ) : null}
        </label>
        <Button variant="outline" onClick={() => setRetentionOpen(true)}>
          <Settings aria-hidden="true" />
          {copy.settings}
        </Button>
        <Button variant="cta" onClick={() => setUploadOpen(true)}>
          <ArrowUpFromLine aria-hidden="true" />
          {copy.upload}
        </Button>
      </div>
    </div>
  );

  const dialogs = (
    <>
      {retention ? (
        <CallRetentionDialog
          open={retentionOpen}
          onOpenChange={setRetentionOpen}
          retention={retention}
          canChange={canChange}
          calls={calls}
          brandName={brandName}
          copy={copy}
          lang={lang}
          now={now}
          saving={setRetention.isPending}
          failed={setRetention.isError}
          {...(initial?.retentionChoice ? { initialChoice: initial.retentionChoice } : {})}
          onSave={(next) =>
            setRetention.mutate(
              { brandId, retainDays: next.retainDays, scope: next.scope },
              { onSuccess: () => setRetentionOpen(false) },
            )
          }
        />
      ) : null}
      <Dialog open={uploadOpen} onOpenChange={setUploadOpen}>
        <DialogContent overlayClassName={CALLS_SCRIM} className="sm:max-w-[720px]">
          <DialogTitle className="sr-only">{copy.uploadTitle}</DialogTitle>
          <CallImport brandId={brandId} onOpenSession={onOpenBoard} />
        </DialogContent>
      </Dialog>
    </>
  );

  if (callId) {
    if (page.isLoading || (!page.data && !page.isError)) {
      return (
        <div className="flex min-h-0 flex-1 flex-col gap-3.5" aria-busy="true">
          <div className="h-4 w-64 animate-pulse rounded bg-muted/70" />
          <div className="h-7 w-96 animate-pulse rounded bg-muted/70" />
          <div className="grid min-h-[420px] flex-1 grid-cols-[minmax(0,1fr)_430px] gap-[18px]">
            <div className="animate-pulse rounded-xl bg-muted/70" />
            <div className="animate-pulse rounded-xl bg-muted/70" />
          </div>
        </div>
      );
    }
    if (!page.data) {
      const missing = page.error instanceof ApiError && page.error.status === 404;
      return (
        <div className="flex flex-col items-start gap-3">
          <p className="text-sm text-muted-foreground">
            {missing ? copy.notFound : copy.pageFailed}
          </p>
          <Button variant="outline" onClick={() => onNavigate(null)}>
            {copy.sectionTitle}
          </Button>
        </div>
      );
    }
    const current = page.data;
    return (
      <>
        <CallPage
          page={current}
          brandName={brandName}
          copy={copy}
          lang={lang}
          atSeconds={atSeconds}
          onBack={() => onNavigate(null)}
          onFocus={(seconds) => onNavigate(current.call.id, seconds)}
          onOpenBoard={onOpenBoard}
          onOpenRetention={() => setRetentionOpen(true)}
          onDelete={() => {
            removal.reset();
            setDeleteOpen(true);
          }}
          downloading={downloading}
          onDownload={async () => {
            setDownloading(true);
            try {
              const file = await api.transcript(brandId, current.call.id);
              saveText(file.name, file.text);
            } finally {
              setDownloading(false);
            }
          }}
        />
        <CallDeleteDialog
          open={deleteOpen}
          onOpenChange={setDeleteOpen}
          wordsGone={current.call.words.state === 'gone'}
          copy={copy}
          deleting={removal.isPending}
          error={
            removal.isError
              ? removal.error instanceof ApiError && removal.error.status === 409
                ? 'live'
                : 'failed'
              : null
          }
          onDelete={(scope) =>
            removal.mutate(
              { callId: current.call.id, scope },
              {
                onSuccess: (answer) => {
                  setDeleteOpen(false);
                  if (!answer.call) onNavigate(null);
                },
              },
            )
          }
        />
        {dialogs}
      </>
    );
  }

  const strip = retention ? (
    <div className="flex items-center gap-2.5 rounded-[10px] border border-border bg-[color-mix(in_srgb,var(--card)_55%,var(--background))] px-3 py-[9px] text-[12.5px]">
      <Clock aria-hidden="true" className="size-[15px] shrink-0 text-primary" />
      <span>
        {(() => {
          const [a, b, c] = copy.retentionStrip(retention.retainDays, retention.scope === 'all');
          return (
            <>
              {a}
              <b>{b}</b>
              {c}
            </>
          );
        })()}
      </span>
      <span className="h-4 w-px bg-border" />
      <button
        type="button"
        onClick={() => setRetentionOpen(true)}
        className="font-semibold text-[var(--live-chrome-accent-ink)] hover:underline"
      >
        {canChange ? copy.change : copy.see}
      </button>
    </div>
  ) : null;

  return (
    <div className="flex flex-col gap-3.5" data-testid="calls-section">
      {head}
      {searching ? (
        search.data && retention ? (
          <CallsSearchResults
            result={search.data}
            retention={retention}
            only={only}
            onOnly={setOnly}
            copy={copy}
            lang={lang}
            onOpen={(id, seconds) => onNavigate(id, seconds)}
            dateFilter={<WindowMenu value={searchWindow} onChange={setSearchWindow} copy={copy} />}
          />
        ) : search.isError ? (
          <p className="text-sm text-muted-foreground">{copy.loadFailed}</p>
        ) : (
          <p className="text-sm text-muted-foreground" aria-busy="true">
            {copy.searching}
          </p>
        )
      ) : (
        <>
          {strip}
          <div className="flex items-center gap-1.5 text-[12.5px]">
            {(['all', 'listen', 'file', 'granola'] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={origin === value}
                onClick={() => setOrigin(value)}
                className={cn(
                  'inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5',
                  origin === value
                    ? 'border-foreground bg-foreground text-background [&_svg]:text-background'
                    : 'border-border bg-background text-foreground hover:bg-accent',
                )}
              >
                {value === 'listen' ? (
                  <SourceIcon source="listen" className="size-[13px] text-muted-foreground" />
                ) : value === 'file' ? (
                  <ArrowUpFromLine
                    aria-hidden="true"
                    className="size-[13px] text-muted-foreground"
                  />
                ) : value === 'granola' ? (
                  <SourceIcon source="granola" className="size-[13px]" />
                ) : null}
                {copy.origins[value]}
                <span
                  className={cn(
                    'tabular-nums',
                    origin === value ? 'text-background/70' : 'text-muted-foreground',
                  )}
                >
                  {counts[value]}
                </span>
              </button>
            ))}
            <span className="flex-1" />
            <WindowMenu value={window} onChange={setWindow} copy={copy} />
            <PersonMenu value={person} onChange={setPerson} people={people} copy={copy} />
          </div>
          {library.isError ? (
            <p className="text-sm text-muted-foreground">{copy.loadFailed}</p>
          ) : library.isLoading || !library.data ? (
            <div className="h-64 animate-pulse rounded-xl bg-muted/70" aria-busy="true" />
          ) : calls.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
              {copy.empty}
            </p>
          ) : shown.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
              {copy.emptyFiltered}
            </p>
          ) : (
            <CallsTable
              calls={shown}
              total={calls.length}
              copy={copy}
              lang={lang}
              colors={colors}
              onOpen={(id) => onNavigate(id)}
              onOpenBoard={onOpenBoard}
            />
          )}
        </>
      )}
      {dialogs}
    </div>
  );
}

function WindowMenu({
  value,
  onChange,
  copy,
}: {
  value: Window;
  onChange: (value: Window) => void;
  copy: ReturnType<typeof callsCopy>;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            className="inline-flex h-7 items-center gap-[5px] rounded-lg border border-border bg-background px-[9px] text-[12.5px] text-foreground"
          />
        }
      >
        <CalendarDays aria-hidden="true" className="size-[13px] text-muted-foreground" />
        {copy.windows[value]}
        <ChevronDown aria-hidden="true" className="size-[13px] text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup value={value} onValueChange={(next) => onChange(next as Window)}>
          {(Object.keys(WINDOW_DAYS) as Window[]).map((key) => (
            <DropdownMenuRadioItem key={key} value={key}>
              {copy.windows[key]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function PersonMenu({
  value,
  onChange,
  people,
  copy,
}: {
  value: string;
  onChange: (value: string) => void;
  people: readonly CallParticipant[];
  copy: ReturnType<typeof callsCopy>;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            className="inline-flex h-7 items-center gap-[5px] rounded-lg border border-border bg-background px-[9px] text-[12.5px] text-foreground"
          />
        }
      >
        <Users aria-hidden="true" className="size-[13px] text-muted-foreground" />
        {value || copy.whoTookPart}
        <ChevronDown aria-hidden="true" className="size-[13px] text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup value={value} onValueChange={(next) => onChange(String(next))}>
          <DropdownMenuRadioItem value="">{copy.everyone}</DropdownMenuRadioItem>
          {people.map((p) => (
            <DropdownMenuRadioItem key={p.name} value={p.name}>
              {p.name}
              {p.side ? (
                <span className="ml-1 text-muted-foreground">· {copy.side(p.side)}</span>
              ) : null}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function within(occurredAt: string, window: Window, now: Date): boolean {
  const days = WINDOW_DAYS[window];
  if (days === null) return true;
  return now.getTime() - Date.parse(occurredAt) <= days * 86_400_000;
}

function originCounts(calls: readonly CallLibraryRow[]): Record<Origin, number> {
  const out: Record<Origin, number> = { all: calls.length, listen: 0, file: 0, granola: 0 };
  for (const call of calls) out[callLibraryOriginOf(call.source)] += 1;
  return out;
}

function uniquePeople(calls: readonly CallLibraryRow[]): CallParticipant[] {
  const seen = new Map<string, CallParticipant>();
  for (const call of calls)
    for (const p of call.participants) if (!seen.has(p.name)) seen.set(p.name, p);
  return [...seen.values()];
}

function saveText(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
