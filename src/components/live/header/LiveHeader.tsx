'use client';

// The Live page header — V3.1, the demo's `.chd`: one line over the canvas. On the left the brand,
// the canvas being viewed (or "Sesiones"), who sees it when it is a saved board (Privado / Toda la
// cuenta, switchable by its maker — BoardPrivacy.tsx; nothing on Now) and its source chip (En
// vivo, a saved canvas, a frozen one: a snowflake, never the privacy lock). On the right the context meter (lane I), the "Chat" toggle that opens the chat drawer, the
// bell (the inbox of pending changes, F14/F15, with its unread badge) and one "…" menu.
//
// The "…" menu holds everything else. First the page's own places: "Guardar este lienzo", "Todos
// los módulos" (the gallery) and "Sesiones" (the conversations that fed the canvas; `?tab=sessions`
// still lands there). Then the tools that used to be a row of chips: the connection lights (F34),
// Watchman (lane H), the competition wall (F27; its badge is one fresh-count read), the trend radar
// (F35), live listening (F36), the brand's dates (F33), the agency tools (F41/F44/F43/F38/F42),
// the canvas's share tools (F39: present, share, the client link, the PDF, the email report)
// and "Rehacer con un gesto" (F28).
// Nothing was removed, only moved: the menu panel stays mounted while closed, so a tool's own
// sheet or overlay keeps working after the menu closes.
//
// Speed: the header never competes with the canvas's first paint. The meter and the bell (the
// only badges in sight) read once the browser goes idle after the canvas painted, behind
// size-stable placeholders; the tools in the "…" menu read nothing until the person reaches for
// the menu (hover, focus or open), since their badges only show inside it. A tool that polls does
// so through React Query's refetchInterval, which pauses while the tab is hidden.

import type { LiveNowResponse } from '@continuum/contracts';
import {
  History,
  LayoutGrid,
  Link2,
  MessageSquare,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  Save,
  Snowflake,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import {
  createContext,
  type ReactNode,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { useLiveCanvas } from '@/lib/live/api';
import { useAfterIdle } from '@/lib/live/useAfterIdle';
import { cn } from '@/lib/utils';
import { LiveBackdropPicker } from '../backdrop/LiveBackdropPicker';
import { BoardPrivacyHeaderControl } from '../canvases/BoardPrivacy';
import { lazyPart, preloadWhenIdle } from '../now/lazyPart';
import { COARSE_TAP } from '../now/touchTarget';
import { useLiveContext } from '../shell/LiveContext';
import { LiveLanguageToggle } from './LiveLanguageToggle';

// Nothing the header draws after the canvas is in its first-load JS: the meter and the bell (drawn
// once idle), the menu's tools (drawn once reached), its share tools and the save dialog are chunks
// of their own, loaded when idle or on a reach for the menu. The share tools and the dialog are
// drawn only once reached or opened, so a first paint never waits on them.
const ContextMeterPart = lazyPart('ContextMeterButton', () =>
  import('@/components/live/context/ContextMeterButton').then(
    (loaded) => loaded.ContextMeterButton,
  ),
);
const InboxCounterPart = lazyPart('InboxCounter', () =>
  import('@/components/live/inbox/InboxCounter').then((loaded) => loaded.InboxCounter),
);
const HeaderToolsPart = lazyPart('HeaderTools', () =>
  import('./HeaderTools').then((loaded) => loaded.HeaderTools),
);
const CanvasSharePart = lazyPart('CanvasShareActions', () =>
  import('@/components/live/share/CanvasShareActions').then((loaded) => loaded.CanvasShareActions),
);
const SaveCanvasDialogPart = lazyPart('SaveCanvasDialog', () =>
  import('../canvases/CanvasNameDialog').then((loaded) => loaded.SaveCanvasDialog),
);
const MENU_PARTS = [HeaderToolsPart, CanvasSharePart, SaveCanvasDialogPart];
preloadWhenIdle([ContextMeterPart, InboxCounterPart, ...MENU_PARTS]);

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
  /** The left column (Ahora + Lienzos): hidden, the page is only the chat and the canvas. */
  sidebarOpen?: boolean;
  onSidebarOpenChange?: (open: boolean) => void;
  /** The chat drawer beside the canvas. */
  chatOpen?: boolean;
  onChatOpenChange?: (open: boolean) => void;
  /** Opens the "Rehacer con un gesto" dialog (F28). */
  onRemake?: () => void;
  /** The view under the header: the canvas, or Sessions (opened from the "…" menu). */
  tab?: LiveTab;
  onShowSessions?: () => void;
};

const CloseMenu = createContext<() => void>(() => undefined);

/** The meter's place while it waits for idle and its chunk: the same size, so nothing shifts. */
function ContextMeterPlaceholder() {
  return (
    <span
      aria-hidden="true"
      className="inline-flex h-7 w-[6.75rem] shrink-0 rounded-md border border-border/70 bg-muted/40"
      data-testid="context-meter-placeholder"
    />
  );
}

/** The bell's place while it waits for idle and its chunk. */
function InboxCounterPlaceholder() {
  return (
    <span
      aria-hidden="true"
      className="inline-flex size-7 shrink-0 rounded-md border border-border/70 bg-muted/40"
      data-testid="inbox-counter-placeholder"
    />
  );
}

/**
 * A disclosure, not a menu primitive: its panel stays mounted while closed so the tools inside
 * keep their own sheets open after it closes. It closes on Escape, on a press outside it, and when
 * one of its own entries (MenuEntry) is chosen.
 */
function HeaderMenu({
  label,
  onReach,
  children,
}: {
  label: string;
  /** The person reached for the menu (hover, focus or open): its tools may start reading. */
  onReach?: () => void;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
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
        onPointerEnter={onReach}
        onFocus={onReach}
        onClick={() => {
          onReach?.();
          setOpen((value) => !value);
        }}
        className={cn(COARSE_TAP, open && 'border-primary text-primary')}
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
        <CloseMenu.Provider value={close}>{children}</CloseMenu.Provider>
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

const ENTRY =
  'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] text-foreground transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none';

/** One of the page's own places at the top of the menu: choosing it closes the menu. */
function MenuEntry({
  icon,
  label,
  onSelect,
  href,
  testId,
}: {
  icon: ReactNode;
  label: string;
  onSelect?: () => void;
  href?: string;
  testId: string;
}) {
  const close = useContext(CloseMenu);
  if (href) {
    return (
      <Link href={href} className={ENTRY} onClick={close} data-testid={testId}>
        {icon}
        <span className="flex-1">{label}</span>
      </Link>
    );
  }
  return (
    <button
      type="button"
      className={ENTRY}
      onClick={() => {
        close();
        onSelect?.();
      }}
      data-testid={testId}
    >
      {icon}
      <span className="flex-1">{label}</span>
    </button>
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
        data-source="frozen"
      >
        <Snowflake className="size-3 shrink-0" aria-hidden="true" />
        <span className="truncate">{note}</span>
      </span>
    );
  }
  return (
    <span
      className="hidden shrink-0 items-center gap-1.5 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary md:inline-flex"
      data-testid="live-source-chip"
      data-source={kind}
    >
      {kind === 'now' ? (
        <span className="relative flex size-1.5" aria-hidden="true">
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-primary/50 motion-reduce:animate-none" />
          <span className="relative inline-flex size-1.5 rounded-full bg-primary" />
        </span>
      ) : null}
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
  sidebarOpen = true,
  onSidebarOpenChange,
  chatOpen = false,
  onChatOpenChange,
  onRemake,
  tab = 'now',
  onShowSessions,
}: LiveHeaderProps) {
  const t = useTranslations('dashboard');
  const { onOpenSession, canvasId } = useLiveContext();
  const canvasRead = useLiveCanvas(brandId, canvasId, canvasId ? null : initialNow);
  const canvas = canvasRead.data?.canvas ?? null;
  const modules = canvasRead.data?.modules ?? [];
  const [saving, setSaving] = useState(false);
  const idle = useAfterIdle();
  const [toolsReached, setToolsReached] = useState(false);
  const reachTools = useCallback(() => {
    for (const part of MENU_PARTS) part.preload().catch(() => undefined);
    setToolsReached(true);
  }, []);
  const inSessions = tab === 'sessions';
  const places = onOpenCanvas || onShowSessions;

  return (
    <header
      className="flex min-h-12 shrink-0 flex-wrap items-center gap-x-2.5 gap-y-1.5 border-b border-border/70 bg-background px-4 py-1.5 md:flex-nowrap md:py-0"
      data-testid="live-header"
    >
      {/* The page's name for assistive tech; the line itself reads like the demo's. */}
      <h1 className="sr-only">{t('live_title')}</h1>
      {onSidebarOpenChange ? (
        <Button
          variant="ghost"
          size="icon-sm"
          className={cn('-ml-1.5 shrink-0 text-muted-foreground hover:text-foreground', COARSE_TAP)}
          aria-label={sidebarOpen ? t('live_sidebar_hide') : t('live_sidebar_show')}
          title={sidebarOpen ? t('live_sidebar_hide') : t('live_sidebar_show')}
          aria-expanded={sidebarOpen}
          aria-controls="live-sidebar"
          onClick={() => onSidebarOpenChange(!sidebarOpen)}
          data-testid="live-sidebar-toggle"
        >
          {sidebarOpen ? (
            <PanelLeftClose className="size-4" aria-hidden="true" />
          ) : (
            <PanelLeftOpen className="size-4" aria-hidden="true" />
          )}
        </Button>
      ) : null}
      {/* On a phone a line too long for one row wraps the tools to a row of their own,
          right-aligned so "Chat" stays clear of the drawer it opens over the canvas' left side. */}
      <p
        className="min-w-0 truncate text-[12.5px] text-muted-foreground"
        data-testid="live-header-title"
      >
        <span className="font-semibold text-foreground">{brandName}</span>
        <span aria-hidden="true"> · </span>
        {inSessions ? t('live_tab_sessions') : (canvasName ?? t('live_canvases_now'))}
      </p>
      {!inSessions && canvas?.kind === 'saved' ? (
        <BoardPrivacyHeaderControl brandId={brandId} canvas={canvas} />
      ) : null}
      {inSessions ? null : (
        <SourceChip
          kind={canvas ? canvas.kind : canvasId ? 'saved' : 'now'}
          locked={Boolean(canvas?.kind === 'saved' && canvas.locked)}
        />
      )}
      <div
        className="ml-auto flex shrink-0 items-center gap-1.5"
        role="toolbar"
        aria-label={t('live_header_tools')}
        data-testid="live-header-tools"
      >
        {idle ? (
          <Suspense fallback={<ContextMeterPlaceholder />}>
            <ContextMeterPart.Component brandId={brandId} />
          </Suspense>
        ) : (
          <ContextMeterPlaceholder />
        )}
        {onChatOpenChange ? (
          <Button
            variant={chatOpen ? 'default' : 'outline'}
            size="sm"
            className={cn('h-8 gap-1.5 px-2.5 text-xs', COARSE_TAP)}
            aria-pressed={chatOpen}
            onClick={() => onChatOpenChange(!chatOpen)}
            data-testid="live-chat-toggle"
          >
            <MessageSquare className="size-3.5" aria-hidden="true" />
            {t('live_chat_toggle')}
          </Button>
        ) : null}
        {idle || inboxOpen ? (
          <Suspense fallback={<InboxCounterPlaceholder />}>
            <InboxCounterPart.Component
              brandId={brandId}
              {...(userId ? { currentUserId: userId } : {})}
              {...(onOpenSession ? { onOpenSession } : {})}
              {...(inboxOpen !== undefined ? { open: inboxOpen } : {})}
              {...(onInboxOpenChange ? { onOpenChange: onInboxOpenChange } : {})}
            />
          </Suspense>
        ) : (
          <InboxCounterPlaceholder />
        )}
        <LiveLanguageToggle />
        <HeaderMenu label={t('live_header_menu')} onReach={reachTools}>
          {places ? (
            <nav className="flex flex-col" aria-label={t('live_header_menu_places')}>
              {onOpenCanvas ? (
                <MenuEntry
                  icon={<Save className="size-3.5 text-muted-foreground" aria-hidden="true" />}
                  label={t('live_canvases_save_title')}
                  onSelect={() => setSaving(true)}
                  testId="live-menu-save"
                />
              ) : null}
              <MenuEntry
                icon={<LayoutGrid className="size-3.5 text-muted-foreground" aria-hidden="true" />}
                label={t('live_canvases_all_modules')}
                href="/dashboard/modules"
                testId="live-all-modules-link"
              />
              {onShowSessions ? (
                <MenuEntry
                  icon={<History className="size-3.5 text-muted-foreground" aria-hidden="true" />}
                  label={t('live_tab_sessions')}
                  onSelect={onShowSessions}
                  testId="live-menu-sessions"
                />
              ) : null}
            </nav>
          ) : null}
          <MenuSection title={t('live_header_menu_tools')}>
            {toolsReached ? (
              <Suspense fallback={null}>
                <HeaderToolsPart.Component
                  brandId={brandId}
                  {...(onOpenCanvas ? { onOpenCanvas } : {})}
                />
              </Suspense>
            ) : null}
          </MenuSection>
          {canvas || onRemake ? (
            <MenuSection title={t('live_header_menu_canvas')}>
              {canvas && (toolsReached || CanvasSharePart.loaded()) ? (
                <Suspense fallback={null}>
                  <CanvasSharePart.Component
                    brandId={brandId}
                    userId={userId ?? null}
                    canvas={canvas}
                    modules={modules}
                    className="w-full"
                  />
                </Suspense>
              ) : null}
              {onRemake ? (
                <Button
                  variant="ghost"
                  size="sm"
                  className={cn('h-7 px-2 text-xs', COARSE_TAP)}
                  onClick={onRemake}
                  data-testid="live-menu-remake"
                >
                  <Link2 />
                  {t('live_remake_menu')}
                </Button>
              ) : null}
            </MenuSection>
          ) : null}
          <MenuSection title={t('live_backdrop_title')}>
            <LiveBackdropPicker />
          </MenuSection>
        </HeaderMenu>
      </div>
      {/* Drawn from the first time it opens (it stays mounted to animate its close). */}
      {onOpenCanvas && (saving || SaveCanvasDialogPart.loaded()) ? (
        <Suspense fallback={null}>
          <SaveCanvasDialogPart.Component
            brandId={brandId}
            open={saving}
            onOpenChange={setSaving}
            onSaved={onOpenCanvas}
          />
        </Suspense>
      ) : null}
    </header>
  );
}
