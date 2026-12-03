'use client';

// The Live page header. First line: the title and brand on the left, the page's tools on the
// right — the connection lights (F34), the inbox of pending changes (F14/F15), Watchman's settings
// (lane H) and the context meter (lane I). Each tool opens its own sheet or overlay. Second line:
// the Now / Sessions tabs. The notifications bell stays where it lives on every page, in the app
// header above.

import { useTranslations } from 'next-intl';
import { ContextMeterButton } from '@/components/live/context';
import { InboxCounter } from '@/components/live/inbox';
import { ConnectionLights } from '@/components/live/suggest';
import { WatchmanButton } from '@/components/live/watchman';
import { TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useLiveContext } from '../shell/LiveContext';

export type LiveTab = 'now' | 'sessions';

type LiveHeaderProps = {
  brandId: string;
  brandName: string;
  /** "Viewing <canvas>" when a saved canvas is open instead of Now. */
  canvasName?: string | null;
  /** Who is looking: the inbox marks their own proposals. */
  userId?: string | null;
  /** The inbox sheet, when the page opens it from elsewhere too. */
  inboxOpen?: boolean;
  onInboxOpenChange?: (open: boolean) => void;
};

export function LiveHeader({
  brandId,
  brandName,
  canvasName,
  userId,
  inboxOpen,
  onInboxOpenChange,
}: LiveHeaderProps) {
  const t = useTranslations('dashboard');
  const { onOpenSession } = useLiveContext();
  return (
    <header className="flex flex-col gap-3" data-testid="live-header">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="relative flex size-2" aria-hidden="true">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-primary/50 motion-reduce:animate-none" />
              <span className="relative inline-flex size-2 rounded-full bg-primary" />
            </span>
            <h1 className="text-xl font-semibold tracking-tight text-foreground">
              {t('live_title')}
            </h1>
          </div>
          <p className="mt-0.5 truncate text-sm text-muted-foreground">
            <span className="font-medium text-foreground/80">{brandName}</span>
            <span aria-hidden="true"> · </span>
            {canvasName ? t('live_canvases_viewing', { name: canvasName }) : t('live_subtitle')}
          </p>
        </div>
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="toolbar"
          aria-label={t('live_header_tools')}
          data-testid="live-header-tools"
        >
          <ConnectionLights brandId={brandId} />
          <InboxCounter
            brandId={brandId}
            {...(userId ? { currentUserId: userId } : {})}
            {...(onOpenSession ? { onOpenSession } : {})}
            {...(inboxOpen !== undefined ? { open: inboxOpen } : {})}
            {...(onInboxOpenChange ? { onOpenChange: onInboxOpenChange } : {})}
          />
          <WatchmanButton brandId={brandId} />
          <ContextMeterButton brandId={brandId} />
        </div>
      </div>
      <div className="border-b border-border/60">
        <TabsList variant="line" className="-mb-px" data-testid="live-tabs">
          <TabsTrigger value="now" data-testid="live-tab-now">
            {t('live_tab_now')}
          </TabsTrigger>
          <TabsTrigger value="sessions" data-testid="live-tab-sessions">
            {t('live_tab_sessions')}
          </TabsTrigger>
        </TabsList>
      </div>
    </header>
  );
}
