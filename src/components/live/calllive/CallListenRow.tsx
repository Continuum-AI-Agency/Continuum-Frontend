'use client';

// «Escuchar llamada» as the first row of Live's "…" (navigation v2, NV4 a, 2027-01-01): it left the
// bar. Operator and above start a call from it; the start dialog renders outside the menu, which
// closes on the press (CallStartHost). A viewer sees it grey, with the one line that says who can
// (owner 2026-12-30: one Live, roles are permissions); the brand's client never sees it (a call
// never reaches the client, 2026-12-17). While a call is live on the brand, on this computer or
// another, the row turns red, names the call and how long it has run, wears «EN VIVO» and opens
// the call's board; "…" itself wears a red dot (LiveHeader). The calls list is the one the tabs
// already read (same query), and only once the page is idle.

import type { LiveCallStream } from '@continuum/contracts';
import { useState } from 'react';
import { Radio } from '@/components/icons';
import { useBrandRole } from '@/lib/library/useBrandRole';
import { TopbarMenuItem } from '../header/TopbarMenu';
import { CallStartDialog } from './CallStartDialog';
import { type CallLiveCopy, callLiveCopy, useCallLiveLocale } from './copy';
import { useCallBoard, useCallBoards, useCallLiveSession, useLiveCallStreams } from './hooks';
import { useCallLiveSnapshot } from './session';
import { recognitionLang } from './speech';

const STARTERS = new Set(['owner', 'admin', 'operator']);
const MINUTE_MS = 60_000;

export type CallListenState = {
  /** hidden: the role is loading, unreadable or the client's; locked: a viewer; ready: starts calls. */
  access: 'hidden' | 'locked' | 'ready';
  /** The call live on the brand now, if any. */
  live: LiveCallStream | null;
};

/** Who the row is for, and the call live on the brand (the calls list reads once `enabled`). */
export function useCallListenState(brandId: string, enabled: boolean): CallListenState {
  // Widened as BoardPrivacy reads it: brand_role also answers `client`.
  const role: string | null | undefined = useBrandRole(brandId);
  const access: CallListenState['access'] =
    !role || role === 'client' ? 'hidden' : STARTERS.has(role) ? 'ready' : 'locked';
  const session = useCallLiveSession();
  const snapshot = useCallLiveSnapshot(session, brandId);
  const streams = useLiveCallStreams(brandId, enabled && access !== 'hidden');
  if (access === 'hidden') return { access, live: null };
  const mine =
    snapshot.stream && (snapshot.phase === 'listening' || snapshot.phase === 'ending')
      ? snapshot.stream
      : null;
  const live = mine ?? streams.data?.streams.find((stream) => stream.status === 'live') ?? null;
  return { access, live };
}

/** Whole minutes since the call started, at least one. */
export function callMinutes(startedAt: string, now: number = Date.now()): number {
  const started = Date.parse(startedAt);
  if (Number.isNaN(started)) return 1;
  return Math.max(1, Math.round((now - started) / MINUTE_MS));
}

const LIVE_ROW =
  'h-auto min-h-[44px] bg-[color-mix(in_oklab,var(--live-bad)_12%,transparent)] font-semibold text-[var(--live-bad-ink)] [&_svg]:text-[var(--live-bad)]';
const LIVE_PILL =
  'rounded-full bg-[var(--live-bad)] px-[6px] py-[2px] text-[10px] font-bold tracking-[0.06em] text-white';
const SUB_LINE = 'block truncate text-[11.5px] font-normal opacity-80';

export function CallListenRow({
  state,
  onStart,
  onOpenCanvas,
}: {
  state: CallListenState;
  onStart(): void;
  onOpenCanvas(canvasId: string): void;
}) {
  const copy: CallLiveCopy = callLiveCopy(useCallLiveLocale());
  if (state.access === 'hidden') return null;
  const live = state.live;
  if (live) {
    return (
      <TopbarMenuItem
        icon={<Radio />}
        className={LIVE_ROW}
        onClick={() => onOpenCanvas(live.canvasId)}
        trail={
          <span className={LIVE_PILL} data-testid="live-menu-call-pill">
            {copy.livePill}
          </span>
        }
        data-live="true"
        data-testid="live-menu-call"
      >
        <span className="block truncate">{copy.listen}</span>
        <span className={SUB_LINE}>{copy.liveSince(live.title, callMinutes(live.startedAt))}</span>
      </TopbarMenuItem>
    );
  }
  if (state.access === 'locked') {
    return (
      <TopbarMenuItem
        icon={<Radio />}
        className="h-auto min-h-[44px]"
        disabled
        data-editable="false"
        data-testid="live-menu-call"
      >
        <span className="block truncate">{copy.listen}</span>
        <span className={SUB_LINE}>{copy.listenRole}</span>
      </TopbarMenuItem>
    );
  }
  return (
    <TopbarMenuItem
      icon={<Radio className="text-[var(--live-bad)]" />}
      onClick={onStart}
      title={copy.listenTip}
      data-testid="live-menu-call"
    >
      {copy.listen}
    </TopbarMenuItem>
  );
}

export type CallStartHostProps = {
  brandId: string;
  open: boolean;
  onOpenChange(open: boolean): void;
  /** The saved board open on the page, offered as «El tablero abierto». */
  openBoard: { canvasId: string; name: string } | null;
  onOpenCanvas(canvasId: string): void;
  /** Live started listening on this computer: the page closes the chat so the board shows big. */
  onListening?: () => void;
};

/** The start dialog (1b / 11), outside the menu that asked for it. */
export function CallStartHost({
  brandId,
  open,
  onOpenChange,
  openBoard,
  onOpenCanvas,
  onListening,
}: CallStartHostProps) {
  const locale = useCallLiveLocale();
  const copy = callLiveCopy(locale);
  const session = useCallLiveSession();
  const snapshot = useCallLiveSnapshot(session, brandId);
  const boards = useCallBoards(brandId, open);
  const [chosenKept, setChosenKept] = useState<string | null>(null);
  const leftover = useCallBoard(brandId, open ? chosenKept : null);
  const support = session.support();
  const problem = snapshot.problem ? copy.problem[snapshot.problem] : null;

  return (
    <CallStartDialog
      copy={copy}
      open={open}
      onOpenChange={onOpenChange}
      boards={boards.data?.boards ?? []}
      openBoard={openBoard}
      leftoverOf={(canvasId) =>
        canvasId === chosenKept ? (leftover.data?.leftover ?? null) : null
      }
      onKeptChosen={setChosenKept}
      transcribes={support.transcribes}
      problem={open ? problem : null}
      starting={snapshot.phase === 'starting'}
      onStart={(input) =>
        void session
          .start({
            brandId,
            locale,
            lang: recognitionLang(
              locale,
              typeof navigator === 'undefined' ? undefined : navigator.language,
            ),
            ...input,
          })
          .then((ok) => {
            const stream = session.get().stream;
            if (!ok || !stream) return;
            onOpenChange(false);
            onOpenCanvas(stream.canvasId);
            onListening?.();
          })
      }
    />
  );
}
