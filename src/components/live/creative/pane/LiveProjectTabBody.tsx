'use client';

// A saved tab that is a creative project (a live_canvas_projects row) shows the ficha pane in
// place of its module board; every other tab draws its board as before. The projects list is read
// only while a saved tab is open, and a Backend without project tabs (not_deployed) or a failed
// read keeps the board.
//
// The tab index (../../index) lists what a tab's canvas publishes. The ficha is not a module board
// and has no LiveCanvasView to publish one, so the pane publishes an empty canvas for its tab:
// the index says the tab has no parts instead of reading it forever.

import { type ReactNode, Suspense, useEffect } from 'react';
import { useLiveProjects } from '@/lib/live/projects';
import type { CanvasLayerIndex } from '../../index/model';
import { publishTabIndex, tabIndexKey } from '../../index/store';
import { lazyPart } from '../../now/lazyPart';
import { LiveShimmer } from '../../states/LiveStates';

// The pane (the ficha, its proposal and its campaign) is a chunk of its own: most tabs are boards,
// and it reads with contracts' creative-workspace schemas, which stay out of Live's first load.
const CreativeProjectPanePart = lazyPart('CreativeProjectPane', () =>
  import('./CreativeProjectPane').then((loaded) => loaded.CreativeProjectPane),
);

/** What a ficha tab's index reads: no stream, no modules, no sections. */
const FICHA_TAB_INDEX: CanvasLayerIndex = {
  stream: { headline: null, latestTurn: null, sections: [] },
  modules: [],
  sectionLabels: {},
};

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
  const ficha = project ? canvasId : null;
  useEffect(() => {
    if (!ficha) return;
    return publishTabIndex(tabIndexKey(brandId, ficha), 'base', FICHA_TAB_INDEX);
  }, [brandId, ficha]);
  if (!project) return children;
  // Like the canvas it replaces: it fills the stage and scrolls inside it on desktop, the page
  // scrolls on a phone; a plain surface over the backdrop, as in the mockup.
  return (
    <div
      className="bg-[var(--live-chrome-app)] md:absolute md:inset-0 md:overflow-y-auto"
      data-testid="live-project-tab-body"
    >
      <Suspense fallback={<LiveShimmer className="m-5 h-48" />}>
        <CreativeProjectPanePart.Component brandId={brandId} project={project} />
      </Suspense>
    </div>
  );
}
