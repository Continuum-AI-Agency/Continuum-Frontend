'use client';

// The Live page header — V3.1, the demo's `.chd`: one line over the canvas. On the left the
// title, the brand, the canvas being viewed and its source chip (live Now, a saved canvas, a
// locked one), then the Now / Sessions tabs. On the right the context meter (lane I), the inbox of
// pending changes (F14/F15), the "Chat" toggle that opens the chat drawer, and one "…" menu.
//
// The "…" menu holds everything that used to be a row of chips: the connection lights (F34),
// Watchman (lane H), the competition wall (F27), the trend radar (F35), live listening (F36), the
// brand's dates (F33), the agency tools (F41/F44/F43/F38/F42), the canvas's share tools (F39/F40:
// the client view switch, present, share, the email report) and "Rehacer con un gesto" (F28).
// Nothing was removed, only moved: the menu panel stays mounted while closed, so a tool's own
// sheet or overlay keeps working after the menu closes.
//
// In the client view (F40) the header keeps the title and what a client may open (the competition
// wall, present, the switch back); the inbox, the meter, the chat, the team's tools and the
// Sessions tab step out.

import type { LiveNowResponse } from '@continuum/contracts';
import { Link2, Lock, MessageSquare, MoreHorizontal } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { AgencyToolsButton } from '@/components/live/agency';
import { CompetitionButton } from '@/components/live/competition';
import { ContextMeterButton } from '@/components/live/context';
import { BrandDatesButton } from '@/components/live/events';
import { InboxCounter } from '@/components/live/inbox';
import { ListeningButton } from '@/components/live/listening';
import { CanvasShareActions, useExplainLevels } from '@/components/live/share';
import { ConnectionLights } from '@/components/live/suggest';
import { TrendsButton } from '@/components/live/trends';
import { WatchmanButton } from '@/components/live/watchman';
import { Button } from '@/components/ui/button';
import { TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useLiveCanvas } from '@/lib/live/api';
import { cn } from '@/lib/utils';
import { useLiveContext } from '../shell/LiveContext';

export type LiveTab = 'now' | 'sessions';

type LiveHeaderProps = {
  brandId: string;
  brandName: string;
  /** "Viewing <canvas>" when a saved canvas is open instead of Now. */
  canvasName?: string | null;
  /** Who is looking: the inbox marks their own proposals; the email report is theirs. */
  userId?: string | null;
  /** The Now read the server handed the page, so the header's canvas read is not a second one. */
  initialNow?: LiveNowResponse | null;
  /** The inbox sheet, when the page opens it from elsewhere too. */
  inboxOpen?: boolean;
  onInboxOpenChange?: (open: boolean) => void;
  /** Opens a saved canvas (the handoff stops, a call's session). */
  onOpenCanvas?: (canvasId: string) => void;
  /** The chat drawer beside the canvas. */
  chatOpen?: boolean;
  onChatOpenChange?: (open: boolean) => void;
  /** Opens the "Rehacer con un gesto" dialog (F28). */
  onRemake?: () => void;
};

/**
 * A disclosure, not a menu primitive: its panel stays mounted while closed so the tools inside
 * keep their own sheets open after it closes. It closes on Escape and on a press outside it.
 */
function HeaderMenu({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <Button
        variant="outline"
        size="icon-sm"
        aria-label={label}
        title={label}
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => setOpen((value) => !value)}
        className={cn(open && 'border-primary text-primary')}
        data-testid="live-header-menu"
      >
        <MoreHorizontal className="size-4" />
      </Button>
      <div
        hidden={!open}
        className={cn(
          'absolute top-full right-0 z-50 mt-1.5 w-[23rem] max-w-[calc(100vw-2rem)] flex-col gap-2 rounded-xl border border-border bg-popover p-2.5 text-popover-foreground shadow-lg',
          open ? 'flex' : 'hidden',
        )}
        data-testid="live-header-menu-panel"
      >
        {children}
      </div>
    </div>
  );
}

function MenuSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-1.5">
      <h2 className="px-0.5 text-[10.5px] font-semibold tracking-[0.07em] text-muted-foreground uppercase">
        {title}
      </h2>
      <div className="flex flex-wrap items-center gap-1.5">{children}</div>
    </section>
  );
}

/** The demo's `.src` chip: where this canvas comes from. */
function SourceChip({ kind, locked }: { kind: 'now' | 'saved' | null; locked: boolean }) {
  const t = useTranslations('dashboard');
  if (kind === null) return null;
  if (locked) {
    const note = t('live_canvases_locked_note');
    return (
      <span
        className="hidden min-w-0 max-w-64 items-center gap-1 truncate rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary md:inline-flex"
        title={note}
        data-testid="live-source-chip"
        data-source="locked"
      >
        <Lock className="size-3 shrink-0" aria-hidden="true" />
        <span className="truncate">{note}</span>
      </span>
    );
  }
  return (
    <span
      className="hidden shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary md:inline-flex"
      data-testid="live-source-chip"
      data-source={kind}
    >
      {kind === 'now' ? t('live_source_now') : t('live_source_saved')}
    </span>
  );
}

export function LiveHeader({
  brandId,
  brandName,
  canvasName,
  userId,
  initialNow,
  inboxOpen,
  onInboxOpenChange,
  onOpenCanvas,
  chatOpen = false,
  onChatOpenChange,
  onRemake,
}: LiveHeaderProps) {
  const t = useTranslations('dashboard');
  const { onOpenSession, canvasId } = useLiveContext();
  const { clientView } = useExplainLevels();
  const canvasRead = useLiveCanvas(brandId, canvasId, canvasId ? null : initialNow);
  const canvas = canvasRead.data?.canvas ?? null;
  const modules = canvasRead.data?.modules ?? [];

  return (
    <header
      className="flex min-h-12 shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-border/70 bg-background px-4 py-1.5 md:flex-nowrap md:py-0"
      data-testid="live-header"
    >
      {/* A phone gives the title and its tabs a row of their own and wraps the tools below it,
          right-aligned so "Chat" stays clear of the chat drawer it opens over the canvas' left
          side: at basis 0 the title row shrank under its unshrinkable tabs, which then lay
          beneath the tools and took no tap. */}
      <div className="flex min-w-0 flex-1 items-center gap-2.5 max-md:basis-full">
        <span className="flex shrink-0 items-center gap-1.5">
          <span className="relative flex size-2" aria-hidden="true">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-primary/50 motion-reduce:animate-none" />
            <span className="relative inline-flex size-2 rounded-full bg-primary" />
          </span>
          <h1 className="text-sm font-semibold tracking-tight text-foreground">
            {t('live_title')}
          </h1>
        </span>
        <p className="min-w-0 truncate text-[12.5px] text-muted-foreground">
          <span className="font-semibold text-foreground">{brandName}</span>
          <span aria-hidden="true"> · </span>
          {canvasName ? t('live_canvases_viewing', { name: canvasName }) : t('live_canvases_now')}
        </p>
        <SourceChip
          kind={canvas ? canvas.kind : canvasId ? 'saved' : 'now'}
          locked={Boolean(canvas?.kind === 'saved' && canvas.locked)}
        />
        <TabsList className="h-7 shrink-0 p-0.5" data-testid="live-tabs">
          <TabsTrigger value="now" className="h-6 px-2.5 text-xs" data-testid="live-tab-now">
            {t('live_tab_now')}
          </TabsTrigger>
          {clientView ? null : (
            <TabsTrigger
              value="sessions"
              className="h-6 px-2.5 text-xs"
              data-testid="live-tab-sessions"
            >
              {t('live_tab_sessions')}
            </TabsTrigger>
          )}
        </TabsList>
      </div>
      <div
        className="flex shrink-0 items-center gap-1.5 max-md:ml-auto"
        role="toolbar"
        aria-label={t('live_header_tools')}
        data-testid="live-header-tools"
      >
        {clientView ? null : (
          <>
            <ContextMeterButton brandId={brandId} />
            <InboxCounter
              brandId={brandId}
              {...(userId ? { currentUserId: userId } : {})}
              {...(onOpenSession ? { onOpenSession } : {})}
              {...(inboxOpen !== undefined ? { open: inboxOpen } : {})}
              {...(onInboxOpenChange ? { onOpenChange: onInboxOpenChange } : {})}
            />
            {onChatOpenChange ? (
              <Button
                variant={chatOpen ? 'default' : 'outline'}
                size="sm"
                className="h-8 gap-1.5 px-2.5 text-xs"
                aria-pressed={chatOpen}
                onClick={() => onChatOpenChange(!chatOpen)}
                data-testid="live-chat-toggle"
              >
                <MessageSquare className="size-3.5" aria-hidden="true" />
                {t('live_chat_toggle')}
              </Button>
            ) : null}
          </>
        )}
        <HeaderMenu label={t('live_header_menu')}>
          <MenuSection title={t('live_header_menu_tools')}>
            {clientView ? null : (
              <>
                <ConnectionLights brandId={brandId} />
                <WatchmanButton brandId={brandId} />
              </>
            )}
            <CompetitionButton brandId={brandId} />
            {clientView ? null : (
              <>
                {/* V3: the radar's "make a creative" shows credits and files inbox Actions, and
                    the listening feed proposes replies — the agency's tools, never the client's. */}
                <TrendsButton brandId={brandId} />
                <ListeningButton brandId={brandId} />
                <BrandDatesButton brandId={brandId} />
                {onOpenCanvas ? (
                  <AgencyToolsButton brandId={brandId} onOpenCanvas={onOpenCanvas} />
                ) : null}
              </>
            )}
          </MenuSection>
          {canvas || (!clientView && onRemake) ? (
            <MenuSection title={t('live_header_menu_canvas')}>
              {canvas ? (
                <CanvasShareActions
                  brandId={brandId}
                  userId={userId ?? null}
                  canvas={canvas}
                  modules={modules}
                  className="w-full"
                />
              ) : null}
              {!clientView && onRemake ? (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  onClick={onRemake}
                  data-testid="live-menu-remake"
                >
                  <Link2 />
                  {t('live_remake_menu')}
                </Button>
              ) : null}
            </MenuSection>
          ) : null}
        </HeaderMenu>
      </div>
    </header>
  );
}
