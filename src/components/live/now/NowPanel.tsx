'use client';

// The Now tab: the brand's Now canvas (or an opened saved canvas), read through React Query and
// kept current by the realtime tail the shell mounts. The canvas fills the stage the shell gives
// it and scrolls down inside it as answers add sections; its share tools (present, share, client
// view) and the locked note live in the header (LiveCanvasMenu, the source chip). Now draws its
// shared base first and the reader's personal layer below it (LiveCanvasView `layered`).
//
// Now stays current while open (useNowStaysCurrent): it asks for its board again every few minutes
// while visible, which has the Backend read its stale modules again; nothing new is drawn.
//
// A change to the canvas (a realtime fold, an op's answer, every module re-read at once) is drawn
// as a deferred value: React draws it in slices between frames, so a refresh of a 50-module canvas
// never blocks input or a frame (scripts/live-perf.ts). The first draw is immediate.
//
// The canvas draws once the renderers its first paint draws with have loaded (they are chunks of
// their own, archetypes/registry): until then the skeleton stays, so the modules enter already drawn
// instead of a chart landing in each one mid-entrance. A module drawn as a visual form needs its
// renderer only for "Ver datos", so the canvas never waits on it (its body loads it behind the
// form): with every module a form, the first draw is immediate. A later change that needs a
// renderer not loaded yet is a deferred draw, so the canvas on screen stays until it can draw the
// new one whole.

import {
  LIVE_COMPOSED_VIEW_TYPE,
  type LiveArchetype,
  type LiveModule,
  type LiveNowResponse,
} from '@continuum/contracts';
import { useTranslations } from 'next-intl';
import { type ReactNode, Suspense, use, useDeferredValue, useMemo } from 'react';
import { useLiveCanvas } from '@/lib/live/api';
import { useLiveCanvasReady } from '@/lib/liveVitals';
import { archetypesLoaded, preloadArchetypes } from '../archetypes/registry';
import { candidatesFor, shapeOfModule } from '../forms/choose';
import { LiveContextProvider, useLiveContext } from '../shell/LiveContext';
import { useRefreshOnLiveRefusal } from '../shell/useRefreshOnLiveRefusal';
import { LiveError, LiveLoading, LiveShimmer } from '../states/LiveStates';
import { canvasPartsToLoad, LiveCanvasView } from './LiveCanvasView';
import { useNowStaysCurrent } from './useNowStaysCurrent';

export function NowSkeleton() {
  return (
    <LiveLoading
      className="grid grid-cols-1 gap-4 p-4 lg:grid-cols-12"
      data-testid="live-now-skeleton"
    >
      <LiveShimmer className="h-36 lg:col-span-12" />
      <LiveShimmer className="h-64 lg:col-span-8" />
      <LiveShimmer className="h-64 lg:col-span-4" />
      <LiveShimmer className="h-48 lg:col-span-4" />
      <LiveShimmer className="h-48 lg:col-span-4" />
    </LiveLoading>
  );
}

type NowPanelProps = {
  initialNow?: LiveNowResponse | null;
  /** The canvas scrolls inside the stage (the Live page); a test or a narrow host may let it flow. */
  scroll?: boolean;
};

/** Renderer sets already loaded, and the loads in flight, by their sorted archetype list. */
const renderersLoaded = new Set<string>();
const renderersLoading = new Map<string, Promise<void>>();

/** True when a module's first paint is its archetype's renderer, not a visual form (VisualCard
 *  draws a ready module whose shape a form can draw; a composed view may fall back to its renderer). */
function drawsWithRenderer(module: LiveModule): boolean {
  if (module.envelope.status !== 'ready') return false;
  if (module.type === LIVE_COMPOSED_VIEW_TYPE) return true;
  const shape = shapeOfModule(module);
  return !shape || candidatesFor(shape).length === 0;
}

/** The archetypes whose renderers the canvas's first paint draws with, sorted. */
export function firstPaintArchetypes(modules: readonly LiveModule[]): LiveArchetype[] {
  return [...new Set(modules.filter(drawsWithRenderer).map((module) => module.archetype))].sort();
}

function rendererSet(modules: readonly LiveModule[]) {
  const archetypes = firstPaintArchetypes(modules);
  // A module with a body of its own (the week board, the campaign board, the creative wall) or a
  // compared pair waits for that chunk the same way.
  const bodies = canvasPartsToLoad(modules);
  const key = [...archetypes, ...bodies.map((body) => body.name)].join(',');
  return { key, archetypes, bodies };
}

/** Loads the renderers these modules draw their first paint with; then the canvas draws at once. */
export function preloadCanvasRenderers(modules: readonly LiveModule[]): Promise<void> {
  const { key, archetypes, bodies } = rendererSet(modules);
  let loading = renderersLoading.get(key);
  if (!loading) {
    loading = Promise.all([
      preloadArchetypes(archetypes),
      ...bodies.map((body) => body.preload()),
    ]).then(
      () => {
        renderersLoaded.add(key);
      },
      () => {
        // A chunk that failed is fetched again by the module that draws it (its own placeholder).
        renderersLoading.delete(key);
      },
    );
    renderersLoading.set(key, loading);
  }
  return loading;
}

/** Holds its children until the renderers these modules draw with have loaded. */
function RenderersReady({
  modules,
  children,
}: {
  modules: readonly LiveModule[];
  children: ReactNode;
}) {
  const { key, archetypes, bodies } = rendererSet(modules);
  if (!renderersLoaded.has(key) && !(archetypesLoaded(archetypes) && bodies.length === 0))
    use(preloadCanvasRenderers(modules));
  return children;
}

export function NowPanel({ initialNow, scroll = true }: NowPanelProps) {
  const t = useTranslations('dashboard');
  const context = useLiveContext();
  const query = useLiveCanvas(context.brandId, context.canvasId, initialNow);
  const refused = useRefreshOnLiveRefusal(query.error);
  // Now (not an opened saved board) asks for its board again while open: its stale reads renew.
  useNowStaysCurrent(query.refetch, context.canvasId === null && !refused);
  const data = useDeferredValue(query.data);
  const canvasLocked = data?.canvas.locked ?? context.canvasLocked;
  const canvasTurn = data?.canvas.turn;
  const shownCanvasId = data?.canvas.id;
  // One value per lock/turn/canvas: a fold that changes a module leaves every frame's context alone.
  const value = useMemo(
    () => ({
      ...context,
      canvasLocked,
      ...(canvasTurn === undefined ? {} : { canvasTurn }),
      ...(shownCanvasId === undefined ? {} : { shownCanvasId }),
    }),
    [context, canvasLocked, canvasTurn, shownCanvasId],
  );

  // Speed in the field: the time until every module on screen at first paint has its answer, for
  // the visit's first canvas and for every canvas opened after it.
  useLiveCanvasReady(data?.modules, {
    target: context.canvasId ?? 'now',
    shown: data ? (data.canvas.kind === 'now' ? 'now' : data.canvas.id) : undefined,
  });

  if (query.isPending) return <NowSkeleton />;
  if (query.isError) {
    // A refusal (Live is off for the brand) never retries: the page re-renders once instead.
    return (
      <LiveError
        className="m-4"
        data-testid="live-now-error"
        onRetry={refused ? undefined : () => void query.refetch()}
        reason={refused ? t('live_now_not_enabled') : t('live_now_error')}
        retryLabel={t('live_now_retry')}
      />
    );
  }

  // The query answered a moment ago and its deferred draw is on its way.
  if (!data) return <NowSkeleton />;
  const { canvas, modules } = data;
  return (
    <LiveContextProvider value={value}>
      <Suspense fallback={<NowSkeleton />}>
        <RenderersReady modules={modules}>
          <LiveCanvasView lede layered scroll={scroll} modules={modules} order={canvas.moduleIds} />
        </RenderersReady>
      </Suspense>
    </LiveContextProvider>
  );
}
