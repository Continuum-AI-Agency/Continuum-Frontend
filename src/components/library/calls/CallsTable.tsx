'use client';

// L1 — the brand's calls as a table: when, which call and where it came from, how long, who took
// part, what stayed (decisions, tasks and how many are done), the board kept at its close, and
// whether its words are still kept. A row opens the call (L3, or L5 once the words are gone).

import type { CallLibraryRow } from '@continuum/contracts';
import { Bookmark, Check, FileX, Info } from '@/components/icons';
import { cn } from '@/lib/utils';
import type { CallsCopy } from './copy';
import { type CallsLang, clockTime, dayLabel, durationLabel, shortDate } from './format';
import { Avatars, SourceLabel } from './parts';

const GRID =
  'grid grid-cols-[92px_minmax(0,1fr)_64px_112px_136px_196px_150px] items-center gap-3 px-3.5';

export type CallsTableProps = {
  calls: readonly CallLibraryRow[];
  total: number;
  copy: CallsCopy;
  lang: CallsLang;
  colors: Map<string, string>;
  onOpen: (callId: string) => void;
  onOpenBoard: (canvasId: string) => void;
};

export function CallsTable({
  calls,
  total,
  copy,
  lang,
  colors,
  onOpen,
  onOpenBoard,
}: CallsTableProps) {
  const keptN = calls.filter((call) => call.words.state === 'kept').length;
  return (
    <div
      className="overflow-hidden rounded-xl border border-border bg-background"
      data-testid="calls-table"
    >
      <div
        className={cn(
          GRID,
          'min-h-[34px] bg-[color-mix(in_srgb,var(--muted)_45%,var(--background))] text-[11.5px] font-semibold tracking-[0.02em] text-muted-foreground',
        )}
      >
        <div>{copy.columns.date}</div>
        <div>{copy.columns.call}</div>
        <div>{copy.columns.length}</div>
        <div>{copy.columns.who}</div>
        <div>{copy.columns.left}</div>
        <div>{copy.columns.board}</div>
        <div>{copy.columns.words}</div>
      </div>
      {calls.map((call) => (
        <CallRow
          key={call.id}
          call={call}
          copy={copy}
          lang={lang}
          colors={colors}
          onOpen={onOpen}
          onOpenBoard={onOpenBoard}
        />
      ))}
      <div className="flex items-center gap-2 border-t border-[var(--live-line-soft)] px-3.5 py-2.5 text-xs text-muted-foreground">
        <Info aria-hidden="true" className="size-[13px]" />
        {copy.footer(calls.length, keptN)}
        {total > calls.length ? <span className="sr-only">/ {total}</span> : null}
      </div>
    </div>
  );
}

function CallRow({
  call,
  copy,
  lang,
  colors,
  onOpen,
  onOpenBoard,
}: Omit<CallsTableProps, 'calls' | 'total'> & { call: CallLibraryRow }) {
  const duration = durationLabel(call.durationSeconds);
  const agency = call.participants.filter((p) => p.side !== 'client').length;
  const client = call.participants.length - agency;
  const { decisions, tasks, tasksDone, requests } = call.counts;
  return (
    // biome-ignore lint/a11y/useSemanticElements: a table row holding its own link (the board) cannot be a <button>
    <div
      role="button"
      tabIndex={0}
      data-testid="call-row"
      onClick={() => onOpen(call.id)}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onOpen(call.id);
        }
      }}
      className={cn(
        GRID,
        'min-h-[58px] cursor-pointer border-t border-[var(--live-line-soft)] text-[13px] outline-none hover:bg-[color-mix(in_srgb,var(--card)_70%,var(--background))] focus-visible:bg-[color-mix(in_srgb,var(--card)_70%,var(--background))]',
      )}
    >
      <div>
        <b className="block text-[13px] font-semibold">{dayLabel(call.occurredAt, lang)}</b>
        <small className="mt-px block text-[11.5px] text-muted-foreground">
          {clockTime(call.occurredAt)}
        </small>
      </div>
      <div className="min-w-0">
        <div className="truncate font-semibold">{call.title}</div>
        <div className="mt-[3px]">
          <SourceLabel row={call} copy={copy} />
        </div>
      </div>
      <div
        className={cn('font-mono text-[12.5px] tabular-nums', !duration && 'text-muted-foreground')}
      >
        {duration ?? '—'}
        {duration ? null : (
          <small className="block font-sans text-[11.5px]">{copy.noMinutes}</small>
        )}
      </div>
      <div>
        <Avatars people={call.participants} colors={colors} />
        <small className="mt-px block text-[11.5px] text-muted-foreground">
          {copy.sides(agency, client)}
        </small>
      </div>
      <div className="text-[12.5px]">
        {copy.decisions(decisions)}
        <small className="mt-px block text-[11.5px] text-muted-foreground">
          {tasks > 0 ? copy.tasks(tasks) : copy.requests(requests)}
          {tasks > 0 && tasksDone > 0 ? (
            <>
              {' · '}
              <span className="text-[var(--live-good-ink)]">
                {copy.tasksDone(tasksDone, tasks)}
              </span>
            </>
          ) : null}
        </small>
      </div>
      <div className="min-w-0">
        {call.board ? (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              if (call.board) onOpenBoard(call.board.canvasId);
            }}
            className="inline-flex max-w-full items-center gap-[5px] overflow-hidden whitespace-nowrap text-[12.5px] font-medium text-[var(--live-chrome-accent-ink)] hover:underline"
          >
            <Bookmark aria-hidden="true" className="size-[13px] shrink-0" />
            <span className="truncate">{call.board.name}</span>
          </button>
        ) : (
          <span className="text-muted-foreground">—</span>
        )}
      </div>
      <div>
        {call.words.state === 'kept' ? (
          <>
            <span className="inline-flex h-[22px] items-center gap-[5px] whitespace-nowrap rounded-full bg-[var(--live-chrome-good-soft)] px-2 text-[11.5px] font-semibold text-[var(--live-chrome-good)]">
              <Check aria-hidden="true" className="size-3" />
              {copy.kept}
            </span>
            <small className="mt-px block text-[11.5px] text-muted-foreground">
              {call.words.until
                ? copy.keptUntil(shortDate(call.words.until, lang))
                : copy.keptForever}
            </small>
          </>
        ) : (
          <>
            <span className="inline-flex h-[22px] items-center gap-[5px] whitespace-nowrap rounded-full bg-[var(--live-sunken)] px-2 text-[11.5px] font-semibold text-[var(--live-ink-muted)]">
              <FileX aria-hidden="true" className="size-3" />
              {copy.gone}
            </span>
            <small className="mt-px block text-[11.5px] text-muted-foreground">
              {copy.goneOn(shortDate(call.words.at, lang))}
            </small>
          </>
        )}
      </div>
    </div>
  );
}
