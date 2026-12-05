'use client';

// The Live page header. First line: the title and brand on the left, the page's tools on the
// right — the connection lights (F34), the inbox of pending changes (F14/F15), Watchman's settings
// (lane H), the context meter (lane I), and from V2 the competition wall (F27), the brand's dates
// (F33) and the agency tools (F41/F44/F43/F38; V3 adds a call in progress and the network
// benchmarks there), and from V3 the trend radar (F35) and live listening (F36). Each tool opens its
// own sheet or overlay. Second line:
// the Now / Sessions tabs. The notifications bell stays where it lives on every page, in the app
// header above.
//
// In the client view (F40) the header keeps the title and what a client may open (the competition
// wall); the inbox, Watchman, the connection lights, the trend radar, live listening, the context
// meter, the brand's dates, the agency tools and the Sessions tab are the team's and step out.

import { useTranslations } from 'next-intl';
import { AgencyToolsButton } from '@/components/live/agency';
import { CompetitionButton } from '@/components/live/competition';
import { ContextMeterButton } from '@/components/live/context';
import { BrandDatesButton } from '@/components/live/events';
import { InboxCounter } from '@/components/live/inbox';
import { ListeningButton } from '@/components/live/listening';
import { useExplainLevels } from '@/components/live/share';
import { ConnectionLights } from '@/components/live/suggest';
import { TrendsButton } from '@/components/live/trends';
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
  /** Opens a saved canvas (the handoff stops, a call's session). */
  onOpenCanvas?: (canvasId: string) => void;
};

export function LiveHeader({
  brandId,
  brandName,
  canvasName,
  userId,
  inboxOpen,
  onInboxOpenChange,
  onOpenCanvas,
}: LiveHeaderProps) {
  const t = useTranslations('dashboard');
  const { onOpenSession } = useLiveContext();
  const { clientView } = useExplainLevels();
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
          {clientView ? null : (
            <>
              <ConnectionLights brandId={brandId} />
              <InboxCounter
                brandId={brandId}
                {...(userId ? { currentUserId: userId } : {})}
                {...(onOpenSession ? { onOpenSession } : {})}
                {...(inboxOpen !== undefined ? { open: inboxOpen } : {})}
                {...(onInboxOpenChange ? { onOpenChange: onInboxOpenChange } : {})}
              />
              <WatchmanButton brandId={brandId} />
            </>
          )}
          <CompetitionButton brandId={brandId} />
          {clientView ? null : (
            <>
              {/* V3: the radar's "make a creative" shows credits and files inbox Actions, and the
                  listening feed proposes replies — the agency's tools, never the client view's. */}
              <TrendsButton brandId={brandId} />
              <ListeningButton brandId={brandId} />
              <ContextMeterButton brandId={brandId} />
              <BrandDatesButton brandId={brandId} />
              {onOpenCanvas ? (
                <AgencyToolsButton brandId={brandId} onOpenCanvas={onOpenCanvas} />
              ) : null}
            </>
          )}
        </div>
      </div>
      <div className="border-b border-border/60">
        <TabsList variant="line" className="-mb-px" data-testid="live-tabs">
          <TabsTrigger value="now" data-testid="live-tab-now">
            {t('live_tab_now')}
          </TabsTrigger>
          {clientView ? null : (
            <TabsTrigger value="sessions" data-testid="live-tab-sessions">
              {t('live_tab_sessions')}
            </TabsTrigger>
          )}
        </TabsList>
      </div>
    </header>
  );
}
