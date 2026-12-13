'use client';

// The Now tab: the brand's Now canvas (or an opened saved canvas), read through React Query and
// kept current by the realtime tail the shell mounts. The canvas fills the stage the shell gives
// it and scrolls down inside it as answers add sections; its share tools (present, share, client
// view) and the locked note live in the header (LiveCanvasMenu, the source chip). Now draws its
// shared base first and the reader's personal layer below it (LiveCanvasView `layered`).
//
// A change to the canvas (a realtime fold, an op's answer, every module re-read at once) is drawn
// as a deferred value: React draws it in slices between frames, so a refresh of a 50-module canvas
// never blocks input or a frame (scripts/live-perf.ts). The first draw is immediate.
//
// The canvas draws once the renderers its modules use have loaded (they are chunks of their own,
// archetypes/registry): until then the skeleton stays, so the modules enter already drawn instead
// of a chart landing in each one mid-entrance. A later change that needs a renderer not loaded yet
// is a deferred draw, so the canvas on screen stays until it can draw the new one whole.

import type { LiveModule, LiveNowResponse } from '@continuum/contracts';
import { useTranslations } from 'next-intl';
import { type ReactNode, Suspense, use, useDeferredValue, useMemo } from 'react';
import { useLiveCanvas } from '@/lib/live/api';
import { useLiveCanvasReady } from '@/lib/liveVitals';
import { archetypesLoaded, preloadArchetypes } from '../archetypes/registry';
import { LiveContextProvider, useLiveContext } from '../shell/LiveContext';
import { useRefreshOnLiveRefusal } from '../shell/useRefreshOnLiveRefusal';
import { LiveError, LiveLoading, LiveShimmer } from '../states';
import { LiveCanvasView } from './LiveCanvasView';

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

function rendererSet(modules: readonly LiveModule[]) {
  const archetypes = [...new Set(modules.map((module) => module.archetype))].sort();
  return { key: archetypes.join(','), archetypes };
}

/** Loads the renderers these modules draw with; once it resolves the canvas draws at once. */
export function preloadCanvasRenderers(modules: readonly LiveModule[]): Promise<void> {
  const { key, archetypes } = rendererSet(modules);
  let loading = renderersLoading.get(key);
  if (!loading) {
    loading = preloadArchetypes(archetypes).then(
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
  const { key, archetypes } = rendererSet(modules);
  if (!renderersLoaded.has(key) && !archetypesLoaded(archetypes))
    use(preloadCanvasRenderers(modules));
  return children;
}

export function NowPanel({ initialNow, scroll = true }: NowPanelProps) {
  const t = useTranslations('dashboard');
  const context = useLiveContext();
  const query = useLiveCanvas(context.brandId, context.canvasId, initialNow);
  const refused = useRefreshOnLiveRefusal(query.error);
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

  // Speed in the field: the time until every module on screen at first paint has its answer.
  useLiveCanvasReady(data?.modules);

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
