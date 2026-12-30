'use client';

// Which brand and canvas the Live page is showing, and how a module asks the shell to open a
// session or a conversation. Low-frequency UI context: no server data lives here (that is the
// React Query cache in src/lib/live/api.ts).

import type { LiveSessionRef } from '@continuum/contracts';
import { createContext, type ReactNode, useContext } from 'react';
import type { Audience } from '../execute/model';

export type LiveContextValue = {
  brandId: string;
  /** The canvas on screen: null is the brand's Now canvas. */
  canvasId: string | null;
  /** A locked canvas does not change with context; its modules cannot be pinned or removed. */
  canvasLocked: boolean;
  /** The canvas turn modules age against, when known. */
  canvasTurn?: number;
  /** The id of the canvas drawn once it is read (the Now canvas's own id too): what the board
   *  filter is applied to. */
  shownCanvasId?: string;
  /** No Backend behind the page (the gallery, a preview): pieces that would read on their own
   *  (suggestions, the filter) draw only what the cache already holds and never fetch. */
  offline?: boolean;
  /** The signed-in person: a module they place on Now lands in their layer (drawn there at once). */
  readerId?: string | null;
  onOpenSession?: (ref: LiveSessionRef) => void;
  /**
   * The view the reader gets: the client's for a member with the client role and for an owner or
   * admin previewing it (src/lib/live/clientView.ts); absent is the agency's. What the agency alone
   * has (calls, the review studio) is not drawn in the client's.
   */
  audience?: Audience;
};

const LiveCanvasContext = createContext<LiveContextValue | null>(null);

export function LiveContextProvider({
  value,
  children,
}: {
  value: LiveContextValue;
  children: ReactNode;
}) {
  return <LiveCanvasContext.Provider value={value}>{children}</LiveCanvasContext.Provider>;
}

/** The Live shell's context, or null outside it (a shared snapshot, a gallery, a print). */
export function useOptionalLiveContext(): LiveContextValue | null {
  return useContext(LiveCanvasContext);
}

export function useLiveContext(): LiveContextValue {
  const value = useContext(LiveCanvasContext);
  if (!value) throw new Error('useLiveContext must be used inside LiveContextProvider');
  return value;
}
