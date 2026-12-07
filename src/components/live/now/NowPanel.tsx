'use client';

// The Now tab: the brand's Now canvas (or an opened saved canvas), read through React Query and
// kept current by the realtime tail the shell mounts. V3.1: the canvas fills the stage the shell
// gives it (one screen, no page scroll); its share tools (present, share, client view) and the
// locked note moved to the header (LiveCanvasMenu, the source chip).

import type { LiveNowResponse } from '@continuum/contracts';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useLiveCanvas } from '@/lib/live/api';
import { LiveContextProvider, useLiveContext } from '../shell/LiveContext';
import { useRefreshOnLiveRefusal } from '../shell/useRefreshOnLiveRefusal';
import { LiveCanvasView } from './LiveCanvasView';

export function NowSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-4 p-4 lg:grid-cols-12" data-testid="live-now-skeleton">
      <Skeleton className="h-36 rounded-xl bg-muted/70 lg:col-span-12" />
      <Skeleton className="h-64 rounded-xl bg-muted/70 lg:col-span-8" />
      <Skeleton className="h-64 rounded-xl bg-muted/70 lg:col-span-4" />
      <Skeleton className="h-48 rounded-xl bg-muted/70 lg:col-span-4" />
      <Skeleton className="h-48 rounded-xl bg-muted/70 lg:col-span-4" />
    </div>
  );
}

type NowPanelProps = {
  initialNow?: LiveNowResponse | null;
  /** Fit the canvas to the stage (the Live page); a test or a narrow host may let it flow. */
  fit?: boolean;
};

export function NowPanel({ initialNow, fit = true }: NowPanelProps) {
  const t = useTranslations('dashboard');
  const context = useLiveContext();
  const query = useLiveCanvas(context.brandId, context.canvasId, initialNow);
  const refused = useRefreshOnLiveRefusal(query.error);

  if (query.isPending) return <NowSkeleton />;
  if (query.isError) {
    return (
      <div
        className="m-4 flex flex-col items-start gap-3 rounded-xl border border-border/80 bg-card p-6"
        role="alert"
        data-testid="live-now-error"
      >
        <p className="text-sm text-foreground">
          {refused ? t('live_now_not_enabled') : t('live_now_error')}
        </p>
        {refused ? null : (
          <Button variant="outline" size="sm" onClick={() => void query.refetch()}>
            {t('live_now_retry')}
          </Button>
        )}
      </div>
    );
  }

  const { canvas, modules } = query.data;
  return (
    <LiveContextProvider
      value={{ ...context, canvasLocked: canvas.locked, canvasTurn: canvas.turn }}
    >
      <LiveCanvasView
        fit={fit}
        modules={modules}
        order={canvas.moduleIds}
        canvasTurn={canvas.turn}
        canvasLocked={canvas.locked}
      />
    </LiveContextProvider>
  );
}
