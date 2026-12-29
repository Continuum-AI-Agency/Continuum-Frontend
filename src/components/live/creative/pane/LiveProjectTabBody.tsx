'use client';

// A saved tab that is a creative project (a live_canvas_projects row) shows the ficha pane in
// place of its module board; every other tab draws its board as before. The projects list is read
// only while a saved tab is open, and a Backend without project tabs (not_deployed) or a failed
// read keeps the board.

import type { ReactNode } from 'react';
import { useLiveProjects } from '@/lib/live/projects';
import { CreativeProjectPane } from './CreativeProjectPane';

export function LiveProjectTabBody({
  brandId,
  canvasId,
  children,
}: {
  brandId: string;
  canvasId: string | null;
  /** The tab's module board. */
  children: ReactNode;
}) {
  const projects = useLiveProjects(brandId, Boolean(canvasId));
  const project = canvasId ? (projects.data?.find((p) => p.canvasId === canvasId) ?? null) : null;
  if (!project) return children;
  // Like the canvas it replaces: it fills the stage and scrolls inside it on desktop, the page
  // scrolls on a phone; a plain surface over the backdrop, as in the mockup.
  return (
    <div
      className="bg-[var(--live-chrome-app)] md:absolute md:inset-0 md:overflow-y-auto"
      data-testid="live-project-tab-body"
    >
      <CreativeProjectPane brandId={brandId} project={project} />
    </div>
  );
}
