'use client';

// Live's tools (owner decision 2026-12-17: one top bar, not two). They sit in the app header after
// the panel tabs (LiveTabsInHeader draws both in the header's slot), then the app's one bell:
//
//   Contexto (a ring that fills to 100 with the score inside, no word: its name is in the hover
//   and the aria label), Chat (the drawer beside the canvas) and "…". On Ejecutar the ring gives
//   its place to "Vista agencia | Vista cliente". A saved "Fatiga creativa" panel adds its "Nuevo
//   creativo". Who sees a saved panel is in "…" › "Más de este panel" (and on its tab's
//   right-click); Now is always the team's, so it says nothing.
//
// "…" holds the rest in four sections. Compartir este panel comes first (owner pick 3A,
// 2026-12-28: Compartir left the bar, the chat's neighbourhood): the read-only link, the PDF, the
// email report and the brand's clients. Then Este panel, its label carrying "Actualizado hace…"
// (present, add a module, share with a client, lock, save a copy, archive, the canvas background,
// and for a saved panel "Más de este panel ›": rename, use as a template, its read-only link and
// who sees it, as on its tab's right-click), Herramientas (Scout, the competition wall, trends,
// listening, the brand's dates, the connection lights) and Créditos (the meter and Top up).
// Navigation v2 (owner, 2027-01-01 night): the Live | Canvas switch is gone (Creativos › Lienzo in
// the left menu reopens the room you left, NV3 a), and "…" opens with «Escuchar llamada» (it left
// the bar: NV4 a, ../calllive/CallListenRow), red with a red dot on "…" while a call is live on the
// brand, then «Revisar ejecución» when a studio room is remembered. On a phone (≤ 640px) Chat and
// the context ring join them at the top of "…", so the bar keeps room for the tabs.
//
// Speed: the header never competes with the canvas's first paint. The meter reads once the
// browser goes idle after the canvas painted; the menu's badges read when the person
// reaches for it (hover, focus or open); every sheet and dialog it opens is a chunk of its own.

import { type LiveCanvas, type LiveNowResponse, liveCanvasIsFixed } from '@continuum/contracts';
import { useLocale, useTranslations } from 'next-intl';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import {
  Archive,
  Bell,
  Calendar,
  Copy,
  Ear,
  Ellipsis,
  Eye,
  FileDown,
  Frame,
  Gauge,
  LayoutGrid,
  Lock,
  LockOpen,
  Mail,
  MessageSquare,
  Paintbrush,
  Plug,
  Presentation,
  Share2,
  Telescope,
  TrendingUp,
  UserRoundCheck,
  UsersRound,
} from '@/components/icons';
import { requestBellOpen, useBellCount } from '@/components/notifications/bellBridge';
import { useToastContext } from '@/components/ui/ToastProvider';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useRouter } from '@/i18n/navigation';
import { readStudioBookmark, type StudioBookmark } from '@/lib/ai-studio/workspaceSwitch';
import { formatCredits } from '@/lib/billing/billingViewModel';
import { creditsMeter, useShellBilling } from '@/lib/billing/shellBilling';
import { openTopUp } from '@/lib/billing/topUp';
import { useBrandRole } from '@/lib/library/useBrandRole';
import { useLiveCanvas, useRenameLiveCanvas, useSetLiveCanvasLock } from '@/lib/live/api';
import { isArchiveUnavailable, useSetLiveCanvasArchived } from '@/lib/live/archive';
import { useAfterIdle } from '@/lib/live/useAfterIdle';
import { cn } from '@/lib/utils';
import { chooseLiveBackdrop, LIVE_BACKDROPS, useLiveBackdrop } from '../backdrop/liveBackdrop';
import { CallListenRow, CallStartHost, useCallListenState } from '../calllive/CallListenRow';
import { callLiveCopy, useCallLiveLocale } from '../calllive/copy';
import { CanvasNameDialog } from '../canvases/CanvasNameDialog';
import { useNavCopy } from '../canvases/navCopy';
import { useCompetitionFreshCount } from '../competition/freshCount';
import { useContextMeter } from '../context/api';
import { useContextLocale } from '../context/copy';
import { useIsClientReader } from '../liveRoles';
import { lazyPart, preloadWhenIdle } from '../now/lazyPart';
import { useScoutOvernight } from '../scout/api';
import type { CanvasShareDialog } from '../share/CanvasShareActions';
import { useShareCopy } from '../share/copy';
import { livePrintHref } from '../share/printHref';
import { useLiveContext } from '../shell/LiveContext';
import { useConnectionHealth } from '../suggest/api';
import { listenForLiveSheets } from '../tools/events';
import { FatigueAction } from '../usecases/FatigueAction';
import type { LiveHeaderSheet } from './LiveHeaderSheets';
import { relativeTimeShort } from './relativeTimeShort';
import { SavedPanelSubmenu } from './SavedPanelSubmenu';
import {
  TopbarMenu,
  TopbarMenuContent,
  TopbarMenuGroup,
  TopbarMenuItem,
  TopbarMenuRadioGroup,
  TopbarMenuRadioItem,
  TopbarMenuSeparator,
  TopbarMenuTrigger,
  TopbarSubmenu,
  TopbarSubmenuContent,
  TopbarSubmenuTrigger,
} from './TopbarMenu';
import '../tokens.generated.css';
import {
  TOPBAR_FOCUS,
  TOPBAR_PHONE_QUERY,
  TOPBAR_VSEP,
  topbarChip,
  topbarIconButton,
} from './topbarStyles';

const SheetsPart = lazyPart('LiveHeaderSheets', () =>
  import('./LiveHeaderSheets').then((loaded) => loaded.LiveHeaderSheets),
);
const ShareDialogsPart = lazyPart('CanvasShareDialogs', () =>
  import('@/components/live/share/CanvasShareActions').then((loaded) => loaded.CanvasShareDialogs),
);
const SaveCanvasDialogPart = lazyPart('SaveCanvasDialog', () =>
  import('../canvases/CanvasNameDialog').then((loaded) => loaded.SaveCanvasDialog),
);
const TemplateDialogPart = lazyPart('UseAsTemplateDialog', () =>
  import('@/components/live/recipe/UseAsTemplateDialog').then(
    (loaded) => loaded.UseAsTemplateDialog,
  ),
);
const MENU_PARTS = [SheetsPart, ShareDialogsPart, SaveCanvasDialogPart, TemplateDialogPart];
preloadWhenIdle(MENU_PARTS);

export type LiveTab = 'now' | 'sessions' | 'execute';

type LiveHeaderProps = {
  onReviewStudio?: (roomId: string, nodeIds: string[]) => void;
  brandId: string;
  /** Who is looking: the queue marks their own proposals; the email report is theirs. */
  userId?: string | null;
  /** The Now read the server handed the page, so the header's canvas read is not a second one. */
  initialNow?: LiveNowResponse | null;
  /** Opens a saved canvas (a saved copy opens once saved). */
  onOpenCanvas?: (canvasId: string | null) => void;
  /** The chat drawer beside the canvas. */
  chatOpen?: boolean;
  onChatOpenChange?: (open: boolean) => void;
  /** The view under the header: the canvas, Sessions or Ejecutar. */
  tab?: LiveTab;
  /** When Ejecutar's views were last read. */
  executeUpdatedAt?: number | null;
};

const RING_RADIUS = 10;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;
const RING_STROKE = 2.4;

/**
 * Contexto: the brand's context score as a ring that fills from 0 to 100, the number inside
 * (owner-approved, 2026-12-17). A full ring is all the context a brand can give Jaina.
 */
export function ContextRing({ score }: { score: number | null }) {
  const filled = score === null ? 0 : Math.max(0, Math.min(100, Math.round(score)));
  // The round cap draws half a stroke past each end of the arc; the dash leaves room for it.
  const arc = filled === 0 ? 0 : Math.max(0.01, (filled / 100) * RING_LENGTH - RING_STROKE);
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="size-[26px] shrink-0 overflow-visible"
      data-testid="context-ring"
      data-filled={filled}
    >
      <circle
        cx="12"
        cy="12"
        r={RING_RADIUS}
        fill="none"
        stroke="var(--live-chrome-line)"
        strokeWidth={RING_STROKE}
      />
      {arc > 0 ? (
        <circle
          cx="12"
          cy="12"
          r={RING_RADIUS}
          fill="none"
          stroke="var(--live-chrome-accent)"
          strokeWidth={RING_STROKE}
          strokeLinecap="round"
          strokeDasharray={`${arc} ${RING_LENGTH}`}
          transform="rotate(-90 12 12)"
        />
      ) : null}
      <text
        x="12"
        y="12.6"
        textAnchor="middle"
        dominantBaseline="central"
        fill="var(--live-chrome-ink)"
        style={{ fontSize: filled >= 100 ? 6.6 : 8.6, fontWeight: 700 }}
        className="tabular-nums"
      >
        {score === null ? '–' : filled}
      </text>
    </svg>
  );
}

function ContextChip({
  score,
  onOpen,
  className,
}: {
  score: number | null;
  onOpen?: () => void;
  className?: string;
}) {
  const t = useTranslations('dashboard');
  const label =
    score === null ? t('live_topbar_context_hint') : t('live_topbar_context_aria', { score });
  return (
    <button
      type="button"
      onClick={onOpen}
      disabled={!onOpen}
      className={cn(
        'inline-flex h-[30px] min-w-[30px] shrink-0 cursor-pointer items-center justify-center rounded-[7px] transition-colors hover:bg-[var(--live-chrome-accent-soft)] disabled:cursor-default disabled:hover:bg-transparent max-sm:size-[44px] pointer-coarse:h-[44px] pointer-coarse:min-w-[44px]',
        TOPBAR_FOCUS,
        className,
      )}
      aria-label={label}
      title={label}
      data-testid="context-meter-button"
      data-score={score ?? undefined}
    >
      <ContextRing score={score} />
    </button>
  );
}

/** The meter's read starts once the page is idle; before that the same chip holds its place. */
function LiveContextChip({
  brandId,
  onOpen,
  className,
}: {
  brandId: string;
  onOpen: () => void;
  className?: string;
}) {
  const locale = useContextLocale();
  const meter = useContextMeter(brandId, locale);
  return (
    <ContextChip score={meter.data?.meter.score ?? null} onOpen={onOpen} className={className} />
  );
}

/** On a phone the ring leaves the bar for "…" (navigation v2), so the tabs keep their room. */
function ContextMenuRow({ brandId, onOpen }: { brandId: string; onOpen: () => void }) {
  const t = useTranslations('dashboard');
  const meter = useContextMeter(brandId, useContextLocale());
  const score = meter.data?.meter.score;
  return (
    <TopbarMenuItem
      icon={<Gauge />}
      trail={score === undefined ? null : `${Math.round(score)}%`}
      onClick={onOpen}
      data-testid="live-menu-context"
    >
      {t('live_topbar_context_hint')}
    </TopbarMenuItem>
  );
}

/**
 * The bell on a phone (navigation v2, mockups 09/11): the bar has no room for it, so «…» carries
 * it with the unread count. The bell opens once the menu has closed and handed focus back
 * (`onPick`), or the returning focus would close it again.
 */
function NotificationsMenuRow({ onPick }: { onPick: () => void }) {
  const t = useTranslations('common');
  const unread = useBellCount();
  return (
    <TopbarMenuItem
      icon={<Bell />}
      trail={unread > 0 ? (unread > 9 ? '9+' : String(unread)) : null}
      onClick={onPick}
      data-testid="live-menu-notifications"
    >
      {t('notificationsTitle')}
    </TopbarMenuItem>
  );
}

/** "Actualizado hace 4 min", kept current while the page is open. */
function useUpdatedAgo(iso: string | null | undefined): string | null {
  const locale = useLocale();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  return iso ? relativeTimeShort(iso, locale, now) : null;
}

/** The menu's badges, read once the person reaches for it. */
function useMenuBadges(brandId: string, reached: boolean) {
  const locale = useLocale().startsWith('es') ? 'es' : 'en';
  const scout = useScoutOvernight(brandId, locale, reached);
  const health = useConnectionHealth(brandId, reached);
  const competition = useCompetitionFreshCount(brandId, reached);
  const lights = health.data?.lights ?? null;
  return {
    findings: scout.data && !scout.data.unread ? scout.data.findings.length : 0,
    connections: lights
      ? {
          connected: lights.filter((light) => light.color === 'green').length,
          total: lights.length,
        }
      : null,
    freshAds: competition.data?.count ?? 0,
  };
}

function CreditsSection() {
  const t = useTranslations('dashboard');
  const locale = useLocale();
  const router = useRouter();
  const { view, owner } = useShellBilling();
  const meter = creditsMeter(view);
  if (!view || !meter) return null;
  const topUp = () =>
    owner && view.kind === 'metered' && !view.paymentFailed
      ? openTopUp('sidebar', () => router.push(view.href))
      : router.push(view.href);
  return (
    <>
      <TopbarMenuSeparator />
      <div
        className="flex flex-col gap-[5px] px-[10px] py-[8px]"
        data-testid="live-menu-credits"
        data-low={view.kind === 'metered' && view.low ? 'true' : undefined}
      >
        <div className="flex items-center justify-between">
          <span>
            {t('live_topbar_credits')} · <b>{formatCredits(meter.remaining, locale)}</b>
          </span>
          <TopbarMenuItem
            className="-my-[4.625px] min-h-[28px] w-auto rounded-[5px] px-[4px] py-0 text-[11.5px] font-semibold text-[var(--live-chrome-accent-ink)]"
            onClick={topUp}
            data-testid="live-menu-top-up"
          >
            {t('live_topbar_top_up')}
          </TopbarMenuItem>
        </div>
        {/* biome-ignore lint/a11y/useSemanticElements: the mockup's 5px bar; a native <meter> cannot be drawn this way across browsers */}
        <div
          className="h-[5px] overflow-hidden rounded-[3px] bg-[var(--live-chrome-line)]"
          role="meter"
          aria-label={t('live_topbar_credits')}
          aria-valuemin={0}
          aria-valuemax={meter.total}
          aria-valuenow={meter.remaining}
        >
          <i
            className="block h-full bg-[var(--live-chrome-accent)]"
            style={{ width: `${Math.round(meter.share * 1000) / 10}%` }}
          />
        </div>
      </div>
    </>
  );
}

export function LiveHeader({
  onReviewStudio,
  brandId,
  userId,
  initialNow,
  onOpenCanvas,
  chatOpen = false,
  onChatOpenChange,
  tab = 'now',
  executeUpdatedAt = null,
}: LiveHeaderProps) {
  const t = useTranslations('dashboard');
  const shareCopy = useShareCopy();
  const nav = useNavCopy();
  const router = useRouter();
  const toast = useToastContext();
  const { canvasId } = useLiveContext();
  const canvasRead = useLiveCanvas(brandId, canvasId, canvasId ? null : initialNow);
  const canvas: LiveCanvas | null = canvasRead.data?.canvas ?? null;
  const modules = canvasRead.data?.modules ?? [];
  const lock = useSetLiveCanvasLock(brandId);
  const archive = useSetLiveCanvasArchived(brandId);
  const backdrop = useLiveBackdrop();
  const idle = useAfterIdle();
  const phone = useMediaQuery(TOPBAR_PHONE_QUERY);
  const [reached, setReached] = useState(false);
  const reach = useCallback(() => {
    for (const part of MENU_PARTS) part.preload().catch(() => undefined);
    setReached(true);
  }, []);
  const badges = useMenuBadges(brandId, reached);
  // «Revisar ejecución»: the AI Studio room last left, for the roles that run it (read again when
  // the person reaches for "…", since they may have come back from the studio since).
  const role = useBrandRole(brandId);
  const canRun = role === 'operator' || role === 'admin' || role === 'owner';
  const [studio, setStudio] = useState<StudioBookmark | undefined>();
  useEffect(() => {
    setStudio(readStudioBookmark(brandId));
  }, [brandId]);
  useEffect(() => {
    if (reached) setStudio(readStudioBookmark(brandId));
  }, [reached, brandId]);
  const [sheet, setSheet] = useState<LiveHeaderSheet>(null);
  // Escucha from the left menu, ⌘K or a tab's «Herramientas»: the same sheet as its menu row.
  useEffect(
    () =>
      listenForLiveSheets((asked) => {
        reach();
        setSheet(asked);
      }),
    [reach],
  );
  const [shareDialog, setShareDialog] = useState<CanvasShareDialog>(null);
  const [saving, setSaving] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [templating, setTemplating] = useState(false);
  const rename = useRenameLiveCanvas(brandId);
  const inExecute = tab === 'execute';
  const updated = useUpdatedAgo(
    inExecute
      ? executeUpdatedAt
        ? new Date(executeUpdatedAt).toISOString()
        : null
      : canvas?.updatedAt,
  );
  const saved = canvas?.kind === 'saved' ? canvas : null;
  const isClient = useIsClientReader(brandId);
  // «Escuchar llamada» on every board, for everyone but the brand's client; the calls list reads
  // once the page is idle (the tabs read the same one).
  const callOn = tab === 'now' && !isClient && onOpenCanvas !== undefined;
  const call = useCallListenState(brandId, idle && callOn);
  const callCopy = callLiveCopy(useCallLiveLocale());
  const [callStarting, setCallStarting] = useState(false);
  const bellAfterClose = useRef(false);
  const callRow = callOn && call.access !== 'hidden';
  const callLive = callRow && call.live !== null;
  const review = onReviewStudio && canRun && studio && tab === 'now' ? onReviewStudio : null;

  const share = (which: Exclude<CanvasShareDialog, null>) => () => setShareDialog(which);
  const toggleLock = () => {
    if (!saved) return;
    lock.mutate(
      { canvasId: saved.id, locked: !saved.locked },
      { onError: () => toast?.show({ title: t('live_canvases_failed'), variant: 'error' }) },
    );
  };
  const archiveSaved = () => {
    if (!saved) return;
    archive.mutate(
      { canvasId: saved.id, archived: true },
      {
        onSuccess: () => {
          toast?.show({ title: nav.archived(saved.name) });
          onOpenCanvas?.(null);
        },
        onError: (error) =>
          toast?.show({
            title: isArchiveUnavailable(error) ? nav.archiveUnavailable : nav.archiveFailed,
            variant: 'error',
          }),
      },
    );
  };

  const shareItems = canvas ? (
    <>
      <TopbarMenuItem icon={<Share2 />} onClick={share('share')} data-testid="live-share">
        {t('live_topbar_share_link')}
      </TopbarMenuItem>
      <TopbarMenuItem
        icon={<FileDown />}
        onClick={() => window.open(livePrintHref(saved ? saved.id : null), '_blank')}
        data-testid="live-download-pdf"
      >
        {t('live_print_download')}
      </TopbarMenuItem>
      {saved && userId ? (
        <TopbarMenuItem
          icon={<Mail />}
          onClick={share('pulse')}
          title={liveCanvasIsFixed(saved) ? shareCopy.pulseTitle : shareCopy.pulseNotFixed}
          data-testid="live-pulse"
        >
          {shareCopy.pulse}
        </TopbarMenuItem>
      ) : null}
      <TopbarMenuItem icon={<UsersRound />} onClick={share('clients')} data-testid="live-clients">
        {t('live_clients_open')}
      </TopbarMenuItem>
    </>
  ) : null;

  return (
    <div
      className="flex shrink-0 items-center gap-[6px] max-sm:gap-[2px]"
      role="toolbar"
      aria-label={t('live_header_tools')}
      data-testid="live-header-tools"
    >
      <h1 className="sr-only">{t('live_title')}</h1>
      {inExecute ? null : (
        <>
          {saved ? <FatigueAction brandId={brandId} canvas={saved} /> : null}
          {idle ? (
            <LiveContextChip
              brandId={brandId}
              onOpen={() => setSheet('context')}
              className="max-sm:hidden"
            />
          ) : (
            <ContextChip score={null} className="max-sm:hidden" />
          )}
        </>
      )}
      <span className={cn(TOPBAR_VSEP, 'mx-[4px] max-sm:hidden')} />
      {onChatOpenChange ? (
        <button
          type="button"
          className={topbarChip('vio', 'max-sm:hidden')}
          aria-pressed={chatOpen}
          onClick={() => onChatOpenChange(!chatOpen)}
          data-testid="live-chat-toggle"
        >
          <MessageSquare aria-hidden="true" />
          {t('live_chat_toggle')}
        </button>
      ) : null}
      <TopbarMenu
        onOpenChange={(open) => (open ? reach() : undefined)}
        onOpenChangeComplete={(open) => {
          if (open || !bellAfterClose.current) return;
          bellAfterClose.current = false;
          window.requestAnimationFrame(requestBellOpen);
        }}
      >
        <TopbarMenuTrigger
          className={topbarIconButton(true)}
          aria-label={t('live_header_menu')}
          title={t('live_header_menu')}
          onPointerEnter={reach}
          onFocus={reach}
          data-testid="live-header-menu"
          data-bell-in-menu=""
        >
          <Ellipsis aria-hidden="true" />
          {callLive ? (
            <>
              <span
                aria-hidden="true"
                className="absolute -top-[3px] -right-[3px] size-[10px] rounded-full border-2 border-[var(--live-surface)] bg-[var(--live-bad)]"
                data-testid="live-header-menu-call-dot"
              />
              <span className="sr-only">{callCopy.liveCall}</span>
            </>
          ) : null}
        </TopbarMenuTrigger>
        <TopbarMenuContent
          className="w-[314px] max-w-[calc(100vw-16px)]"
          data-testid="live-header-menu-panel"
        >
          {callRow || phone || review ? (
            <>
              {callRow ? (
                <CallListenRow
                  state={call}
                  onStart={() => setCallStarting(true)}
                  onOpenCanvas={(id) => onOpenCanvas?.(id)}
                />
              ) : null}
              {phone && onChatOpenChange ? (
                <TopbarMenuItem
                  icon={<MessageSquare />}
                  onClick={() => onChatOpenChange(!chatOpen)}
                  data-testid="live-menu-chat"
                >
                  {t('live_chat_toggle')}
                </TopbarMenuItem>
              ) : null}
              {phone && !inExecute ? (
                <ContextMenuRow brandId={brandId} onOpen={() => setSheet('context')} />
              ) : null}
              {phone ? (
                <NotificationsMenuRow
                  onPick={() => {
                    bellAfterClose.current = true;
                  }}
                />
              ) : null}
              {review && studio ? (
                <TopbarMenuItem
                  icon={<Frame />}
                  onClick={() => review(studio.roomId, studio.nodeIds)}
                  data-testid="live-menu-review-studio"
                >
                  {t('live_review_studio')}
                </TopbarMenuItem>
              ) : null}
              <TopbarMenuSeparator />
            </>
          ) : null}
          {shareItems ? (
            <>
              <TopbarMenuGroup
                label={t('live_topbar_section_share')}
                data-testid="live-menu-share-section"
              >
                {shareItems}
              </TopbarMenuGroup>
              <TopbarMenuSeparator />
            </>
          ) : null}
          <TopbarMenuGroup
            label={t('live_topbar_section_panel')}
            {...(updated ? { trail: t('live_topbar_updated', { ago: updated }) } : {})}
          >
            {canvas ? (
              <TopbarMenuItem
                icon={<Presentation />}
                onClick={share('present')}
                data-testid="live-present"
              >
                {t('live_topbar_present')}
              </TopbarMenuItem>
            ) : null}
            <TopbarMenuItem
              icon={<LayoutGrid />}
              trail={t('live_topbar_library_short')}
              onClick={() => router.push('/dashboard/modules')}
              data-testid="live-menu-add-module"
            >
              {t('live_topbar_add_module')}
            </TopbarMenuItem>
            {canvas ? (
              <TopbarMenuItem
                icon={<UserRoundCheck />}
                onClick={share('clientLinks')}
                data-testid="live-client-links"
              >
                {t('live_topbar_client')}
              </TopbarMenuItem>
            ) : null}
            {saved ? (
              <TopbarMenuItem
                icon={saved.locked ? <LockOpen /> : <Lock />}
                onClick={toggleLock}
                data-testid="live-menu-freeze"
              >
                {saved.locked ? t('live_canvases_unlock') : t('live_canvases_lock')}
              </TopbarMenuItem>
            ) : null}
            {onOpenCanvas ? (
              <TopbarMenuItem
                icon={<Copy />}
                onClick={() => setSaving(true)}
                data-testid="live-menu-save"
              >
                {t('live_topbar_save_copy')}
              </TopbarMenuItem>
            ) : null}
            {saved ? (
              <TopbarMenuItem
                icon={<Archive />}
                onClick={archiveSaved}
                data-testid="live-menu-archive"
              >
                {nav.archiveBoard}
              </TopbarMenuItem>
            ) : null}
            <TopbarSubmenu>
              <TopbarSubmenuTrigger
                icon={<Paintbrush />}
                trail={t(`live_backdrop_${backdrop}`)}
                data-testid="live-menu-backdrop"
              >
                {t('live_backdrop_title')}
              </TopbarSubmenuTrigger>
              <TopbarSubmenuContent className="w-[200px]" data-testid="live-backdrop-picker">
                <TopbarMenuRadioGroup
                  value={backdrop}
                  onValueChange={(value) => chooseLiveBackdrop(value as typeof backdrop)}
                >
                  {LIVE_BACKDROPS.map((option) => (
                    <TopbarMenuRadioItem
                      key={option}
                      value={option}
                      closeOnClick={false}
                      data-testid={`live-backdrop-option-${option}`}
                    >
                      {t(`live_backdrop_${option}`)}
                    </TopbarMenuRadioItem>
                  ))}
                </TopbarMenuRadioGroup>
              </TopbarSubmenuContent>
            </TopbarSubmenu>
            {saved ? (
              <SavedPanelSubmenu
                brandId={brandId}
                canvas={saved}
                onRename={() => setRenaming(true)}
                onTemplate={() => setTemplating(true)}
                onShareLink={share('share')}
              />
            ) : null}
          </TopbarMenuGroup>
          <TopbarMenuSeparator />
          <TopbarMenuGroup label={t('live_topbar_section_tools')}>
            <TopbarMenuItem
              icon={<Telescope />}
              news={badges.findings > 0}
              trail={
                badges.findings > 0
                  ? t('live_topbar_scout_findings', { count: badges.findings })
                  : undefined
              }
              onClick={() => setSheet(badges.findings > 0 ? 'scout-findings' : 'scout')}
              data-testid="scout-button"
            >
              {t('live_topbar_scout')}
            </TopbarMenuItem>
            <TopbarMenuItem
              icon={<Eye />}
              trail={
                badges.freshAds > 0
                  ? t('live_topbar_competition_new', { count: badges.freshAds })
                  : undefined
              }
              onClick={() => setSheet('competition')}
              data-testid="competition-button"
            >
              {t('live_topbar_competition')}
            </TopbarMenuItem>
            <TopbarMenuItem
              icon={<TrendingUp />}
              onClick={() => setSheet('trends')}
              data-testid="trends-button"
            >
              {t('live_topbar_trends')}
            </TopbarMenuItem>
            <TopbarMenuItem
              icon={<Ear />}
              onClick={() => setSheet('listening')}
              data-testid="listening-button"
            >
              {t('live_topbar_listening')}
            </TopbarMenuItem>
            <TopbarMenuItem
              icon={<Calendar />}
              onClick={() => setSheet('dates')}
              data-testid="brand-dates-button"
            >
              {t('live_topbar_dates')}
            </TopbarMenuItem>
            <TopbarMenuItem
              icon={<Plug />}
              trail={
                badges.connections
                  ? t('live_topbar_connections_count', badges.connections)
                  : undefined
              }
              warn={
                badges.connections !== null &&
                badges.connections.connected < badges.connections.total
              }
              onClick={() => setSheet('connections')}
              data-testid="connection-lights"
            >
              {t('live_topbar_connections')}
            </TopbarMenuItem>
          </TopbarMenuGroup>
          <CreditsSection />
        </TopbarMenuContent>
      </TopbarMenu>
      {callRow && call.access === 'ready' ? (
        <CallStartHost
          brandId={brandId}
          open={callStarting}
          onOpenChange={setCallStarting}
          openBoard={saved ? { canvasId: saved.id, name: saved.name } : null}
          onOpenCanvas={(id) => onOpenCanvas?.(id)}
          // Screen 2: the chat closes while you share, so the board shows big; «Chat» opens it again.
          onListening={onChatOpenChange ? () => onChatOpenChange(false) : undefined}
        />
      ) : null}

      {sheet !== null || SheetsPart.loaded() ? (
        <Suspense fallback={null}>
          <SheetsPart.Component brandId={brandId} open={sheet} onOpenChange={setSheet} />
        </Suspense>
      ) : null}
      {canvas && (shareDialog !== null || ShareDialogsPart.loaded()) ? (
        <Suspense fallback={null}>
          <ShareDialogsPart.Component
            brandId={brandId}
            userId={userId ?? null}
            canvas={canvas}
            modules={modules}
            open={shareDialog}
            onOpenChange={setShareDialog}
          />
        </Suspense>
      ) : null}
      {saved ? (
        <CanvasNameDialog
          open={renaming}
          onOpenChange={setRenaming}
          title={t('live_canvases_rename_title')}
          initialName={saved.name}
          withLock={false}
          pending={rename.isPending}
          onSubmit={(name) =>
            rename.mutate(
              { canvasId: saved.id, name },
              {
                onSuccess: () => setRenaming(false),
                onError: () => toast?.show({ title: t('live_canvases_failed'), variant: 'error' }),
              },
            )
          }
        />
      ) : null}
      {saved && templating ? (
        <Suspense fallback={null}>
          <TemplateDialogPart.Component
            brandId={brandId}
            canvasId={saved.id}
            canvasName={saved.name}
            open
            onOpenChange={setTemplating}
          />
        </Suspense>
      ) : null}
      {onOpenCanvas && (saving || SaveCanvasDialogPart.loaded()) ? (
        <Suspense fallback={null}>
          <SaveCanvasDialogPart.Component
            brandId={brandId}
            open={saving}
            onOpenChange={setSaving}
            onSaved={onOpenCanvas}
            withUseCases={false}
          />
        </Suspense>
      ) : null}
    </div>
  );
}
