'use client';

// The left menu (owner-approved proposal A, 2026-12-31; navigation v2, 2027-01-01 night): Live and
// Chat, then Live's sections — Canales Pagos, Orgánico, Creativos, Ejecutar — with Ajustes and the
// profile at the foot. Each section lists its tools and then «Live», the section's board (which
// the top bar no longer carries), with a chevron that folds the board's parts in place.
//
// - Closed (the default, 80 px): a rail with the name under every glyph. Hovering a section, or
//   Enter, Space, ↓ or → on it, opens only that section's panel, shaped like a Live tab index.
// - Open (248 px): the same groups as an accordion, with the ⌘K search in its head. ⌘B toggles
//   between the two, and each person's choice is remembered in the browser.
// - Phone: the menu button opens a 312 px drawer with the same accordion in 46 px rows.
//
// Tools come from the shared catalog (toolCatalog.ts): a tool the brand's plan lacks is hidden, and
// Automatizaciones is grey with «Próximamente» where it cannot be used. The brand switcher lives in
// the top bar only. Forge's render inbox puts an 8 px dot on Creativos and «N listos» on Forge's
// row; Ejecutar's open items ride on its entry. A «Live» row opens its board in place when Live is
// on screen (boardEvents), else goes to it; the board on screen lights its section.

import { useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import {
  lazy,
  type ReactElement,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { TopUpDialog } from '@/components/billing/TopUpDialog';
import { CurrentUserAvatar } from '@/components/current-user-avatar';
import { PanelLeft, PanelLeftClose, Search, X } from '@/components/icons';
import {
  TOPBAR_FOCUS,
  TOPBAR_NEWS_DOT,
  topbarChip,
  topbarIconButton,
} from '@/components/live/header/topbarStyles';
import { requestLiveBoard } from '@/components/live/shell/boardEvents';
import { liveSheetHref, requestLiveSheet } from '@/components/live/tools/events';
import { useActiveBrandContext } from '@/components/providers/ActiveBrandProvider';
import { SheetClose } from '@/components/ui/sheet';
import { Sidebar, useSidebar } from '@/components/ui/sidebar';
import { useAuth } from '@/hooks/useAuth';
import { Link, usePathname, useRouter } from '@/i18n/navigation';
import { readStudioBookmark, studioHref } from '@/lib/ai-studio/workspaceSwitch';
import { isBrandOwner } from '@/lib/billing/billingViewModel';
import { useLowCreditsNudge } from '@/lib/billing/lowCreditsNudge';
import type { SidebarBillingView } from '@/lib/billing/sidebarBilling';
import { isAdminUser } from '@/lib/brands/brand-switcher-utils';
import type { ChangelogEntry } from '@/lib/changelog/schema';
import { useClientRenderQueueIfMounted } from '@/lib/client-render/ClientRenderProvider';
import { intentProps } from '@/lib/intent';
import { cn } from '@/lib/utils';
import { useCommandPalette } from './CommandPaletteProvider';
import { navigateAfterForgeExit as guardedNavigate } from './guardedNavigation';
import type { LiveMenuFacts } from './menu/LiveMenuBridge';
import { AccordionGroup, MenuAccordion } from './menu/MenuAccordion';
import { buildMenuModel, type MenuEntry, type MenuLive, type MenuModel } from './menu/menuModel';
import { NavGroupMenu, type RowHandlers } from './menu/NavGroupMenu';
import {
  NAV_GLYPH,
  NAV_HOVER,
  NAV_KBD,
  NAV_SURFACE,
  PHONE_WIDTH,
  railItem,
} from './menu/navStyles';
import { ProfileMenu } from './ProfileMenu';
import { runRouteLoader } from './routeLoaders';
import { useToolAccess } from './toolAccess';
import type { NavSectionId } from './toolCatalog';

const LiveMenuBridge = lazy(() =>
  import('./menu/LiveMenuBridge').then((loaded) => ({ default: loaded.LiveMenuBridge })),
);

/** Which «Live» rows have their parts unfolded (owner NV7 a: collapsed, then as the person left it). */
const BOARDS_OPEN_KEY = 'continuum:menu-boards-open';
/** The section the person last picked a tool from, for this visit. */
const OPENED_FROM_KEY = 'continuum:menu-opened-from';
const SECTION_IDS: readonly NavSectionId[] = ['paid', 'organic', 'creative', 'execute'];
const asSection = (value: unknown): NavSectionId | null =>
  SECTION_IDS.find((id) => id === value) ?? null;

function readBoardsOpen(): ReadonlySet<string> {
  try {
    const raw = JSON.parse(window.localStorage.getItem(BOARDS_OPEN_KEY) ?? '[]') as unknown;
    return new Set(Array.isArray(raw) ? raw.filter((id) => asSection(id) !== null) : []);
  } catch {
    return new Set();
  }
}

function writeBoardsOpen(open: ReadonlySet<string>) {
  try {
    window.localStorage.setItem(BOARDS_OPEN_KEY, JSON.stringify([...open]));
  } catch {
    // Storage blocked (a private window): the rows simply start folded next time.
  }
}

function readOpenedFrom(): NavSectionId | null {
  try {
    return asSection(window.sessionStorage.getItem(OPENED_FROM_KEY));
  } catch {
    return null;
  }
}

function writeOpenedFrom(section: NavSectionId) {
  try {
    window.sessionStorage.setItem(OPENED_FROM_KEY, section);
  } catch {
    // Storage blocked: a shared tool lights the first section that lists it.
  }
}

type AppSidebarProps = {
  /** The active brand's plan + credits (computed server-side). Null until billing is live. */
  billing: SidebarBillingView | null;
  /** The product changelog behind the profile menu's Novedades. */
  changelogEntries: ChangelogEntry[];
};

type ProfileSlot = (variant: 'rail' | 'row') => ReactElement;

function readString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null;
}

/** Live or Chat on the rail: a link named by the word under its glyph. */
function RailLink({
  entry,
  testId,
  onIntent,
}: {
  entry: MenuEntry;
  testId: string;
  onIntent: () => void;
}) {
  const Icon = entry.icon;
  return (
    <Link
      href={entry.href}
      aria-current={entry.current ? 'page' : undefined}
      className={railItem(entry.current)}
      data-testid={testId}
      {...intentProps(onIntent)}
    >
      <Icon className={NAV_GLYPH} aria-hidden="true" />
      <span className="max-w-[66px] truncate">{entry.label}</span>
    </Link>
  );
}

function Rail({
  model,
  handlers,
  profile,
  onToggle,
  onIntent,
  brandId,
  boardsOpen,
  onToggleBoard,
}: {
  model: MenuModel;
  handlers: RowHandlers;
  profile: ProfileSlot;
  onToggle: () => void;
  onIntent: (href: string) => void;
  brandId: string;
  boardsOpen: ReadonlySet<string>;
  onToggleBoard: (id: string) => void;
}) {
  const t = useTranslations('navigation');
  return (
    <div className={cn('flex h-full w-full flex-col', NAV_SURFACE)} data-testid="nav-rail">
      <div className="flex h-[43px] shrink-0 items-center justify-center border-b border-[var(--live-chrome-line)]">
        <button
          type="button"
          className={topbarIconButton(false)}
          aria-label={t('navMenuOpen')}
          title={t('navMenuOpen')}
          onClick={onToggle}
          data-testid="nav-menu-toggle"
        >
          <PanelLeft aria-hidden="true" />
        </button>
      </div>
      <nav
        aria-label={t('navMenuLabel')}
        className="flex min-h-0 flex-1 flex-col items-center gap-[4px] overflow-y-auto pt-[10px] pb-[6px]"
      >
        <RailLink entry={model.home} testId="nav-home" onIntent={() => onIntent(model.home.href)} />
        <RailLink entry={model.chat} testId="nav-chat" onIntent={() => onIntent(model.chat.href)} />
        <div
          aria-hidden="true"
          className="my-[2px] h-px w-[36px] shrink-0 bg-[var(--live-chrome-line)]"
        />
        {model.groups.map((group) => (
          <NavGroupMenu
            key={group.id}
            group={group}
            handlers={handlers}
            brandId={brandId}
            boardOpen={boardsOpen.has(group.id)}
            onToggleBoard={() => onToggleBoard(group.id)}
          />
        ))}
      </nav>
      <div className="flex shrink-0 flex-col items-center gap-[6px] pt-[6px] pb-[12px]">
        <NavGroupMenu group={model.settings} handlers={handlers} />
        {profile('rail')}
      </div>
    </div>
  );
}

function Foot({
  model,
  tall,
  handlers,
  profile,
  openGroups,
  onToggleGroup,
}: {
  model: MenuModel;
  tall: boolean;
  handlers: RowHandlers;
  profile: ProfileSlot;
  openGroups: ReadonlySet<string>;
  onToggleGroup: (id: string) => void;
}) {
  return (
    <div className="flex shrink-0 flex-col gap-[2px] px-[10px] pt-[6px] pb-[12px]">
      <AccordionGroup
        group={model.settings}
        tall={tall}
        open={openGroups.has('settings')}
        onToggle={() => onToggleGroup('settings')}
        handlers={handlers}
      />
      <div className="mt-[4px] border-t border-[var(--live-chrome-line)] pt-[8px]">
        {profile('row')}
      </div>
    </div>
  );
}

function AppSidebarInner({ billing, changelogEntries }: AppSidebarProps) {
  const t = useTranslations('navigation');
  const commonText = useTranslations('common');
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  // A redirect the menu starts on its own (the low-credit nudge, Escucha from another page) asks
  // before it leaves an open Forge editor, as the command palette does.
  const navigateAfterForgeExit = useCallback(
    (href: string) => guardedNavigate(href, router.push),
    [router],
  );
  const { isMobile, state, toggleSidebar, setOpenMobile } = useSidebar();
  const { logout, isPending } = useAuth();
  const { user, activeBrandId, permissions } = useActiveBrandContext();
  const queryClient = useQueryClient();
  const access = useToolAccess();
  const renderQueue = useClientRenderQueueIfMounted();
  const rendersReady = renderQueue?.readyCount ?? 0;
  const owner = isBrandOwner(permissions, activeBrandId);
  useLowCreditsNudge({
    view: billing,
    brandId: activeBrandId,
    owner,
    pathname,
    navigate: navigateAfterForgeExit,
  });
  const { setOpen: openPalette } = useCommandPalette();
  const isAdmin = isAdminUser(user);
  const userDisplayName =
    readString(user?.user_metadata?.full_name) ??
    readString(user?.user_metadata?.name) ??
    readString(user?.email?.split('@')[0]) ??
    commonText('unnamedUser');

  // Live's side: the starter boards and Ejecutar's count (a chunk of its own, for a brand with
  // Live), the board on screen (Live writes it to the address), and where a shared tool came from.
  const [facts, setFacts] = useState<LiveMenuFacts | null>(null);
  const [factsBrand, setFactsBrand] = useState<string | null>(null);
  const takeFacts = useCallback(
    (next: LiveMenuFacts) => {
      setFacts(next);
      setFactsBrand(activeBrandId);
    },
    [activeBrandId],
  );
  const [openedFrom, setOpenedFrom] = useState<NavSectionId | null>(null);
  useEffect(() => setOpenedFrom(readOpenedFrom()), []);
  const canvasParam = searchParams.get('canvas');
  const tabParam = searchParams.get('tab');
  const live = useMemo<MenuLive | undefined>(() => {
    if (!access.hasLive) return undefined;
    const known = facts && factsBrand === activeBrandId ? facts : null;
    const boards = known?.boards ?? {};
    let onBoard: NavSectionId | null = null;
    if (pathname === '/dashboard') {
      if (tabParam === 'execute') onBoard = 'execute';
      else if (canvasParam) {
        const kind = (Object.keys(boards) as (keyof typeof boards)[]).find(
          (key) => boards[key] === canvasParam,
        );
        onBoard = kind ?? null;
      }
    }
    return { boards, onBoard, executeCount: known?.executeCount ?? null, openedFrom };
  }, [
    access.hasLive,
    facts,
    factsBrand,
    activeBrandId,
    pathname,
    tabParam,
    canvasParam,
    openedFrom,
  ]);

  // Lienzo reopens the AI Studio room the person left (NV3 a: the Live | Canvas switch is gone).
  // The bookmark lives in this tab's session storage, so it is read again on every page change.
  const [studioResume, setStudioResume] = useState<string | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: pathname is the intended trigger — coming back from the studio changes the bookmark.
  useEffect(() => {
    const bookmark = activeBrandId ? readStudioBookmark(activeBrandId) : undefined;
    setStudioResume(bookmark ? studioHref(bookmark) : null);
  }, [activeBrandId, pathname]);

  const model = useMemo(
    () =>
      buildMenuModel({
        t: (key, values) => t(key as Parameters<typeof t>[0], values),
        access,
        pathname,
        params: searchParams,
        rendersReady,
        isAdmin,
        live,
        studioResume,
      }),
    [t, access, pathname, searchParams, rendersReady, isAdmin, live, studioResume],
  );

  const [boardsOpen, setBoardsOpen] = useState<ReadonlySet<string>>(() => new Set());
  useEffect(() => setBoardsOpen(readBoardsOpen()), []);
  const toggleBoard = useCallback((id: string) => {
    setBoardsOpen((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      writeBoardsOpen(next);
      return next;
    });
  }, []);

  // The accordion starts with the current page's group open.
  const [openGroups, setOpenGroups] = useState<ReadonlySet<string>>(() => {
    const current = model.groups.find((group) => group.current)?.id;
    return new Set(current ? [current] : []);
  });
  const toggleGroup = useCallback((id: string) => {
    setOpenGroups((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  // Navigation intent: the destination's App Shell plus, for client-fetched pages, the reads it
  // renders first (routeLoaders.ts). Hidden tools are never drawn, so nothing locked is warmed.
  const warm = useCallback(
    (href: string) => {
      router.prefetch(href);
      return runRouteLoader(href, queryClient, activeBrandId);
    },
    [router, queryClient, activeBrandId],
  );

  const handlers: RowHandlers = useMemo(
    () => ({
      onAction: (row) => {
        if (row.tool?.to.kind !== 'action') return;
        const sheet = row.tool.to.action;
        if (isMobile) setOpenMobile(false);
        if (!requestLiveSheet(sheet)) navigateAfterForgeExit(liveSheetHref(sheet));
      },
      onPick: (row) => {
        if (row.section) {
          writeOpenedFrom(row.section);
          setOpenedFrom(row.section);
        }
        // Forge with renders ready opens its render inbox too, as its old rail icon did.
        if (row.id === 'forge' && rendersReady > 0) renderQueue?.setInboxOpen(true);
      },
      onIntent: (row) => (row.href ? warm(row.href) : undefined),
      onBoard: (board, part, event) => {
        // Live on screen opens the board (and goes to the part) in place; otherwise the link goes.
        if (!requestLiveBoard({ board: board.target, part: part?.target ?? null })) return;
        event?.preventDefault();
        if (isMobile) setOpenMobile(false);
      },
    }),
    [isMobile, setOpenMobile, navigateAfterForgeExit, rendersReady, renderQueue, warm],
  );

  const profileName = t('navProfileNamed', { name: userDisplayName });
  const profile: ProfileSlot = (variant) => (
    <ProfileMenu
      name={userDisplayName}
      brandId={activeBrandId}
      hasLive={access.hasLive}
      billing={billing}
      owner={owner}
      changelogEntries={changelogEntries}
      onSignOut={() => logout()}
      signingOut={isPending}
      renderTrigger={(newsUnread) =>
        variant === 'rail' ? (
          <button
            type="button"
            aria-label={profileName}
            className={cn(
              'relative grid size-[44px] cursor-pointer place-items-center rounded-[10px] data-[popup-open]:bg-[var(--live-chrome-accent-soft)]',
              NAV_HOVER,
              TOPBAR_FOCUS,
            )}
            data-testid="profile-menu-trigger"
          >
            <CurrentUserAvatar size={30} fallbackName={userDisplayName} />
            {newsUnread ? (
              <span
                className={cn(TOPBAR_NEWS_DOT, 'top-[5px] right-[5px]')}
                data-testid="profile-news-dot"
              />
            ) : null}
          </button>
        ) : (
          <button
            type="button"
            aria-label={profileName}
            className={cn(
              'relative flex w-full cursor-pointer items-center gap-[10px] rounded-[9px] px-[8px] text-left data-[popup-open]:bg-[var(--live-chrome-accent-soft)]',
              isMobile ? 'min-h-[48px]' : 'min-h-[42px]',
              NAV_HOVER,
              TOPBAR_FOCUS,
            )}
            data-testid="profile-menu-trigger"
          >
            <span className="relative inline-flex">
              <CurrentUserAvatar size={30} fallbackName={userDisplayName} />
              {newsUnread ? (
                <span
                  className="pointer-events-none absolute -top-[1px] -right-[1px] size-[8px] rounded-full bg-[var(--live-chrome-accent)] ring-2 ring-[var(--live-surface)]"
                  data-testid="profile-news-dot"
                />
              ) : null}
            </span>
            <span
              className={cn(
                'min-w-0 flex-1 truncate font-medium text-[var(--live-chrome-ink)]',
                isMobile ? 'text-[15px]' : 'text-[13px]',
              )}
            >
              {userDisplayName}
            </span>
          </button>
        )
      }
    />
  );

  const accordion = (tall: boolean) => (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto pb-[8px]">
        <MenuAccordion
          model={model}
          tall={tall}
          openGroups={openGroups}
          onToggleGroup={toggleGroup}
          handlers={handlers}
          onIntent={warm}
          brandId={activeBrandId}
          boardsOpen={boardsOpen}
          onToggleBoard={toggleBoard}
        />
      </div>
      <Foot
        model={model}
        tall={tall}
        handlers={handlers}
        profile={profile}
        openGroups={openGroups}
        onToggleGroup={toggleGroup}
      />
    </>
  );

  let body: ReactElement;
  if (isMobile) {
    body = (
      <div className={cn('flex h-full w-full flex-col', NAV_SURFACE)} data-testid="nav-drawer">
        <div className="flex h-[49px] shrink-0 items-center justify-between border-b border-[var(--live-chrome-line)] pr-[4px] pl-[18px]">
          <b className="text-[15px] font-semibold">{t('navMenuTitle')}</b>
          <SheetClose
            data-sidebar="mobile-close"
            render={<button type="button" className={topbarIconButton(false)} />}
            aria-label={t('navMenuCloseDrawer')}
          >
            <X aria-hidden="true" />
          </SheetClose>
        </div>
        {accordion(true)}
      </div>
    );
  } else if (state === 'collapsed') {
    body = (
      <Rail
        model={model}
        handlers={handlers}
        profile={profile}
        onToggle={toggleSidebar}
        onIntent={warm}
        brandId={activeBrandId}
        boardsOpen={boardsOpen}
        onToggleBoard={toggleBoard}
      />
    );
  } else {
    body = (
      <div className={cn('flex h-full w-full flex-col', NAV_SURFACE)} data-testid="nav-open">
        <div className="flex h-[43px] shrink-0 items-center justify-between border-b border-[var(--live-chrome-line)] px-[10px]">
          <button
            type="button"
            className={topbarIconButton(false)}
            aria-label={t('navMenuClose')}
            title={t('navMenuClose')}
            onClick={toggleSidebar}
            data-testid="nav-menu-toggle"
          >
            <PanelLeftClose aria-hidden="true" />
          </button>
          <button
            type="button"
            className={cn(topbarChip('ghost'), 'gap-[6px] text-[12px]')}
            aria-label={t('search_k_adc4c57')}
            onClick={() => openPalette(true)}
            data-testid="nav-search"
          >
            <Search aria-hidden="true" />
            <kbd className={NAV_KBD}>⌘K</kbd>
          </button>
        </div>
        {accordion(false)}
      </div>
    );
  }

  return (
    <>
      {access.hasLive && activeBrandId ? (
        <Suspense fallback={null}>
          <LiveMenuBridge key={activeBrandId} brandId={activeBrandId} onFacts={takeFacts} />
        </Suspense>
      ) : null}
      {/* Outside <Sidebar>: the phone drawer unmounts its content, and Top up must stay reachable. */}
      <TopUpDialog view={billing} brandId={activeBrandId} owner={owner} />
      <Sidebar
        collapsible="icon"
        mobileWidth={PHONE_WIDTH}
        mobileCloseButton={false}
        className="border-r border-[var(--live-chrome-line)] [view-transition-name:app-sidebar]"
      >
        {body}
      </Sidebar>
    </>
  );
}

export function AppSidebar(props: AppSidebarProps) {
  return (
    <Suspense fallback={null}>
      <AppSidebarInner {...props} />
    </Suspense>
  );
}
