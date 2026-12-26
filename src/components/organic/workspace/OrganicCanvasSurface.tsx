'use client';

import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { CanvasRoomsTabs } from '@/components/ai-studio/CanvasRoomsTabs';
import { AppWindow, RotateCcw, Spinner, SquareArrowOutUpRight, Undo2 } from '@/components/icons';
import { Button, buttonVariants } from '@/components/ui/button';
import { useToast } from '@/components/ui/ToastProvider';
import { LazyFeatureMessages } from '@/i18n/LazyFeatureMessages';
import { cn } from '@/lib/utils';
import type { CanvasLeaseDeniedReason, CanvasLeaseStatus } from './canvasWriterLease';
import { useCanvasWriterLease } from './useCanvasWriterLease';
import { useProposalWindow } from './useProposalWindow';
import { useStudioWorkspace } from './useStudioWorkspace';
import { writeStudioUrlState } from './workspaceLayout';

// The canvas as one surface with two homes: a pane inside the Organic studio ('pane') and
// its own window ('window': a popped-out window or the standalone /organic/canvas entry).
// Either home mounts the live canvas only while it holds this brand's writer lease.

const StudioCanvas = dynamic(
  () => import('@/StudioCanvas/components/StudioCanvas').then((mod) => mod.StudioCanvas),
  { ssr: false },
);
export const preloadStudioCanvas = () => import('@/StudioCanvas/components/StudioCanvas');

// StudioCanvas reads the studio, library and forge catalogs. They are the AI Studio
// client's lazy scope, whose import graph is this same canvas.
const CANVAS_NAMESPACES = ['studio', 'library', 'forge', 'organic'] as const;

/** `/organic/canvas` beside the current Organic path, keeping any locale prefix. */
export function organicCanvasWindowHref(
  pathname: string,
  options: { roomId?: string | null; detached?: boolean },
): string {
  const base = pathname.replace(/\/organic(?:\/.*)?$/, '');
  const params = new URLSearchParams();
  if (options.roomId) params.set('roomId', options.roomId);
  if (options.detached) params.set('detached', '1');
  const query = params.toString();
  return `${base}/organic/canvas${query ? `?${query}` : ''}`;
}

export function canvasWindowName(brandId: string): string {
  return `continuum-organic-canvas-${brandId}`;
}

/**
 * Another window holds the canvas, so a save must be asked of it. Never while this window is
 * writing or handing over: then `flush` must stay the canvas's own save, or a handover would
 * "save" by asking itself and succeed without saving.
 */
export function holdsCanvasElsewhere(status: CanvasLeaseStatus, holderId: string | null): boolean {
  return holderId !== null && (status === 'yielded' || status === 'idle' || status === 'denied');
}

const DENIED_COPY = {
  unsaved: 'handoverUnsaved',
  busy: 'handoverBusy',
  timeout: 'handoverTimeout',
} as const satisfies Record<CanvasLeaseDeniedReason, string>;

type OrganicCanvasSurfaceProps = {
  brandId: string;
  home: 'pane' | 'window';
  /** Whether this home wants the canvas at all (a closed pane does not). */
  active?: boolean;
  initialRoomId?: string | null;
  /** Pane chrome (title, expand, close) rendered before the canvas's own actions. */
  toolbarStart?: ReactNode;
  /** A popped-out window opened by the Organic page closes itself when the canvas leaves. */
  closeWhenYielded?: boolean;
  onReturnToOrganic?: () => void;
};

export function OrganicCanvasSurface({
  brandId,
  home,
  active = true,
  initialRoomId,
  toolbarStart,
  closeWhenYielded = false,
  onReturnToOrganic,
}: OrganicCanvasSurfaceProps) {
  const uiText = useTranslations('organic.studioShell');
  const { show } = useToast();
  const workspace = useStudioWorkspace();
  const { flush, bindRoom, registerFlush } = workspace;
  const startRoomId = workspace.roomId ?? initialRoomId ?? null;
  const { snapshot, claim, release, setRoom, markHolderGone, requestHolderFlush } =
    useCanvasWriterLease({
      brandId,
      wanted: active,
      flush,
      initialRoomId: startRoomId,
    });
  const roomId = workspace.roomId ?? snapshot.roomId ?? startRoomId ?? undefined;
  const isWriter = snapshot.status === 'writer';
  const popupRef = useRef<Window | null>(null);
  useProposalWindow(brandId, home, popupRef);
  const [blockedHref, setBlockedHref] = useState<string | null>(null);

  // Rooms follow the writer: a room the holder moved to elsewhere becomes this window's
  // room, and this window's own moves are announced and recorded in the address bar.
  useEffect(() => {
    if (isWriter || !snapshot.roomId || snapshot.roomId === workspace.roomId) return;
    bindRoom(snapshot.roomId);
  }, [bindRoom, isWriter, snapshot.roomId, workspace.roomId]);

  useEffect(() => {
    if (!workspace.roomId) return;
    setRoom(workspace.roomId);
    writeStudioUrlState({ roomId: workspace.roomId });
  }, [setRoom, workspace.roomId]);

  useEffect(() => {
    if (active) void preloadStudioCanvas();
  }, [active]);

  // While another window holds the canvas, this window's chat still saves it before acting
  // (prepareTurn, run, place): its flush is routed to the holder.
  const canvasElsewhere = holdsCanvasElsewhere(snapshot.status, snapshot.holderId);
  useEffect(() => {
    if (!canvasElsewhere) return;
    return registerFlush(requestHolderFlush);
  }, [canvasElsewhere, registerFlush, requestHolderFlush]);

  // A popped-out window that loses the canvas has nothing left to show.
  useEffect(() => {
    if (closeWhenYielded && snapshot.status === 'yielded' && snapshot.holderId) window.close();
  }, [closeWhenYielded, snapshot.holderId, snapshot.status]);

  // Watching the popup's handle notices a closed window before its heartbeat goes stale.
  useEffect(() => {
    if (snapshot.status !== 'yielded') return;
    const timer = window.setInterval(() => {
      if (popupRef.current?.closed) {
        popupRef.current = null;
        markHolderGone();
      }
    }, 1_000);
    return () => window.clearInterval(timer);
  }, [markHolderGone, snapshot.status]);

  const switchRoom = useCallback(
    async (nextRoomId: string) => {
      if (nextRoomId === roomId) return;
      if (!(await flush())) {
        show({ title: uiText('canvasSaveFailed'), variant: 'error' });
        return;
      }
      bindRoom(nextRoomId);
    },
    [bindRoom, flush, roomId, show, uiText],
  );

  const popOut = useCallback(() => {
    const href = organicCanvasWindowHref(window.location.pathname, { roomId, detached: true });
    // Opened synchronously inside the click, or the browser treats it as an unsolicited
    // popup. The new window claims the canvas; this one saves and hands over on that claim.
    const handle = window.open(href, canvasWindowName(brandId), 'popup=yes,width=1440,height=900');
    if (!handle) {
      setBlockedHref(href);
      return;
    }
    setBlockedHref(null);
    popupRef.current = handle;
    handle.focus();
  }, [brandId, roomId]);

  const focusCanvasWindow = useCallback(() => {
    if (popupRef.current && !popupRef.current.closed) popupRef.current.focus();
    else window.open('', canvasWindowName(brandId))?.focus();
  }, [brandId]);

  const returnToOrganic = useCallback(async () => {
    if (!(await flush())) {
      show({ title: uiText('canvasSaveFailed'), variant: 'error' });
      return;
    }
    release({ handBack: true });
    onReturnToOrganic?.();
  }, [flush, onReturnToOrganic, release, show, uiText]);

  return (
    <div
      className="flex h-full min-h-0 w-full flex-col bg-background"
      data-canvas-lease={snapshot.status}
    >
      <div className="flex min-h-10 shrink-0 items-center gap-2 border-b px-2">
        {toolbarStart}
        <div className="min-w-0 flex-1 overflow-x-auto">
          {isWriter ? (
            <CanvasRoomsTabs
              brandProfileId={brandId}
              activeRoomId={roomId}
              onRoomChange={(next) => void switchRoom(next)}
            />
          ) : null}
        </div>
        {isWriter && home === 'pane' ? (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={popOut}
            aria-label={uiText('popOutCanvas')}
            title={uiText('popOutCanvas')}
          >
            <AppWindow />
          </Button>
        ) : null}
        {isWriter && home === 'window' ? (
          <Button type="button" variant="outline" size="sm" onClick={() => void returnToOrganic()}>
            <Undo2 />
            {uiText('returnToOrganic')}
          </Button>
        ) : null}
      </div>

      {blockedHref ? (
        <div
          role="alert"
          className="flex shrink-0 flex-wrap items-center gap-2 border-b bg-muted/50 px-3 py-2 text-sm"
        >
          <span className="font-medium">{uiText('popupBlockedTitle')}</span>
          <span className="text-muted-foreground">{uiText('popupBlockedBody')}</span>
          <a
            href={blockedHref}
            target={canvasWindowName(brandId)}
            rel="opener"
            className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'ml-auto')}
            onClick={() => setBlockedHref(null)}
          >
            <SquareArrowOutUpRight />
            {uiText('openInNewTab')}
          </a>
          <Button type="button" variant="ghost" size="sm" onClick={() => setBlockedHref(null)}>
            {uiText('dismiss')}
          </Button>
        </div>
      ) : null}

      <div className="relative min-h-0 flex-1 overflow-hidden">
        {isWriter ? (
          <LazyFeatureMessages
            scope="app/[locale]/(post-auth)/ai-studio/AIStudioClient.tsx"
            namespaces={CANVAS_NAMESPACES}
            preload={preloadStudioCanvas}
            loading={<CanvasPending label={uiText('canvasConnecting')} />}
          >
            <StudioCanvas embedded brandProfileId={brandId} initialRoomId={roomId} />
          </LazyFeatureMessages>
        ) : snapshot.status === 'denied' ? (
          <CanvasNotice
            title={uiText(DENIED_COPY[snapshot.deniedReason ?? 'busy'])}
            actions={
              <Button type="button" size="sm" onClick={claim}>
                <RotateCcw />
                {uiText('retry')}
              </Button>
            }
          />
        ) : snapshot.status === 'yielded' || (snapshot.status === 'idle' && snapshot.holderId) ? (
          <CanvasNotice
            title={home === 'pane' ? uiText('canvasDetachedTitle') : uiText('canvasMovedTitle')}
            body={uiText('canvasDetachedBody')}
            actions={
              <>
                {home === 'pane' ? (
                  <Button type="button" variant="outline" size="sm" onClick={focusCanvasWindow}>
                    <AppWindow />
                    {uiText('focusCanvasWindow')}
                  </Button>
                ) : null}
                <Button type="button" size="sm" onClick={claim}>
                  {home === 'pane' ? uiText('bringCanvasBack') : uiText('editHereInstead')}
                </Button>
              </>
            }
          />
        ) : (
          <CanvasPending label={uiText('canvasConnecting')} />
        )}
      </div>
    </div>
  );
}

function CanvasPending({ label }: { label: string }) {
  return (
    <div
      role="status"
      className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground"
    >
      <Spinner className="size-4 animate-spin" aria-hidden="true" />
      {label}
    </div>
  );
}

function CanvasNotice({
  title,
  body,
  actions,
}: {
  title: string;
  body?: string;
  actions: ReactNode;
}) {
  return (
    <div className="flex h-full items-center justify-center p-6">
      <div className="flex max-w-sm flex-col items-center gap-3 rounded-lg border bg-card p-6 text-center shadow-sm">
        <AppWindow className="size-6 text-muted-foreground" aria-hidden="true" />
        <p className="text-sm font-medium">{title}</p>
        {body ? <p className="text-sm text-muted-foreground">{body}</p> : null}
        <div className="flex flex-wrap justify-center gap-2">{actions}</div>
      </div>
    </div>
  );
}
