'use client';

// Which brand and canvas the Live page is showing, and how a module asks the shell to open a
// session or a conversation. Low-frequency UI context: no server data lives here (that is the
// React Query cache in src/lib/live/api.ts).

import type { LiveSessionRef } from '@continuum/contracts';
import { createContext, type ReactNode, useContext } from 'react';

export type LiveContextValue = {
  brandId: string;
  /** The canvas on screen: null is the brand's Now canvas. */
  canvasId: string | null;
  /** A locked canvas does not change with context; its modules cannot be pinned or removed. */
  canvasLocked: boolean;
  /** The canvas turn modules age against, when known. */
  canvasTurn?: number;
  onOpenSession?: (ref: LiveSessionRef) => void;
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

export function useLiveContext(): LiveContextValue {
  const value = useContext(LiveCanvasContext);
  if (!value) throw new Error('useLiveContext must be used inside LiveContextProvider');
  return value;
}
