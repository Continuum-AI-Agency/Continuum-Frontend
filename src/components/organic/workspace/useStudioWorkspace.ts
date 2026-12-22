'use client';

import { useCreativeWorkspace } from '@/components/organic/CreativeWorkspaceContext';
import type { StudioPane } from './workspaceLayout';

// The shell's one seam onto the creative workspace context (chat session, canvas room,
// canvas flush, focus requests). Outside a provider every operation degrades to a safe
// local default, so a shell piece rendered alone (a test, a standalone page before the
// provider mounts) never throws.

export type StudioWorkspace = {
  sessionId: string | undefined;
  roomId: string | undefined;
  surface: StudioPane | undefined;
  bindSession: (sessionId: string) => void;
  bindRoom: (roomId: string) => void;
  flush: () => Promise<boolean>;
  /** Makes `fn` the canvas save behind `flush`; returns the unregister. */
  registerFlush: (fn: () => Promise<boolean>) => () => void;
  focus: (surface: StudioPane) => void;
};

const nothingToSave = async () => true;
const ignore = () => undefined;
const noRegistration = () => ignore;

export function useStudioWorkspace(): StudioWorkspace {
  const workspace = useCreativeWorkspace();
  return {
    sessionId: workspace?.sessionId,
    roomId: workspace?.roomId,
    surface: workspace?.surface,
    bindSession: workspace?.bindSession ?? ignore,
    bindRoom: workspace?.bindRoom ?? ignore,
    flush: workspace?.flush ?? nothingToSave,
    registerFlush: workspace?.registerFlush ?? noRegistration,
    focus: workspace?.focus ?? ignore,
  };
}
