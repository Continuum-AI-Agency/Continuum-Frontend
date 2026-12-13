'use client';

// The Now tab: the brand's Now canvas (or an opened saved canvas), read through React Query and
// kept current by the realtime tail the shell mounts. The canvas fills the stage the shell gives
// it and scrolls down inside it as answers add sections; its share tools (present, share, client
// view) and the locked note live in the header (LiveCanvasMenu, the source chip).

import type { LiveNowResponse } from '@continuum/contracts';
import { useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { useLiveCanvas } from '@/lib/live/api';
import { useLiveCanvasReady } from '@/lib/liveVitals';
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

export function NowPanel({ initialNow, scroll = true }: NowPanelProps) {
  const t = useTranslations('dashboard');
  const context = useLiveContext();
  const query = useLiveCanvas(context.brandId, context.canvasId, initialNow);
  const refused = useRefreshOnLiveRefusal(query.error);
  const canvasLocked = query.data?.canvas.locked ?? context.canvasLocked;
  const canvasTurn = query.data?.canvas.turn;
  const shownCanvasId = query.data?.canvas.id;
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
  useLiveCanvasReady(query.data?.modules);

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

  const { canvas, modules } = query.data;
  return (
    <LiveContextProvider value={value}>
      <LiveCanvasView lede scroll={scroll} modules={modules} order={canvas.moduleIds} />
    </LiveContextProvider>
  );
}
