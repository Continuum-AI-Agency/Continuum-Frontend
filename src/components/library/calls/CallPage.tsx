'use client';

// L3 / L5 — one call: its header (when, how long, where it came from, who took part, whether its
// words are kept), the transcript line by line with the minute and who spoke (decisions, requests
// and platform changes marked), and beside it what stayed: decisions, platform changes and tasks
// with their state in Ejecutar, and the board kept at its close. Every «min» goes to its line.
// Once the words are gone (L5) the transcript says so and what stayed; «Descargar» is off.

import type { CallPageItem, CallPageLine, CallPageResponse } from '@continuum/contracts';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  Bookmark,
  CalendarDays,
  Check,
  ChevronRight,
  CircleCheck,
  CircleX,
  Clock,
  FileX,
  ListChecks,
  Lock,
  Pause,
  Phone,
  Search,
  SquareArrowOutUpRight,
  StickyNote,
  Trash2,
} from '@/components/icons';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { CallsCopy } from './copy';
import {
  type CallsLang,
  clockTime,
  dayLabel,
  durationLabel,
  minuteClock,
  personColors,
  personKey,
  shortDate,
} from './format';
import { Avatar, itemPill, Marked, PLATFORM_NAME, SourceIcon, StatePill } from './parts';

export type CallPageProps = {
  page: CallPageResponse;
  brandName: string;
  copy: CallsCopy;
  lang: CallsLang;
  /** The second to open at (`?at=`); the line at or just before it is lit and scrolled to. */
  atSeconds: number | null;
  onBack: () => void;
  onFocus: (atSeconds: number) => void;
  onDownload: () => void;
  onDelete: () => void;
  onOpenBoard: (canvasId: string) => void;
  onOpenRetention: () => void;
  downloading?: boolean;
};

const TASKS_SHOWN = 4;

export function CallPage({
  page,
  brandName,
  copy,
  lang,
  atSeconds,
  onBack,
  onFocus,
  onDownload,
  onDelete,
  onOpenBoard,
  onOpenRetention,
  downloading = false,
}: CallPageProps) {
  const { call } = page;
  const gone = call.words.state === 'gone';
  const colors = useMemo(() => personColors(call.participants), [call.participants]);
  const day = dayLabel(call.occurredAt, lang);
  const duration = durationLabel(call.durationSeconds);
  const sourceLine =
    call.source === 'listen'
      ? `${copy.source.listen}${call.byName ? ` · ${copy.sharedBy(call.byName)}` : ''}`
      : call.source === 'upload'
        ? copy.uploadedBy(call.format, call.byName)
        : call.source === 'paste'
          ? copy.pastedBy(call.byName)
          : copy.source.granola;
  const platformOf = useMemo(() => {
    const byLine = new Map<number, string>();
    for (const item of page.platform) {
      if (item.lineIdx !== null) byLine.set(item.lineIdx, PLATFORM_NAME[item.platform ?? 'meta']);
    }
    return byLine;
  }, [page.platform]);
  const platformName = PLATFORM_NAME[page.platform[0]?.platform ?? 'meta'];

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3.5" data-testid="call-page">
      <nav
        className="flex items-center gap-1.5 text-[12.5px] text-muted-foreground"
        aria-label={copy.sectionTitle}
      >
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 hover:text-foreground"
        >
          <Phone aria-hidden="true" className="size-[13px]" />
          {copy.sectionTitle}
        </button>
        <ChevronRight aria-hidden="true" className="size-[13px]" />
        <b className="font-medium text-foreground">{copy.crumbOf(call.title, day)}</b>
      </nav>

      <header className="flex items-start gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-[650] leading-[26px] tracking-[-0.012em]">{call.title}</h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12.5px] text-muted-foreground">
            <span className="inline-flex items-center gap-[5px]">
              <CalendarDays aria-hidden="true" className="size-[13px]" />
              {copy.fromTo(
                day,
                clockTime(call.occurredAt),
                call.endedAt ? clockTime(call.endedAt) : null,
              )}
            </span>
            {duration ? (
              <>
                <Dot />
                <span className="inline-flex items-center gap-[5px]">
                  <Clock aria-hidden="true" className="size-[13px]" />
                  {duration}
                </span>
              </>
            ) : null}
            <Dot />
            <span className="inline-flex items-center gap-[5px]">
              <SourceIcon source={call.source} className="size-[13px]" />
              {sourceLine}
            </span>
            {call.language ? (
              <>
                <Dot />
                <span>{copy.language(call.language)}</span>
              </>
            ) : null}
          </div>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {call.participants.map((person) => (
              <span
                key={personKey(person)}
                className="inline-flex h-[26px] items-center gap-1.5 rounded-full border border-border bg-background py-0 pr-2.5 pl-[3px] text-[12.5px]"
              >
                <Avatar
                  person={person}
                  color={colors.get(personKey(person)) ?? '#7c5cff'}
                  size={20}
                />
                {person.name}
                {person.side ? (
                  <span
                    className={cn(
                      'text-[11px] text-muted-foreground',
                      person.side === 'client' && 'font-semibold text-[var(--live-chrome-bad)]',
                    )}
                  >
                    {copy.side(person.side)}
                  </span>
                ) : null}
              </span>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-2">
          {call.words.state === 'kept' ? (
            <span className="inline-flex h-7 items-center gap-[5px] whitespace-nowrap rounded-full bg-[var(--live-chrome-good-soft)] px-2.5 text-[11.5px] font-semibold text-[var(--live-chrome-good)]">
              <Check aria-hidden="true" className="size-3" />
              {copy.keptPill(call.words.until ? shortDate(call.words.until, lang) : null)}
            </span>
          ) : (
            <span className="inline-flex h-7 items-center gap-[5px] whitespace-nowrap rounded-full bg-[var(--live-sunken)] px-2.5 text-[11.5px] font-semibold text-[var(--live-ink-muted)]">
              <FileX aria-hidden="true" className="size-3" />
              {copy.gonePill(shortDate(call.words.at, lang))}
            </span>
          )}
          <Button
            variant="outline"
            onClick={onDownload}
            disabled={gone || downloading}
            data-testid="call-download"
          >
            <ArrowDownToLine aria-hidden="true" />
            {copy.download}
          </Button>
          {page.canDelete ? (
            <Button
              variant="outline"
              onClick={onDelete}
              className="border-[color-mix(in_srgb,var(--live-bad)_35%,var(--border))] text-[var(--live-bad-ink)]"
              data-testid="call-delete"
            >
              <Trash2 aria-hidden="true" />
              {copy.remove}
            </Button>
          ) : null}
        </div>
      </header>

      <div className="grid min-h-[420px] flex-1 grid-cols-[minmax(0,1fr)_430px] gap-[18px]">
        <section className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-border bg-background">
          {gone ? (
            <>
              <div className="flex items-center gap-2.5 border-b border-border px-3 py-[9px] text-xs text-muted-foreground">
                <span className="text-[11px] font-semibold uppercase tracking-[0.05em]">
                  {copy.transcript}
                </span>
              </div>
              <GoneBox
                page={page}
                brandName={brandName}
                copy={copy}
                lang={lang}
                onOpenRetention={onOpenRetention}
              />
              <div className="mt-auto flex items-center gap-2 border-t border-border px-3 py-2 text-[11.5px] text-muted-foreground">
                <Lock aria-hidden="true" className="size-[13px]" />
                {copy.clientNeverPage}
              </div>
            </>
          ) : (
            <Transcript
              lines={page.lines}
              copy={copy}
              atSeconds={atSeconds}
              platformOf={platformOf}
              listened={call.source === 'listen'}
            />
          )}
        </section>

        <aside className="flex min-h-0 flex-col gap-3 overflow-y-auto">
          <Box
            icon={<StickyNote className="size-[13px]" />}
            title={copy.decisionsBox}
            count={`· ${page.decisions.length}`}
          >
            {page.decisions.map((item) => (
              <Item
                key={itemKey(item)}
                item={item}
                kind="decision"
                copy={copy}
                lang={lang}
                onFocus={onFocus}
              />
            ))}
          </Box>
          {page.platform.length > 0 ? (
            <Box
              icon={<Pause className="size-[13px]" />}
              title={copy.platformBox(platformName)}
              count={`· ${copy.byExecute}`}
            >
              {page.platform.map((item) => (
                <Item
                  key={itemKey(item)}
                  item={item}
                  kind="platform"
                  copy={copy}
                  lang={lang}
                  onFocus={onFocus}
                />
              ))}
            </Box>
          ) : null}
          {page.tasks.length > 0 ? (
            <Tasks tasks={page.tasks} copy={copy} lang={lang} onFocus={onFocus} />
          ) : null}
          {page.board ? (
            <div className="rounded-xl border border-border bg-background px-3.5 py-2.5">
              <div className="flex items-center gap-2.5 text-[13px]">
                <span className="grid size-[34px] place-items-center rounded-[9px] bg-[var(--live-chrome-accent-soft)] text-[var(--live-chrome-accent-ink)]">
                  <Bookmark aria-hidden="true" className="size-[17px]" />
                </span>
                <div className="min-w-0">
                  <b className="block truncate font-semibold">{page.board.name}</b>
                  <small className="block text-[11.5px] text-muted-foreground">
                    {copy.keptBoard(page.board.modules, page.board.notes)}
                  </small>
                </div>
                <span className="flex-1" />
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => page.board && onOpenBoard(page.board.canvasId)}
                >
                  {copy.open}
                  <SquareArrowOutUpRight aria-hidden="true" />
                </Button>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-border bg-background px-3.5 py-2.5 text-[12.5px] text-muted-foreground">
              {copy.noBoard}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

const Dot = () => (
  <i aria-hidden="true" className="size-[3px] rounded-full bg-[var(--live-ink-faint)]" />
);

function Box({
  icon,
  title,
  count,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  count?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border border-border bg-background px-3.5 pt-[11px] pb-3">
      <h4 className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.06em] text-muted-foreground">
        {icon}
        {title}
        {count ? <span className="font-semibold normal-case tracking-normal">{count}</span> : null}
      </h4>
      <div className="[&>*:first-child]:border-t-0 [&>*:first-child]:pt-0.5">{children}</div>
    </section>
  );
}

function Item({
  item,
  kind,
  copy,
  lang,
  onFocus,
}: {
  item: CallPageItem;
  kind: 'decision' | 'platform' | 'task';
  copy: CallsCopy;
  lang: CallsLang;
  onFocus: (atSeconds: number) => void;
}) {
  const pill = itemPill(item, kind, copy, lang);
  return (
    <div
      className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-2.5 gap-y-0.5 border-t border-[var(--live-line-soft)] py-[7px] text-[13px]"
      data-testid="call-item"
    >
      <b className="font-semibold leading-[1.35]">{item.title}</b>
      <span className="col-start-2 row-start-1 self-start">
        <StatePill tone={pill.tone}>{pill.label}</StatePill>
      </span>
      <span className="col-start-1 text-[11.5px] text-muted-foreground">
        {item.who ? copy.who(item.who, item.side === 'client') : null}
        {kind === 'task' && item.dueAt ? ` · ${dayLabel(item.dueAt, lang)}` : null}
        {item.atSeconds !== null ? (
          <>
            {item.who || item.dueAt ? ' · ' : null}
            <button
              type="button"
              onClick={() => item.atSeconds !== null && onFocus(item.atSeconds)}
              className="font-semibold text-[var(--live-chrome-accent-ink)] hover:underline"
            >
              {copy.minute(minuteClock(item.atSeconds))}
            </button>
          </>
        ) : null}
      </span>
    </div>
  );
}

/** What tells two items of one box apart: the Backend lists each once, in the call's order. */
const itemKey = (item: CallPageItem) =>
  `${item.executionId ?? ''}|${item.atSeconds ?? ''}|${item.title}`;

function Tasks({
  tasks,
  copy,
  lang,
  onFocus,
}: {
  tasks: readonly CallPageItem[];
  copy: CallsCopy;
  lang: CallsLang;
  onFocus: (atSeconds: number) => void;
}) {
  const [all, setAll] = useState(false);
  const done = tasks.filter((task) => itemPill(task, 'task', copy, lang).tone === 'good').length;
  const shown = all || tasks.length <= TASKS_SHOWN + 1 ? tasks : tasks.slice(0, TASKS_SHOWN);
  const hidden = tasks.slice(shown.length);
  const hiddenDone = hidden.every((task) => itemPill(task, 'task', copy, lang).tone === 'good');
  return (
    <Box
      icon={<ListChecks className="size-[13px]" />}
      title={copy.tasksBox}
      count={`· ${tasks.length}${done > 0 ? ` · ${copy.doneCount(done)}` : ''}`}
    >
      {shown.map((item) => (
        <Item
          key={itemKey(item)}
          item={item}
          kind="task"
          copy={copy}
          lang={lang}
          onFocus={onFocus}
        />
      ))}
      {hidden.length > 0 ? (
        <div className="border-t border-[var(--live-line-soft)] py-[7px] text-[12.5px]">
          <button
            type="button"
            onClick={() => setAll(true)}
            className="font-semibold text-[var(--live-chrome-accent-ink)] hover:underline"
          >
            {copy.moreDone(hidden.length, hiddenDone)}
          </button>
        </div>
      ) : null}
    </Box>
  );
}

const MARK_STYLE = {
  decision: 'bg-[var(--live-chrome-accent-soft)] text-[var(--live-chrome-accent-ink)]',
  request: 'bg-blue-50 text-blue-800 dark:bg-blue-950 dark:text-blue-200',
  platform: 'bg-[var(--live-chrome-good-soft)] text-[var(--live-chrome-good)]',
} as const;

/** The line a second falls on: the last one that starts at or before it. */
export function lineAt(lines: readonly CallPageLine[], atSeconds: number | null): number | null {
  if (atSeconds === null) return null;
  let found: number | null = null;
  for (const line of lines) {
    if (line.atSeconds === null) continue;
    if (line.atSeconds <= atSeconds) found = line.idx;
    else break;
  }
  return found ?? lines.find((line) => line.atSeconds !== null)?.idx ?? null;
}

function foldMarks(text: string, q: string) {
  const needle = q.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  if (needle.length < 2) return [];
  const hay = text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  // NFD can change the length; only mark when it did not (a mark that lands off by one is worse).
  if (hay.length !== text.length) return [];
  const marks: { start: number; end: number }[] = [];
  let at = hay.indexOf(needle);
  while (at !== -1 && marks.length < 20) {
    marks.push({ start: at, end: at + needle.length });
    at = hay.indexOf(needle, at + needle.length);
  }
  return marks;
}

function Transcript({
  lines,
  copy,
  atSeconds,
  platformOf,
  listened,
}: {
  lines: readonly CallPageLine[];
  copy: CallsCopy;
  atSeconds: number | null;
  platformOf: Map<number, string>;
  listened: boolean;
}) {
  const [q, setQ] = useState('');
  const focus = lineAt(lines, atSeconds);
  const focusRef = useRef<HTMLDivElement | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);
  // Only the transcript box scrolls to a line: scrollIntoView would move the page around it too.
  const centerOn = (line: HTMLDivElement | null) => {
    const box = boxRef.current;
    if (!box || !line) return;
    box.scrollTop = Math.max(0, line.offsetTop - box.clientHeight / 2 + line.clientHeight / 2);
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll only when the lit line moves
  useEffect(() => {
    if (focus !== null) centerOn(focusRef.current);
  }, [focus]);
  const hits = useMemo(() => {
    const out = new Map<number, { start: number; end: number }[]>();
    if (q.trim().length < 2) return out;
    for (const line of lines) {
      const marks = foldMarks(line.text, q.trim());
      if (marks.length) out.set(line.idx, marks);
    }
    return out;
  }, [lines, q]);
  const firstHit = hits.keys().next().value;
  const hitRef = useRef<HTMLDivElement | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll only when the first hit moves
  useEffect(() => {
    if (firstHit !== undefined) centerOn(hitRef.current);
  }, [firstHit]);

  return (
    <>
      <div className="flex items-center gap-2.5 border-b border-border px-3 py-[9px] text-xs text-muted-foreground">
        <span className="text-[11px] font-semibold uppercase tracking-[0.05em]">
          {copy.transcript}
        </span>
        <span>{copy.lineCount(lines.length)}</span>
        <span className="flex-1" />
        <label className="flex h-7 w-60 items-center gap-2 rounded-lg border border-border bg-background px-2.5 text-[12.5px]">
          <Search aria-hidden="true" className="size-[15px] shrink-0" />
          <input
            value={q}
            onChange={(event) => setQ(event.target.value)}
            placeholder={copy.searchInCall}
            aria-label={copy.searchInCall}
            className="min-w-0 flex-1 bg-transparent text-foreground outline-none placeholder:text-muted-foreground"
          />
        </label>
      </div>
      <div
        ref={boxRef}
        className="relative min-h-0 flex-1 overflow-y-auto py-1"
        data-testid="call-lines"
      >
        {lines.map((line) => {
          const isFocus = line.idx === focus;
          const marks = hits.get(line.idx);
          return (
            <div
              key={line.idx}
              ref={isFocus ? focusRef : line.idx === firstHit ? hitRef : undefined}
              data-focus={isFocus || undefined}
              className={cn(
                'grid grid-cols-[62px_minmax(0,1fr)] gap-2.5 border-l-[3px] border-transparent py-[7px] pr-3.5 pl-3 text-[13px] leading-[1.45]',
                line.mark &&
                  'border-[color-mix(in_srgb,var(--live-chrome-accent)_45%,transparent)]',
                isFocus && 'border-amber-600 bg-amber-100/70 dark:bg-amber-900/40',
              )}
            >
              <span className="pt-0.5 font-mono text-[11.5px] text-muted-foreground">
                {line.atSeconds === null ? '' : minuteClock(line.atSeconds)}
              </span>
              <div>
                <div
                  className={cn(
                    'text-xs font-semibold',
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
                {marks ? <Marked text={line.text} marks={marks} /> : line.text}
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-auto flex items-center gap-2 border-t border-border px-3 py-2 text-[11.5px] text-muted-foreground">
        <Lock aria-hidden="true" className="size-[13px] shrink-0" />
        {copy.readOnly(listened)}
      </div>
    </>
  );
}

function GoneBox({
  page,
  brandName,
  copy,
  lang,
  onOpenRetention,
}: {
  page: CallPageResponse;
  brandName: string;
  copy: CallsCopy;
  lang: CallsLang;
  onOpenRetention: () => void;
}) {
  const words = page.call.words;
  if (words.state !== 'gone') return null;
  const byPerson = words.reason === 'person';
  const when = copy.atTime(dayLabel(words.at, lang), clockTime(words.at));
  const Y = ({ children }: { children: React.ReactNode }) => (
    <div className="flex items-center gap-1.5">
      <CircleCheck aria-hidden="true" className="size-[13px] text-[var(--live-chrome-good)]" />
      {children}
    </div>
  );
  const N = ({ children }: { children: React.ReactNode }) => (
    <div className="flex items-center gap-1.5 text-muted-foreground">
      <CircleX aria-hidden="true" className="size-[13px] text-[var(--live-chrome-bad)]" />
      {children}
    </div>
  );
  return (
    <div
      className="flex flex-1 flex-col items-center justify-center gap-2.5 px-[60px] py-[30px] text-center"
      data-testid="call-gone"
    >
      <span className="grid size-[52px] place-items-center rounded-[14px] bg-[var(--live-sunken)] text-[var(--live-ink-muted)]">
        <FileX aria-hidden="true" className="size-[26px]" />
      </span>
      <h3 className="text-base font-[650]">
        {copy.goneTitle(page.retention.retainDays, byPerson)}
      </h3>
      <p className="max-w-[520px] text-[13px] leading-[1.55] text-muted-foreground">
        {byPerson
          ? copy.goneByPerson(when, words.byName)
          : copy.goneBody(when, page.retention.retainDays, brandName)}
      </p>
      <div className="mt-2 grid grid-cols-2 gap-x-[22px] gap-y-1.5 text-left text-[12.5px]">
        <Y>{copy.keptList.title}</Y>
        <Y>{copy.keptList.people}</Y>
        <Y>{copy.keptList.decisions(page.decisions.length)}</Y>
        <Y>{copy.keptList.tasks(page.tasks.length)}</Y>
        <N>{copy.keptList.transcript}</N>
        <N>{copy.keptList.quotes}</N>
      </div>
      <p className="mt-2.5 max-w-[520px] text-[13px] leading-[1.55] text-muted-foreground">
        {copy.goneSearchNote}{' '}
        <button
          type="button"
          onClick={onOpenRetention}
          className="font-semibold text-[var(--live-chrome-accent-ink)] hover:underline"
        >
          {copy.seeSetting}
        </button>
      </p>
    </div>
  );
}
