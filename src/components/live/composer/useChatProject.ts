'use client';

// The project tab this conversation makes creative in. Opening a project tab selects it, and so
// does answering "¿En qué pestaña lo armo?"; it stays selected on Ahora or any other tab, because
// the Backend keeps the conversation bound to that room. A conversation opened again with nothing
// selected goes on in the project it last filed a proposal in.

import type { LiveProject } from '@continuum/contracts';
import { useEffect, useRef, useState } from 'react';
import { useLiveProjects } from '@/lib/live/projects';
import {
  type CreativeAdjustDetail,
  LIVE_CREATIVE_ADJUST_EVENT,
  LIVE_PROJECT_SELECTED_EVENT,
  type ProjectSelectedDetail,
  subscribeCreative,
} from '../creative/events';

export type ChatProject = {
  project: LiveProject | null;
  /** The brand's project tabs; undefined while they are being read, empty when they cannot be. */
  projects: readonly LiveProject[] | undefined;
};

const NONE: readonly LiveProject[] = [];

export function useChatProject({
  brandId,
  sessionId,
  viewedCanvasId,
  enabled,
  needed,
  lastRoomId,
  onSelected,
  onAdjust,
}: {
  brandId: string;
  sessionId: string;
  viewedCanvasId: string | null;
  /** Only Live has project tabs: elsewhere nothing is read and nothing is selected. */
  enabled: boolean;
  /** The conversation holds a proposal, so its projects are read whatever tab is open. */
  needed: boolean;
  lastRoomId: string | null;
  /** A tab was picked or made in the chat. */
  onSelected: (detail: ProjectSelectedDetail) => void;
  /** "Ajustar" on a card. */
  onAdjust: (detail: CreativeAdjustDetail, project: LiveProject | null) => void;
}): ChatProject {
  const read = useLiveProjects(brandId, enabled && (needed || viewedCanvasId !== null));
  const known = enabled ? (read.data ?? (read.isError ? NONE : undefined)) : NONE;
  const conversation = `${brandId}\n${sessionId}`;
  const [selected, setSelected] = useState<{ conversation: string; project: LiveProject } | null>(
    null,
  );
  const viewed = known?.find((project) => project.canvasId === viewedCanvasId) ?? null;
  const viewedRef = useRef(viewed);
  viewedRef.current = viewed;
  const viewedProjectId = viewed?.canvasId;
  useEffect(() => {
    const project = viewedRef.current;
    if (viewedProjectId && project) setSelected({ conversation, project });
  }, [viewedProjectId, conversation]);

  const heard = useRef({ onSelected, onAdjust, known, conversation, brandId });
  heard.current = { onSelected, onAdjust, known, conversation, brandId };
  useEffect(() => {
    if (!enabled) return;
    const offSelected = subscribeCreative<ProjectSelectedDetail>(
      LIVE_PROJECT_SELECTED_EVENT,
      (detail) => {
        const now = heard.current;
        if (detail.project.brandId !== now.brandId) return;
        setSelected({ conversation: now.conversation, project: detail.project });
        now.onSelected(detail);
      },
    );
    const offAdjust = subscribeCreative<CreativeAdjustDetail>(
      LIVE_CREATIVE_ADJUST_EVENT,
      (detail) => {
        const now = heard.current;
        const project = now.known?.find((one) => one.canvasId === detail.canvasId) ?? null;
        if (project) setSelected({ conversation: now.conversation, project });
        now.onAdjust(detail, project);
      },
    );
    return () => {
      offSelected();
      offAdjust();
    };
  }, [enabled]);

  const project =
    (selected?.conversation === conversation ? selected.project : null) ??
    (lastRoomId ? known?.find((one) => one.roomId === lastRoomId) : null) ??
    null;
  return { project: enabled ? project : null, projects: known };
}
