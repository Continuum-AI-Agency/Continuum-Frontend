// The week as the calendar draws it: what each card is, whether it can publish, which days take a
// drop, and how a move that waits in the inbox (or a week that was just planned) shows on top of the
// week the Backend sent. Pure: no React, no clock (the caller says what today is).

import type { BoardData, LiveBoardCard, LiveTone } from '@continuum/contracts';
import {
  LIVE_ORGANIC_CARD_LEVEL,
  LIVE_ORGANIC_UNSCHEDULED_COLUMN,
  type LiveOrganicPlacement,
} from './contracts';

/** What a card is: a draft the planner can move, a draft that cannot move, a post, an idea. */
export type PieceKind = 'movable' | 'fixed' | 'post' | 'suggestion';

export function pieceKindOf(card: LiveBoardCard): PieceKind {
  switch (card.entity?.level) {
    case LIVE_ORGANIC_CARD_LEVEL.draft:
      return 'movable';
    case LIVE_ORGANIC_CARD_LEVEL.published:
      return 'post';
    case LIVE_ORGANIC_CARD_LEVEL.suggestion:
      return 'suggestion';
    default:
      return 'fixed';
  }
}

/** Whether a piece can publish, as the badge the Backend drew says it (the shared publish evaluator). */
export type Readiness = 'ready' | 'blocked' | 'unchecked' | 'failed' | 'published';

export function readinessOf(card: LiveBoardCard): Readiness | null {
  const level = card.entity?.level;
  if (level === LIVE_ORGANIC_CARD_LEVEL.suggestion) return null;
  if (level === LIVE_ORGANIC_CARD_LEVEL.published) return 'published';
  if (level === LIVE_ORGANIC_CARD_LEVEL.failed) return 'failed';
  const tone: LiveTone | undefined = card.tone;
  if (tone === 'good') return 'ready';
  if (tone === 'warning' || tone === 'bad') return 'blocked';
  return 'unchecked';
}

export type DisplayPiece = {
  card: LiveBoardCard;
  kind: PieceKind;
  readiness: Readiness | null;
  /** Set while a move to this day waits in the inbox: the day the piece sits on in the Backend's week. */
  movedFrom?: string;
};

export type DisplayDay = {
  key: string;
  label: string;
  tone: LiveTone | undefined;
  pieces: DisplayPiece[];
  /** Proposed placements of a week that was just planned, waiting in the inbox. */
  proposals: LiveOrganicPlacement[];
  isPast: boolean;
  isToday: boolean;
  /** A piece can be dropped here: a day that has not passed. */
  accepts: boolean;
};

export type WeekLayout = {
  days: DisplayDay[];
  /** Drafts with no day; null when there are none. */
  tray: DisplayDay | null;
  weekStart: string;
  counts: { ready: number; blocked: number };
};

export type PendingMoves = ReadonlyMap<string, { day: string }>;

const toPiece = (card: LiveBoardCard): DisplayPiece => ({
  card,
  kind: pieceKindOf(card),
  readiness: readinessOf(card),
});

/**
 * The week to draw. `today` (YYYY-MM-DD) decides which days still take a drop; `pending` lays a
 * move that waits in the inbox over the Backend's week (the piece shows on its new day, marked);
 * `proposals` are the placements of a freshly planned week, drawn as ghosts on their days.
 */
export function layoutWeek(
  data: BoardData,
  today: string,
  pending: PendingMoves = new Map(),
  proposals: readonly LiveOrganicPlacement[] = [],
): WeekLayout {
  const baseDay = (column: BoardData['columns'][number]): DisplayDay => ({
    key: column.key,
    label: column.label,
    tone: column.tone,
    pieces: column.cards.map(toPiece),
    proposals: proposals.filter((placement) => placement.day.slice(0, 10) === column.key),
    isPast: column.key !== LIVE_ORGANIC_UNSCHEDULED_COLUMN && column.key < today,
    isToday: column.key === today,
    accepts: column.key !== LIVE_ORGANIC_UNSCHEDULED_COLUMN && column.key >= today,
  });
  const all = data.columns.map(baseDay);
  const days = all.filter((day) => day.key !== LIVE_ORGANIC_UNSCHEDULED_COLUMN);
  let tray = all.find((day) => day.key === LIVE_ORGANIC_UNSCHEDULED_COLUMN) ?? null;

  for (const [draftId, move] of pending) {
    const source = [...days, ...(tray ? [tray] : [])].find((day) =>
      day.pieces.some((piece) => piece.card.id === draftId),
    );
    const target = days.find((day) => day.key === move.day);
    const piece = source?.pieces.find((candidate) => candidate.card.id === draftId);
    if (!source || !target || !piece || source === target) continue;
    source.pieces = source.pieces.filter((candidate) => candidate !== piece);
    target.pieces = [...target.pieces, { ...piece, movedFrom: source.key }];
  }
  if (tray && tray.pieces.length === 0) tray = null;

  const counted = [...days, ...(tray ? [tray] : [])].flatMap((day) => day.pieces);
  return {
    days,
    tray,
    weekStart: days[0]?.key ?? '',
    counts: {
      ready: counted.filter((piece) => piece.kind === 'movable' && piece.readiness === 'ready')
        .length,
      blocked: counted.filter(
        (piece) => piece.readiness === 'blocked' || piece.readiness === 'failed',
      ).length,
    },
  };
}

/** Why a drop is not a move, or null when it is one. */
export type DropRefusal = 'not_a_draft' | 'not_a_day' | 'day_passed' | 'same_day' | 'unknown_piece';

export function refusalOfDrop(
  layout: WeekLayout,
  draftId: string,
  dayKey: string,
): DropRefusal | null {
  const everyDay = [...layout.days, ...(layout.tray ? [layout.tray] : [])];
  const from = everyDay.find((day) => day.pieces.some((piece) => piece.card.id === draftId));
  const piece = from?.pieces.find((candidate) => candidate.card.id === draftId);
  if (!from || !piece) return 'unknown_piece';
  if (piece.kind !== 'movable') return 'not_a_draft';
  const target = layout.days.find((day) => day.key === dayKey);
  if (!target) return 'not_a_day';
  if (from.key === dayKey) return 'same_day';
  if (!target.accepts) return 'day_passed';
  return null;
}

/** Today as a person reads it on their own clock (the Backend judges it again in the brand's zone). */
export function localToday(now: Date = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}
