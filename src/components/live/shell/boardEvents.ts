// A Live board the left menu opens (navigation v2, owner 2027-01-01 night): a section's «Live» row
// and each of its parts. With Live on screen the shell answers the window event — it opens the
// board and goes to the part — and marks it handled. From any other page the asker goes to
// `/dashboard?canvas=<id>` (or `?tab=execute`) with `&go=<part>`; the shell goes to the part once
// the board draws it, then drops the param, as Escucha's `?sheet=` does (../tools/events).

import type { TabIndexTarget } from '../index/model';

export const LIVE_OPEN_BOARD_EVENT = 'live:open-board';
export const LIVE_GO_PARAM = 'go';

/** A board a section opens: a starter board by id, or Ejecutar. */
export type LiveBoard = { kind: 'canvas'; canvasId: string } | { kind: 'execute' };

export type LiveBoardRequest = { board: LiveBoard; part?: TabIndexTarget | null };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ELEMENT_ID = /^[\w-]{1,80}$/;

/** A part as the `go` param writes it: `opening`, `module:<uuid>` or `element:<id>`. */
export function encodePart(target: TabIndexTarget): string {
  if (target.kind === 'opening') return 'opening';
  return `${target.kind}:${target.id}`;
}

/** The `go` param as a part, or null when it names none this page could hold. */
export function decodePart(raw: string | null | undefined): TabIndexTarget | null {
  if (!raw) return null;
  if (raw === 'opening') return { kind: 'opening' };
  const colon = raw.indexOf(':');
  if (colon < 0) return null;
  const kind = raw.slice(0, colon);
  const id = raw.slice(colon + 1);
  if (kind === 'module' && UUID.test(id)) return { kind: 'module', id };
  if (kind === 'element' && ELEMENT_ID.test(id)) return { kind: 'element', id };
  return null;
}

/** Where a board lives when Live is not on screen. */
export function liveBoardHref({ board, part }: LiveBoardRequest): string {
  const params = new URLSearchParams();
  if (board.kind === 'execute') params.set('tab', 'execute');
  else params.set('canvas', board.canvasId);
  if (part) params.set(LIVE_GO_PARAM, encodePart(part));
  return `/dashboard?${params.toString()}`;
}

/**
 * Asks a mounted Live shell to open a board (and go to one of its parts). True when one did; false
 * when Live is not on screen and the caller should go to `liveBoardHref(request)` instead.
 */
export function requestLiveBoard(request: LiveBoardRequest): boolean {
  if (typeof window === 'undefined') return false;
  const event = new CustomEvent<LiveBoardRequest>(LIVE_OPEN_BOARD_EVENT, {
    detail: request,
    cancelable: true,
  });
  return !window.dispatchEvent(event);
}

function isBoard(value: unknown): value is LiveBoard {
  if (!value || typeof value !== 'object') return false;
  const board = value as Partial<{ kind: string; canvasId: unknown }>;
  if (board.kind === 'execute') return true;
  return board.kind === 'canvas' && typeof board.canvasId === 'string' && UUID.test(board.canvasId);
}

/**
 * For the Live shell: opens what the menu asks for now (the event), and goes to the part a link
 * named on arrival (the `go` param, dropped from the address once read). Returns the cleanup.
 */
export function listenForLiveBoards({
  open,
  arrive,
}: {
  open: (request: LiveBoardRequest) => void;
  arrive: (part: TabIndexTarget) => void;
}): () => void {
  const onRequest = (event: Event) => {
    const detail = (event as CustomEvent<unknown>).detail as Partial<LiveBoardRequest> | null;
    if (!detail || !isBoard(detail.board)) return;
    event.preventDefault();
    const part = detail.part ? decodePart(encodePart(detail.part)) : null;
    open({ board: detail.board, part });
  };
  window.addEventListener(LIVE_OPEN_BOARD_EVENT, onRequest);
  const url = new URL(window.location.href);
  const raw = url.searchParams.get(LIVE_GO_PARAM);
  if (raw !== null) {
    url.searchParams.delete(LIVE_GO_PARAM);
    window.history.replaceState(
      window.history.state,
      '',
      `${url.pathname}${url.search}${url.hash}`,
    );
    const part = decodePart(raw);
    if (part) arrive(part);
  }
  return () => window.removeEventListener(LIVE_OPEN_BOARD_EVENT, onRequest);
}
