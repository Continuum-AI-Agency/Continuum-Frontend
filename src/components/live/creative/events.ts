// How the creative card and the tab picker reach the Live chat without holding it (LiveChat hears
// both through composer/useChatProject.ts):
//
//   live:creative-adjust     "Ajustar" on the card: the chat puts the cursor in the composer with
//                            the project named, so the next message revises this proposal.
//   live:project-selected    a project tab was picked (or made) in answer to "¿En qué pestaña lo
//                            armo?": the chat sends `context.canvasRoom` (canvasRoomOf) with every
//                            Jaina turn from then on, and the shell opens that tab.
//
// Both are window events, the pattern Ejecutar uses (execute/events.ts), so the shell and the chat
// subscribe once and the card stays a leaf.

import type { LiveProject } from '@continuum/contracts';

/**
 * The room in Canvas; without a session the reader's own conversation opens. The same path as
 * contracts' `creativeCanvasPath` (events.test.ts holds them equal), spelled here because that
 * one lives in organic/creative-workspace.ts, whose schemas would ride into Live's first load.
 */
export function creativeCanvasPath(roomId: string, sessionId?: string | null): string {
  const query = new URLSearchParams({ roomId, panes: 'chat,canvas' });
  if (sessionId) query.set('sessionId', sessionId);
  return `/organic?${query.toString()}`;
}

export const LIVE_CREATIVE_ADJUST_EVENT = 'live:creative-adjust';
export const LIVE_PROJECT_SELECTED_EVENT = 'live:project-selected';

export type CreativeAdjustDetail = {
  canvasId: string;
  proposalId: string;
  revision: number;
  title: string;
};

export type ProjectSelectedDetail = { project: LiveProject; created: boolean };

const fire = <T>(name: string, detail: T) => {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<T>(name, { detail }));
};

export const openCreativeAdjust = (detail: CreativeAdjustDetail): void =>
  fire(LIVE_CREATIVE_ADJUST_EVENT, detail);

export const announceProjectSelected = (detail: ProjectSelectedDetail): void =>
  fire(LIVE_PROJECT_SELECTED_EVENT, detail);

/** Calls back on each event; returns the unsubscribe. */
export function subscribeCreative<T>(name: string, onEvent: (detail: T) => void): () => void {
  const listener = (event: Event) => onEvent((event as CustomEvent<T>).detail);
  window.addEventListener(name, listener);
  return () => window.removeEventListener(name, listener);
}

/**
 * What a Jaina turn carries for the selected project tab (`context.canvasRoom` in the organic
 * Jaina branch's jaina-turn contract): the room the facade binds the conversation to each turn.
 */
export const canvasRoomOf = (project: Pick<LiveProject, 'roomId'>) => ({
  roomId: project.roomId,
  selection: [] as string[],
});

/**
 * The project's room in the Organic studio ("Abrir en Canvas"), for a surface that has not read the
 * project yet; once read, its `openUrl` is the link.
 */
export const canvasHrefOf = (roomId: string, sessionId: string | null = null): string =>
  creativeCanvasPath(roomId, sessionId);
