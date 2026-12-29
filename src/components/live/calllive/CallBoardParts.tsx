'use client';

// What a call's board says around its modules. The header: «En vivo · Revisión semanal · lun 28
// dic» while a call runs (screen 2), «Tablero conservado» with «Actualizar» between calls
// (screens 10 and 13), both at once during the next call (screen 12) with «Lo que quedó la vez
// pasada» in one line and the legend. Each module of a kept board says what changed «desde la
// última llamada» with the value of then in small print; a dated note is never read again.
// A «this month» module whose month turned says «mes nuevo» and how the last month closed (read
// over that month's dates), never the old value as if it were the month's. A module that could
// not be read because its connection expired offers «Volver a conectar {red}» and «Volver a leer».

import {
  type CallBoard,
  type CallBoardChange,
  type CallBoardView,
  type CallCard,
  type CallLeftover,
  type CallViewer,
  callPreviousMonth,
} from '@continuum/contracts';
import type { ReactNode } from 'react';
import { FileText, History, ListChecks, PlugZap, RefreshCw, RotateCcw, ShieldCheck, Spinner } from '@/components/icons';
import { Button, buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import { formatFigureValue } from '../archetypes/format';
import {
  CALL_PRIMARY,
  type CallCardActions,
  type CallCardsView,
  callModuleCardMark,
  CallPill,
  FailureBox,
} from './CallCards';
import type { CallModuleMark } from './CallCanvasContext';
import { LeftoverChip } from './CallStartDialog';
import { type CallLiveCopy, callDayOf, callMonthName } from './copy';

const EYEBROW = 'text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--live-ink-muted)]';

function Avatars({ people }: { people: readonly CallViewer[] }) {
  return (
    <span className="flex -space-x-1.5">
      {people.slice(0, 4).map((person) => (
        <span
          aria-label={person.name}
          className="inline-flex size-6 items-center justify-center rounded-full border-2 border-[var(--live-surface)] bg-[var(--live-primary)] text-[9px] font-semibold text-[var(--live-on-primary)]"
          key={person.userId}
          role="img"
        >
          {person.name
            .split(/\s+/)
            .map((part) => part[0] ?? '')
            .join('')
            .slice(0, 2)
            .toUpperCase()}
        </span>
      ))}
    </span>
  );
}

export type CallLedeProps = {
  copy: CallLiveCopy;
  name: string;
  /** A call running on this board (screens 2 and 12). */
  live: { title: string; startedAt: string } | null;
  /** The board kept from an earlier call (screens 10 to 13). */
  board: CallBoard | null;
  viewers: readonly CallViewer[];
  leftover: readonly CallLeftover[];
  progress: CallBoardView['progress'] | null;
  refreshing: boolean;
  canRefresh: boolean;
  onRefresh?(): void;
  /** The cards still waiting and «Agregar todas» (the legend of screen 12). */
  waiting: number;
  approveAll: number;
  onApproveAll?(): void;
  phone?: boolean;
};

export function CallBoardLede(props: CallLedeProps) {
  const { copy, live, board, phone } = props;
  const lastDay = board ? callDayOf(board.lastCallAt ?? board.keptAt, copy.locale) : '';
  const lastShort = board ? callDayOf(board.lastCallAt ?? board.keptAt, copy.locale, false) : '';
  const eyebrow = live
    ? copy.eyebrowLive(live.title, callDayOf(live.startedAt, copy.locale))
    : copy.keptEyebrow;
  const lead = live ? (board ? copy.boardLeadKept(lastDay) : copy.boardLead) : copy.fromCall(lastDay);
  const refresh =
    board && !live && props.canRefresh ? (
      <div className={cn('flex flex-col gap-1.5', phone ? 'items-stretch' : 'items-end')}>
        <Button
          onClick={props.onRefresh}
          disabled={props.refreshing}
          data-testid="call-board-refresh"
          variant="cta"
          className={cn(CALL_PRIMARY, phone && 'h-12 text-base')}
        >
          <RefreshCw className={cn(props.refreshing && 'animate-spin motion-reduce:animate-none')} aria-hidden="true" />
          {copy.refresh}
        </Button>
        {props.progress && (props.refreshing || board.refreshedAt) ? (
          <p className="flex items-center gap-1.5 text-[12px] text-[var(--live-ink-muted)]" data-testid="call-board-progress" role="status">
            {props.refreshing || props.progress.reading > 0 ? (
              <Spinner className="size-3 animate-spin motion-reduce:animate-none" aria-hidden="true" />
            ) : null}
            {props.refreshing || props.progress.reading > 0 ? `${copy.refreshing}: ` : ''}
            {copy.progress(props.progress.updated, props.progress.reading, props.progress.failed)}
          </p>
        ) : null}
        <p className="flex items-center gap-1.5 text-[12px] text-[var(--live-ink-muted)]">
          <ShieldCheck className="size-3.5 text-[var(--live-good-ink)]" aria-hidden="true" />
          {copy.refreshSafe}
        </p>
      </div>
    ) : null;

  return (
    <div className="flex min-w-0 flex-col gap-4" data-testid="call-board-lede" data-mode={live ? (board ? 'kept-live' : 'live') : 'kept'}>
      <div className={cn('flex min-w-0 gap-4', phone ? 'flex-col' : 'items-end justify-between')}>
        <div className="flex min-w-0 flex-col gap-1.5">
          <p className={EYEBROW}>{eyebrow}</p>
          <h1 className={cn('font-semibold text-[var(--live-ink)]', phone ? 'text-2xl' : 'text-[28px] leading-tight')}>
            {props.name}
          </h1>
          <p className="flex items-center gap-1.5 text-sm text-[var(--live-ink-muted)]">
            {board ? <History className="size-3.5 shrink-0" aria-hidden="true" /> : null}
            {lead}
          </p>
        </div>
        {refresh}
        {live && props.viewers.length > 0 ? (
          <span className="flex shrink-0 items-center gap-2 text-[13px] text-[var(--live-ink-muted)]" data-testid="call-viewers">
            {copy.watching}
            <Avatars people={props.viewers} />
          </span>
        ) : null}
      </div>
      {live && board && props.leftover.length > 0 ? (
        <LeftoverStrip items={props.leftover} copy={copy} />
      ) : null}
      {live && board ? (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px] text-[var(--live-ink-muted)]" data-testid="call-legend">
          <span className="flex items-center gap-1.5">
            <History className="size-3.5" aria-hidden="true" />
            {copy.legendBefore(lastShort)}
          </span>
          <span className="flex items-center gap-1.5">
            <span aria-hidden="true" className="h-3 w-5 rounded-[3px] border border-dashed border-[var(--live-ink-faint)] bg-[var(--live-sunken)]" />
            {copy.legendProposed}
          </span>
          <span className="flex items-center gap-1.5">
            <span aria-hidden="true" className="h-3 w-5 rounded-[3px] border border-[var(--live-primary)] bg-[color-mix(in_oklab,var(--live-primary)_8%,transparent)]" />
            {copy.legendApproved}
          </span>
          <span className="ml-auto flex items-center gap-3">
            {props.waiting > 0 ? <span>{copy.toApprove(props.waiting)}</span> : null}
            {props.approveAll > 0 && props.onApproveAll ? (
              <Button size="sm" variant="cta" className={CALL_PRIMARY} onClick={props.onApproveAll} data-testid="call-approve-all">
                <ListChecks aria-hidden="true" />
                {copy.approveAll(props.approveAll)}
              </Button>
            ) : null}
          </span>
        </div>
      ) : null}
    </div>
  );
}

/** «Lo que quedó la vez pasada» in one line on top of the board during the next call. */
export function LeftoverStrip({ items, copy }: { items: readonly CallLeftover[]; copy: CallLiveCopy }) {
  return (
    <div
      className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-1.5 rounded-[var(--live-radius-lg)] border border-[var(--live-line)] bg-[var(--live-surface)] px-4 py-2.5 text-[13px]"
      data-testid="call-leftover-strip"
    >
      <span className="flex items-center gap-1.5 font-semibold text-[var(--live-ink)]">
        <ListChecks className="size-4" aria-hidden="true" />
        {copy.leftoverTitle}
      </span>
      {items.map((item, index) => (
        <span className="flex min-w-0 items-center gap-1.5 text-[var(--live-ink)]" key={`${item.title}-${index}`}>
          <span className="truncate">
            {item.title}
            {item.kind === 'task' && item.owner?.side === 'client' ? ` · ${item.owner.name}` : ''}
          </span>
          <LeftoverChip state={item.state} copy={copy} short />
        </span>
      ))}
    </div>
  );
}

/** The dated notes kept with the board: shown as written, never read again. */
export function KeptNotes({ board, copy, live }: { board: CallBoard; copy: CallLiveCopy; live: boolean }) {
  if (board.notes.length === 0) return null;
  return (
    <div className="grid grid-cols-1 gap-4 @3xl/live-canvas:grid-cols-2 @6xl/live-canvas:grid-cols-3" data-testid="call-kept-notes">
      {board.notes.map((note) => (
        <article
          className="flex flex-col gap-2 rounded-[var(--live-radius-lg)] border border-[var(--live-line)] bg-[var(--live-surface)] p-4"
          data-testid="call-kept-note"
          key={note.cardId}
        >
          <p className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-[var(--live-ink-muted)]">
            {live ? <History className="size-3" aria-hidden="true" /> : <FileText className="size-3" aria-hidden="true" />}
            {live ? copy.fromCall(callDayOf(note.date, copy.locale, false)) : copy.kindNote}
          </p>
          <h3 className="text-[15px] font-semibold text-[var(--live-ink)]">{note.text}</h3>
          <p className="text-[12px] text-[var(--live-ink-muted)]">{copy.notesNotReread}</p>
        </article>
      ))}
    </div>
  );
}

/** «+12%», «−8%»: no space before the sign, like the rest of Live (owner, 2026-12-29). */
function percentText(percent: number): string {
  const rounded = Math.round(percent);
  return `${rounded > 0 ? '+' : rounded < 0 ? '−' : ''}${Math.abs(rounded)}%`;
}

/** «+12%», «mes nuevo», «sin comparación», «leyendo…», «sin dato nuevo». */
export function ChangeChip({ change, copy }: { change: CallBoardChange['change']; copy: CallLiveCopy }) {
  const base = 'inline-flex items-center rounded-[var(--live-radius-sm)] px-1.5 py-0.5 text-[12px] font-semibold';
  switch (change.kind) {
    case 'delta':
      return (
        <span
          className={cn(
            base,
            'font-mono tabular-nums',
            change.good === true
              ? 'bg-[color-mix(in_oklab,var(--live-good)_14%,transparent)] text-[var(--live-good-ink)]'
              : change.good === false
                ? 'bg-[color-mix(in_oklab,var(--live-bad)_12%,transparent)] text-[var(--live-bad-ink)]'
                : 'bg-[var(--live-sunken)] text-[var(--live-ink)]',
          )}
          data-testid="call-change"
          data-kind="delta"
        >
          {percentText(change.percent)}
        </span>
      );
    case 'new_month':
      return (
        <span className={cn(base, 'bg-[var(--live-sunken)] text-[var(--live-ink)]')} data-testid="call-change" data-kind="new_month">
          {copy.newMonth}
        </span>
      );
    case 'no_baseline':
      return (
        <span className={cn(base, 'bg-[var(--live-sunken)] text-[var(--live-ink-muted)]')} data-testid="call-change" data-kind="no_baseline">
          {copy.noComparison}
        </span>
      );
    case 'reading':
      return (
        <span
          className={cn(base, 'bg-[color-mix(in_oklab,var(--live-primary)_10%,transparent)] text-[var(--live-primary)]')}
          data-testid="call-change"
          data-kind="reading"
        >
          {copy.readingShort}
        </span>
      );
    case 'no_new_data':
      return (
        <span
          className={cn(base, 'bg-[color-mix(in_oklab,var(--live-primary)_10%,transparent)] text-[var(--live-primary)]')}
          data-testid="call-change"
          data-kind="no_new_data"
        >
          {copy.noNewData}
        </span>
      );
  }
}

/** What a kept module says under its body: the change since the last call, the value of then. */
function KeptFoot({ change, copy, day }: { change: CallBoardChange; copy: CallLiveCopy; day: string }) {
  const before = change.before ? formatFigureValue(change.before, copy.locale) : null;
  const small =
    change.change.kind === 'new_month'
      ? monthLine(change, copy, day, before)
      : change.change.kind === 'no_baseline'
        ? copy.notReadThen(day)
        : before
          ? copy.onDay(day, before)
          : null;
  return (
    <>
      <p className="flex flex-wrap items-center gap-1.5 text-sm text-[var(--live-ink)]">
        {copy.sinceLast}
        <ChangeChip change={change.change} copy={copy} />
        {change.change.kind === 'delta' && change.change.good === true && change.change.percent < 0 ? (
          <span className="text-[12px] text-[var(--live-ink-muted)]">· {copy.costDownGood}</span>
        ) : null}
      </p>
      {small ? <p className="text-[12px] text-[var(--live-ink-muted)]">{small}</p> : null}
      {change.change.kind === 'reading' ? <p className="text-[12px] text-[var(--live-ink-muted)]">{copy.stillReading}</p> : null}
    </>
  );
}

/**
 * A month that turned: how the last month closed, read for its own dates, and what it was at on
 * the call's day when that day was in it; until that close is read, it says when it will be.
 */
function monthLine(change: CallBoardChange, copy: CallLiveCopy, day: string, before: string | null): string {
  if (change.change.kind !== 'new_month') return '';
  const closed = change.change.closed ?? null;
  const previous = callPreviousMonth(change.change.month);
  const name = callMonthName(previous, copy.locale);
  if (!closed) return copy.monthCloseLater(name);
  if (closed.status !== 'ready' || !closed.figure) return copy.monthCloseFailed(name);
  const value = formatFigureValue(closed.figure, copy.locale);
  const sameMonth = change.beforeAsOf?.slice(0, 7) === closed.month;
  return before && sameMonth
    ? `${copy.monthClosed(name, value)} ${copy.monthWasAt(day, before)}`
    : copy.monthClosed(name, value);
}

/** A kept module whose connection expired: what happened, then reconnect and read it again. */
function ReconnectUnder({
  reason,
  reconnect,
  copy,
  onReadAgain,
}: {
  reason: string | null;
  reconnect: { platform: string; href: string };
  copy: CallLiveCopy;
  onReadAgain?: () => void;
}) {
  return (
    <div className="flex flex-col gap-2 pt-1" data-testid="call-module-expired">
      {reason ? <FailureBox text={reason} /> : null}
      <div className="flex flex-wrap items-center gap-2">
        <Link
          className={cn(buttonVariants({ size: 'sm', variant: 'cta' }), CALL_PRIMARY)}
          data-testid="call-module-reconnect"
          href={reconnect.href}
        >
          <PlugZap aria-hidden="true" />
          {copy.reconnect(reconnect.platform)}
        </Link>
        {onReadAgain ? (
          <Button size="sm" variant="outline" onClick={onReadAgain} data-testid="call-module-read-again">
            <RotateCcw aria-hidden="true" />
            {copy.readAgain}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function keptPill(change: CallBoardChange, board: CallBoard, copy: CallLiveCopy): ReactNode {
  if (change.change.kind === 'reading' || change.status === 'pending') return <CallPill tone="busy">{copy.reading}</CallPill>;
  // «Actualizado» only once a read landed since the last «Actualizar»: opening the tab reads nothing.
  if (!board.refreshedAt) return null;
  if (change.status === 'ready') return <CallPill tone="good">{copy.updated}</CallPill>;
  return <CallPill tone="bad">{copy.notRead}</CallPill>;
}

export type CallMarksInput = {
  cards: readonly CallCard[];
  view: CallCardsView;
  actions: CallCardActions;
  board: CallBoardView | null;
  live: boolean;
  /** Reads one kept module again (after reconnecting its platform). */
  onReadAgain?: (moduleId: string) => void;
};

/** Every module's mark on a call's board, by module id. */
export function callMarksOf({ cards, view, actions, board, live, onReadAgain }: CallMarksInput): Map<string, CallModuleMark> {
  const marks = new Map<string, CallModuleMark>();
  const { copy } = view;
  if (board) {
    const day = callDayOf(board.board.baselineAt, copy.locale, false);
    for (const change of board.changes) {
      const fromCall = live ? (
        <p className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-[var(--live-ink-muted)]">
          <History className="size-3" aria-hidden="true" />
          {copy.fromCall(day)}
        </p>
      ) : null;
      // An expired connection: the module is not drawn half-read, it says how to get it back.
      const reconnect = change.change.kind === 'no_new_data' ? (change.change.reconnect ?? null) : null;
      marks.set(change.moduleId, {
        pill: reconnect ? <CallPill tone="bad">{copy.notRead}</CallPill> : keptPill(change, board.board, copy),
        under: reconnect ? (
          <>
            {fromCall}
            <ReconnectUnder
              copy={copy}
              reason={change.change.kind === 'no_new_data' ? change.change.reason : null}
              reconnect={reconnect}
              {...(onReadAgain ? { onReadAgain: () => onReadAgain(change.moduleId) } : {})}
            />
          </>
        ) : (
          fromCall
        ),
        foot: <KeptFoot change={change} copy={copy} day={day} />,
        outline: null,
        ...(reconnect ? { failed: true } : {}),
      });
    }
  }
  for (const card of cards) {
    const moduleId =
      card.target.kind === 'change_module' && card.status === 'proposed' ? card.target.moduleId : card.moduleId;
    if (!moduleId || card.status === 'discarded' || card.status === 'undone') continue;
    const mark = callModuleCardMark({ card, view, actions });
    const held = marks.get(moduleId);
    const approvedToday = live && board !== null && card.approval !== null && card.target.kind === 'new_module';
    marks.set(moduleId, {
      pill: mark.pill,
      under: (
        <>
          {approvedToday ? (
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--live-primary)]">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-[var(--live-primary)]" />
              {copy.newToday}
            </p>
          ) : null}
          {mark.under}
        </>
      ),
      foot: held?.foot,
      outline: mark.outline ?? (card.status === 'applying' || approvedToday ? 'approved' : null),
      failed: mark.failed === true,
    });
  }
  return marks;
}
