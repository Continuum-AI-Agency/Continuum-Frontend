'use client';

// Bar 1's panel tabs (owner-approved mockup, 2026-12-14; navigation v2, owner 2027-01-01 night):
// "Ahora", then the boards people made, by hand, from a Claude chat or from the MCP. The brand's
// starter boards (Canales Pagos, Orgánico, Creativos) and Ejecutar moved to the left menu, where
// each section ends with its «Live» row; while one of them is open no tab here is selected (NV8 a).
//
//   - A panel a person locked wears a lock after its name (the mockup's sign for it).
//   - Tabs that do not fit go to "N más" (a list of them); Ahora and the open one always stay in
//     sight. On a phone (NV6 a, screen 09) Ahora stays fixed, the other tabs scroll sideways in a
//     strip beside it, and «+N» (how many are out of view) opens a sheet with every tab, the open
//     tab's parts and the "+" menu's entries, as does the open tab pressed again.
//   - "+" opens a new panel or the module library, and holds the places the column used to keep:
//     Conversaciones (the sessions view), Archivo and "Rehacer desde un enlace".
//   - A saved panel's own actions (rename, lock, who sees it, share its link, use it as a
//     template, archive) are its tab's menu: a right-click, or the keyboard's menu key.
//   - Every tab has an index (owner pick A, 2026-12-28; ../index): pressing a tab opens it and
//     drops the list of its parts under it; pressing the open tab again closes the list.
//
// The row lives in the app header: it is portalled into the slot the header leaves for a page's own
// controls, as the Performance+ bar is, followed by the open panel's tools (LiveHeader), so Live has
// one top bar instead of two (owner decision 2026-12-17). Without that slot it stands on its own.

import { type LiveCanvas, liveUseCaseOf } from '@continuum/contracts';
import { useTranslations } from 'next-intl';
import {
  type ReactNode,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Archive,
  Bookmark,
  ChevronDown,
  Copy,
  History,
  LayoutGrid,
  Library,
  Link2,
  Lock,
  LockOpen,
  Pencil,
  Plus,
  Radio,
  Share2,
} from '@/components/icons';
import { useShareCopy } from '@/components/live/share/copy';
import { AppHeaderSlot } from '@/components/navigation/AppHeaderSlot';
import type { LiveToolTab } from '@/components/navigation/toolCatalog';
import { useToastContext } from '@/components/ui/ToastProvider';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useRouter } from '@/i18n/navigation';
import { useLiveCanvases, useRenameLiveCanvas, useSetLiveCanvasLock } from '@/lib/live/api';
import { isArchiveUnavailable, useSetLiveCanvasArchived } from '@/lib/live/archive';
import { useAfterIdle } from '@/lib/live/useAfterIdle';
import { cn } from '@/lib/utils';
import { useCallTabMarks } from '../calllive/hooks';
import { BoardPrivacyMenuItems, useCanSetBoardPrivacy } from '../canvases/BoardPrivacy';
import { CanvasNameDialog } from '../canvases/CanvasNameDialog';
import { useNavCopy } from '../canvases/navCopy';
import { customTabCanvases } from '../canvases/starters';
import { createTabIndexHandle, TabIndexMenu, tabIndexTriggerId } from '../index/TabIndexMenu';
import { type SheetAction, TabIndexSheet } from '../index/TabIndexSheet';
import { lazyPart, preloadWhenIdle } from '../now/lazyPart';
import { useLiveContext } from '../shell/LiveContext';
import { USECASE_ICON } from '../usecases/UseCasePicker';
import { useFreshBoards } from './freshBoards';
import {
  TopbarContextMenu,
  TopbarContextMenuContent,
  TopbarContextMenuTrigger,
  TopbarMenu,
  TopbarMenuContent,
  TopbarMenuItem,
  TopbarMenuSeparator,
  TopbarMenuTrigger,
} from './TopbarMenu';
import { measureStrip, tabsOutOfView } from './tabStrip';
import { TOPBAR_PHONE_QUERY, topbarTab } from './topbarStyles';
import { useTabPrefetch } from './useTabPrefetch';

const ShareDialogPart = lazyPart('ShareDialog', () =>
  import('@/components/live/share/ShareDialog').then((loaded) => loaded.ShareDialog),
);
const TemplateDialogPart = lazyPart('UseAsTemplateDialog', () =>
  import('@/components/live/recipe/UseAsTemplateDialog').then(
    (loaded) => loaded.UseAsTemplateDialog,
  ),
);
const SaveCanvasDialogPart = lazyPart('SaveCanvasDialog', () =>
  import('../canvases/CanvasNameDialog').then((loaded) => loaded.SaveCanvasDialog),
);
const ArchiveDialogPart = lazyPart('ArchiveDialog', () =>
  import('../canvases/ArchiveDialog').then((loaded) => loaded.ArchiveDialog),
);
preloadWhenIdle([ShareDialogPart, TemplateDialogPart, SaveCanvasDialogPart, ArchiveDialogPart]);

export { type StarterKind, starterKindOf, tabCanvases } from '../canvases/starters';

/**
 * How many tabs fit before "N más": the open one always stays, taking the last visible place when
 * it would otherwise fall into the list, and so does every `pinned` tab (Ahora, the bar's fixed
 * first tab). Widths are the tabs' own, measured; `room` is the row minus "+" (and minus "N más"
 * once something overflows). The others fill what is left, in their order.
 */
export function fitTabs(
  widths: readonly number[],
  room: number,
  moreWidth: number,
  activeIndex: number,
  pinned: readonly number[] = [],
): { visible: number[]; hidden: number[] } {
  const all = widths.map((_, index) => index);
  const total = widths.reduce((sum, width) => sum + width, 0);
  if (total <= room) return { visible: all, hidden: [] };
  const budget = room - moreWidth;
  const kept = new Set(pinned.filter((index) => index >= 0 && index < widths.length));
  if (activeIndex >= 0 && activeIndex < widths.length) kept.add(activeIndex);
  let used = [...kept].reduce((sum, index) => sum + (widths[index] ?? 0), 0);
  for (const index of all) {
    if (kept.has(index)) continue;
    const width = widths[index] ?? 0;
    if (used + width > budget) break;
    kept.add(index);
    used += width;
  }
  return {
    visible: all.filter((index) => kept.has(index)),
    hidden: all.filter((index) => !kept.has(index)),
  };
}

type Tab = {
  /** Null for Ahora. */
  id: string | null;
  label: string;
  icon: ReactNode;
  /** Wears the lock glyph: a panel a person locked. */
  locked: boolean;
  canvas: LiveCanvas | null;
  /** A board a Claude conversation opened, not opened here yet (freshBoards): outlined, a dot. */
  fresh?: boolean;
};

/** The «Herramientas» a tab's index ends with: Ahora's; a tab a person made has none. */
const toolsOf = (tab: Tab): LiveToolTab | null => (tab.id === null ? 'now' : null);

/** The open tab's chevron: it opens the tab's index, and turns over while the index is open. */
const TAB_CHEVRON = 'size-[13px]! -mr-[3px] -ml-[2px] opacity-75 transition-transform';

function TabLabel({
  tab,
  frozenLabel,
  newLabel,
  measure = false,
  chevron = false,
}: {
  tab: Tab;
  frozenLabel: string;
  newLabel?: string;
  /** The invisible copy that is only measured: no name, no test id. */
  measure?: boolean;
  /** The open tab wears the chevron of its index. */
  chevron?: boolean;
}) {
  return (
    <>
      {tab.icon}
      <span className="min-w-0 max-w-[180px] truncate">{tab.label}</span>
      {tab.locked ? (
        <Lock
          className="text-[var(--live-chrome-ink-faint)]"
          {...(measure
            ? { 'aria-hidden': true }
            : { 'aria-label': frozenLabel, role: 'img', 'data-testid': 'live-tab-frozen' })}
        />
      ) : null}
      {tab.fresh ? (
        <span
          className="size-[6px] shrink-0 rounded-full bg-[var(--live-chrome-accent)]"
          {...(measure
            ? { 'aria-hidden': true }
            : { role: 'img', 'aria-label': newLabel, 'data-testid': 'live-tab-fresh' })}
        />
      ) : null}
      {chevron ? <ChevronDown aria-hidden="true" className={TAB_CHEVRON} /> : null}
    </>
  );
}

/** A new board's tab (mockups 08/12): outlined in violet until it is opened. */
const FRESH_TAB =
  'data-[fresh=true]:shadow-[inset_0_0_0_1.5px_var(--live-chrome-accent)] data-[fresh=true]:text-[var(--live-chrome-ink)]';

/** A saved panel's own menu, on its tab. */
function SavedTabMenu({
  canvas,
  active,
  onOpenCanvas,
  onRename,
  onShare,
  onTemplate,
}: {
  canvas: LiveCanvas;
  active: boolean;
  onOpenCanvas: (canvasId: string | null) => void;
  onRename: (canvas: LiveCanvas) => void;
  onShare: (canvas: LiveCanvas) => void;
  onTemplate: (canvas: LiveCanvas) => void;
}) {
  const t = useTranslations('dashboard');
  const shareCopy = useShareCopy();
  const nav = useNavCopy();
  const toast = useToastContext();
  const { brandId } = useLiveContext();
  const lock = useSetLiveCanvasLock(brandId);
  const archive = useSetLiveCanvasArchived(brandId);
  const canSetPrivacy = useCanSetBoardPrivacy(brandId, canvas);
  return (
    <TopbarContextMenuContent className="w-[240px]" data-testid="live-tab-menu">
      <TopbarMenuItem icon={<Pencil />} onClick={() => onRename(canvas)}>
        {t('live_canvases_rename')}
      </TopbarMenuItem>
      <TopbarMenuItem
        icon={canvas.locked ? <LockOpen /> : <Lock />}
        onClick={() =>
          lock.mutate(
            { canvasId: canvas.id, locked: !canvas.locked },
            {
              onError: () => toast?.show({ title: t('live_canvases_failed'), variant: 'error' }),
            },
          )
        }
      >
        {canvas.locked ? t('live_canvases_unlock') : t('live_canvases_lock')}
      </TopbarMenuItem>
      <TopbarMenuSeparator />
      <BoardPrivacyMenuItems brandId={brandId} canvas={canvas} canSet={canSetPrivacy} />
      <TopbarMenuSeparator />
      <TopbarMenuItem
        icon={<Share2 />}
        onClick={() => onShare(canvas)}
        data-testid="live-tab-share"
      >
        {shareCopy.share}
      </TopbarMenuItem>
      <TopbarMenuItem
        icon={<Copy />}
        onClick={() => onTemplate(canvas)}
        data-testid="live-tab-template"
      >
        {t('live_canvases_use_as_template')}
      </TopbarMenuItem>
      <TopbarMenuSeparator />
      <TopbarMenuItem
        icon={<Archive />}
        data-testid="live-tab-archive"
        onClick={() =>
          archive.mutate(
            { canvasId: canvas.id, archived: true },
            {
              onSuccess: () => {
                toast?.show({ title: nav.archived(canvas.name) });
                if (active) onOpenCanvas(null);
              },
              onError: (error) =>
                toast?.show({
                  title: isArchiveUnavailable(error) ? nav.archiveUnavailable : nav.archiveFailed,
                  variant: 'error',
                }),
            },
          )
        }
      >
        {nav.archiveBoard}
      </TopbarMenuItem>
    </TopbarContextMenuContent>
  );
}

export type LiveTabsProps = {
  /** The open panel's tools (LiveHeader), drawn after the tabs in the same bar. */
  tools?: ReactNode;
  onOpenCanvas: (canvasId: string | null) => void;
  onShowSessions?: () => void;
  onRemake?: () => void;
  /** Sessions is on screen instead of a panel: no tab is the open one. */
  inSessions?: boolean;
  /** Overrides the list read (the dev harness draws a fixed set). */
  canvases?: readonly LiveCanvas[];
  /** Ejecutar is on screen (opened from the left menu): no tab is the open one. */
  inExecute?: boolean;
};

export function LiveTabs({
  onOpenCanvas,
  onShowSessions,
  onRemake,
  inSessions = false,
  canvases,
  inExecute = false,
}: LiveTabsProps) {
  const t = useTranslations('dashboard');
  const nav = useNavCopy();
  const router = useRouter();
  const toast = useToastContext();
  const { brandId, canvasId } = useLiveContext();
  const read = useLiveCanvases(brandId, canvases === undefined);
  const rename = useRenameLiveCanvas(brandId);
  const phone = useMediaQuery(TOPBAR_PHONE_QUERY);
  const [renaming, setRenaming] = useState<LiveCanvas | null>(null);
  const [sharing, setSharing] = useState<LiveCanvas | null>(null);
  const [templating, setTemplating] = useState<LiveCanvas | null>(null);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  // The tabs' one index menu (every desktop tab is its trigger), and the phone's picker sheet.
  const [indexHandle] = useState(createTabIndexHandle);
  const [sheetOpen, setSheetOpen] = useState(false);
  const idle = useAfterIdle();

  // A board a call runs on shows the red dot; a board kept for the next call, a bookmark (calllive).
  const callMarks = useCallTabMarks(brandId, idle && canvases === undefined);

  // A board a Claude conversation opened is new until it is opened here (mockups 08/12).
  const customs = useMemo(() => customTabCanvases(canvases ?? read.data), [canvases, read.data]);
  const { fresh, toAnnounce, announced } = useFreshBoards(
    brandId,
    customs,
    inSessions || inExecute ? null : canvasId,
  );
  useEffect(() => {
    for (const id of toAnnounce) {
      const board = customs.find((canvas) => canvas.id === id);
      if (!board) continue;
      announced(id);
      toast?.show({
        title: t('live_claude_board_title', { name: board.name }),
        description: t('live_claude_board_body'),
        variant: 'info',
        durationMs: 10_000,
        dedupeKey: `claude-board:${id}`,
        action: { label: t('live_claude_board_open'), onClick: () => onOpenCanvas(id) },
      });
    }
  }, [toAnnounce, customs, announced, toast, t, onOpenCanvas]);

  const tabs = useMemo<Tab[]>(() => {
    const panel = (canvas: LiveCanvas): Tab => {
      const useCase = liveUseCaseOf(canvas);
      return {
        id: canvas.id,
        label: canvas.name,
        icon: callMarks.live.has(canvas.id) ? (
          <span
            aria-hidden="true"
            className="inline-block size-2 rounded-full bg-[var(--live-bad)]"
            data-testid="call-tab-live"
          />
        ) : callMarks.kept.has(canvas.id) ? (
          <Bookmark aria-hidden="true" data-testid="call-tab-kept" />
        ) : useCase ? (
          USECASE_ICON[useCase]
        ) : (
          <LayoutGrid aria-hidden="true" />
        ),
        locked: canvas.locked,
        canvas,
        fresh: fresh.has(canvas.id),
      };
    };
    // A phone puts a new board right after Ahora, where the strip shows it (mockup 12).
    const ordered = phone
      ? [
          ...customs.filter((canvas) => fresh.has(canvas.id)),
          ...customs.filter((canvas) => !fresh.has(canvas.id)),
        ]
      : customs;
    return [
      {
        id: null,
        label: t('live_canvases_now'),
        icon: <Radio aria-hidden="true" />,
        locked: false,
        canvas: null,
      },
      ...ordered.map(panel),
    ];
  }, [customs, fresh, phone, t, callMarks]);
  // A starter board or Ejecutar (the left menu's) on screen: none of these tabs is the open one.
  const activeIndex = inSessions || inExecute ? -1 : tabs.findIndex((tab) => tab.id === canvasId);

  // Overflow: every tab is measured once in an invisible copy of the row, then as many as fit
  // are drawn; the rest go to "N más". A phone scrolls the row instead.
  const rowRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState<number | null>(null);
  const [widths, setWidths] = useState<number[]>([]);
  const [extras, setExtras] = useState({ more: 0, plus: 0 });
  useLayoutEffect(() => {
    const measure = measureRef.current;
    if (!measure) return;
    const cells = [...measure.querySelectorAll<HTMLElement>('[data-measure-tab]')];
    // 2px between tabs (the mockup's gap) is part of each tab's place.
    setWidths(cells.map((cell) => cell.getBoundingClientRect().width + 2));
    const more = measure.querySelector<HTMLElement>('[data-measure-more]');
    const plus = measure.querySelector<HTMLElement>('[data-measure-plus]');
    setExtras({
      more: (more?.getBoundingClientRect().width ?? 0) + 2,
      plus: plus?.getBoundingClientRect().width ?? 0,
    });
  }, [tabs]);
  useEffect(() => {
    const row = rowRef.current;
    if (!row) return;
    const update = () => setRoom(row.getBoundingClientRect().width);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(row);
    return () => observer.disconnect();
  }, []);
  const { visible, hidden } = useMemo(() => {
    // Not laid out yet (or no layout at all): everything shows until the row has a width.
    if (phone || room === null || room <= 0 || widths.length !== tabs.length) {
      return { visible: tabs.map((_, index) => index), hidden: [] as number[] };
    }
    // Ahora and a new Claude board stay in sight (mockup 08).
    const pinned = tabs.flatMap((tab, index) => (index === 0 || tab.fresh ? [index] : []));
    return fitTabs(widths, room - extras.plus, extras.more, activeIndex, pinned);
  }, [phone, room, widths, tabs, extras, activeIndex]);

  // The phone's strip: «+N» counts its tabs out of view, and the open tab scrolls into it.
  const stripRef = useRef<HTMLDivElement>(null);
  const [outOfView, setOutOfView] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: tabs is the intended trigger — the strip's tabs change, so it is measured again.
  useLayoutEffect(() => {
    if (!phone) return;
    const strip = stripRef.current;
    if (!strip) {
      setOutOfView(0);
      return;
    }
    const count = () => {
      const { tabs: spans, view } = measureStrip(strip);
      setOutOfView(tabsOutOfView(spans, view));
    };
    count();
    strip.addEventListener('scroll', count, { passive: true });
    const observer = new ResizeObserver(count);
    observer.observe(strip);
    return () => {
      strip.removeEventListener('scroll', count);
      observer.disconnect();
    };
  }, [phone, tabs]);

  const frozenLabel = t('live_canvases_locked');
  const newLabel = t('live_tab_new');
  const prefetch = useTabPrefetch();
  // A board tab other than the open one reads ahead of its click (useTabPrefetch).
  const prefetchOf = (tab: Tab, active: boolean) => (active ? undefined : prefetch(tab.id));
  const openTab = useCallback((tab: Tab) => onOpenCanvas(tab.id), [onOpenCanvas]);
  const tabKey = (tab: Tab) => tab.id ?? 'now';
  const activeTab = activeIndex >= 0 ? tabs[activeIndex] : null;
  const activeKey = activeTab ? tabKey(activeTab) : null;
  // On a phone the open tab scrolls into the strip (only the strip moves, never the page).
  useEffect(() => {
    if (!phone || !activeKey) return;
    const strip = stripRef.current;
    const tab = strip?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!strip || !tab) return;
    const view = strip.getBoundingClientRect();
    const box = tab.getBoundingClientRect();
    if (box.left < view.left) strip.scrollLeft -= view.left - box.left;
    else if (box.right > view.right) strip.scrollLeft += box.right - view.right;
  }, [phone, activeKey]);

  // The index follows the tab a press opened. A tab opened some other way (the chat, Archivo)
  // closes it; one opened from "N más" opens it once its tab is in the row.
  const pressedKey = useRef<string | null>(null);
  const indexAfterMore = useRef<string | null>(null);
  const shownKey = useRef(activeKey);
  useEffect(() => {
    if (shownKey.current === activeKey) return;
    shownKey.current = activeKey;
    const pressed = pressedKey.current === activeKey;
    pressedKey.current = null;
    if (!pressed && indexAfterMore.current !== activeKey && indexHandle.isOpen) indexHandle.close();
  }, [activeKey, indexHandle]);
  useEffect(() => {
    const key = indexAfterMore.current;
    if (!key || phone || key !== activeKey || !visible.includes(activeIndex)) return;
    indexAfterMore.current = null;
    // After the "N más" menu has closed and handed its focus back.
    const timer = window.setTimeout(() => {
      const id = tabIndexTriggerId(key);
      if (document.getElementById(id)) indexHandle.open(id);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [activeKey, activeIndex, visible, phone, indexHandle]);

  const tabButton = (tab: Tab, index: number) => {
    const active = index === activeIndex;
    const key = tabKey(tab);
    const common = {
      role: 'tab' as const,
      'aria-selected': active,
      'data-testid': tab.id ? 'live-tab' : 'live-tab-now',
      'data-canvas-id': tab.id ?? undefined,
      'data-active': active ? 'true' : undefined,
      'data-fresh': tab.fresh && !active ? 'true' : undefined,
      ...prefetchOf(tab, active),
    };
    // A phone has no index menu: a tab opens its panel, and the open one opens the sheet. No
    // chevron: «+N» at the bar's end is the sheet's door, and the strip needs the room.
    const button = phone ? (
      <button
        key={key}
        type="button"
        {...common}
        onClick={() => (active ? setSheetOpen(true) : openTab(tab))}
        className={topbarTab(active, cn('shrink-0', FRESH_TAB))}
      >
        <TabLabel tab={tab} frozenLabel={frozenLabel} newLabel={newLabel} />
      </button>
    ) : (
      // A tab opens its panel and, on the same press, its index (the menu's own trigger behaviour:
      // the open tab pressed again closes it). The panel on screen is never opened again.
      <TopbarMenuTrigger
        key={key}
        handle={indexHandle}
        payload={key}
        id={tabIndexTriggerId(key)}
        {...common}
        onClick={() => {
          if (active) return;
          pressedKey.current = key;
          openTab(tab);
        }}
        className={topbarTab(
          active,
          cn('data-[popup-open]:[&>svg:last-child]:rotate-180', FRESH_TAB),
        )}
      >
        <TabLabel tab={tab} frozenLabel={frozenLabel} newLabel={newLabel} chevron={active} />
      </TopbarMenuTrigger>
    );
    if (!tab.canvas) return button;
    const canvas = tab.canvas;
    return (
      <TopbarContextMenu
        key={tab.id}
        // A tab's own menu (Renombrar, Compartir, Archivar) replaces its index.
        onOpenChange={(open) => {
          if (open) indexHandle.close();
        }}
      >
        <TopbarContextMenuTrigger render={button} />
        <SavedTabMenu
          canvas={canvas}
          active={active}
          onOpenCanvas={onOpenCanvas}
          onRename={setRenaming}
          onShare={setSharing}
          onTemplate={setTemplating}
        />
      </TopbarContextMenu>
    );
  };

  const plusItems = (
    <>
      <TopbarMenuItem
        icon={<Plus />}
        onClick={() => setCreating(true)}
        data-testid="live-new-panel"
      >
        {t('live_topbar_new_panel')}
      </TopbarMenuItem>
      <TopbarMenuItem
        icon={<Library />}
        onClick={() => router.push('/dashboard/modules')}
        data-testid="live-all-modules-link"
      >
        {t('live_topbar_library')}
      </TopbarMenuItem>
      <TopbarMenuSeparator />
      {onShowSessions ? (
        <TopbarMenuItem
          icon={<History />}
          onClick={onShowSessions}
          data-testid="live-menu-sessions"
        >
          {t('live_topbar_sessions')}
        </TopbarMenuItem>
      ) : null}
      <TopbarMenuItem
        icon={<Archive />}
        onClick={() => setArchiveOpen(true)}
        data-testid="live-canvas-archive-open"
      >
        {nav.archive}
      </TopbarMenuItem>
      {onRemake ? (
        <TopbarMenuItem icon={<Link2 />} onClick={onRemake} data-testid="live-menu-remake">
          {t('live_topbar_remake')}
        </TopbarMenuItem>
      ) : null}
    </>
  );

  // The phone's sheet (from «+N» or the open tab): every tab, the open tab's parts, the "+" entries.
  const sheetActions: SheetAction[] = [
    {
      key: 'new',
      icon: <Plus aria-hidden="true" />,
      label: t('live_topbar_new_panel'),
      onSelect: () => setCreating(true),
      testId: 'live-new-panel',
    },
    ...(onShowSessions
      ? [
          {
            key: 'sessions',
            icon: <History aria-hidden="true" />,
            label: t('live_topbar_sessions'),
            onSelect: onShowSessions,
            testId: 'live-menu-sessions',
          },
        ]
      : []),
    {
      key: 'archive',
      icon: <Archive aria-hidden="true" />,
      label: nav.archive,
      onSelect: () => setArchiveOpen(true),
      testId: 'live-canvas-archive-open',
    },
    {
      key: 'library',
      icon: <Library aria-hidden="true" />,
      label: t('live_topbar_library'),
      onSelect: () => router.push('/dashboard/modules'),
      testId: 'live-all-modules-link',
    },
    ...(onRemake
      ? [
          {
            key: 'remake',
            icon: <Link2 aria-hidden="true" />,
            label: t('live_topbar_remake'),
            onSelect: onRemake,
            testId: 'live-menu-remake',
          },
        ]
      : []),
  ];
  const phoneBar = (
    <>
      <div
        role="tablist"
        aria-label={t('live_topbar_tabs')}
        className="flex h-full min-w-0 flex-1 items-center gap-[2px]"
        data-testid="live-tabs"
      >
        {tabs[0] ? tabButton(tabs[0], 0) : null}
        {tabs.length > 1 ? (
          <div
            ref={stripRef}
            role="presentation"
            className="flex h-full min-w-0 flex-1 items-center gap-[2px] overflow-x-auto overscroll-x-contain [scrollbar-width:none] data-[fade=true]:[mask-image:linear-gradient(to_right,black_calc(100%-28px),transparent)] [&::-webkit-scrollbar]:hidden"
            data-fade={outOfView > 0 ? 'true' : undefined}
            data-testid="live-tabs-strip"
          >
            {tabs.slice(1).map((tab, index) => tabButton(tab, index + 1))}
          </div>
        ) : null}
      </div>
      <button
        type="button"
        aria-label={t('live_topbar_tabs')}
        aria-haspopup="dialog"
        aria-expanded={sheetOpen}
        className={topbarTab(
          false,
          'shrink-0 tabular-nums font-semibold data-[open=true]:text-[var(--live-chrome-ink)]',
        )}
        data-open={sheetOpen ? 'true' : undefined}
        onClick={() => setSheetOpen(true)}
        data-testid="live-tabs-picker"
      >
        {outOfView > 0 ? (
          <span
            className="rounded-full bg-[color-mix(in_srgb,var(--live-chrome-ink)_6%,transparent)] px-[9px] py-[3px] text-[var(--live-chrome-ink)]"
            data-testid="live-tabs-picker-count"
          >
            +{outOfView}
          </span>
        ) : (
          <ChevronDown aria-hidden="true" />
        )}
      </button>
      <TabIndexSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        brandId={brandId}
        tabs={tabs.map((tab) => ({
          key: tabKey(tab),
          label: tab.label,
          icon: tab.icon,
          count: null,
          locked: tab.locked ? <Lock aria-label={frozenLabel} role="img" /> : undefined,
          tools: toolsOf(tab),
        }))}
        activeKey={activeKey}
        onOpenTab={(key) => {
          const tab = tabs.find((candidate) => tabKey(candidate) === key);
          if (tab) openTab(tab);
        }}
        actions={sheetActions}
      />
    </>
  );

  const plusMenu = (
    <TopbarMenu>
      <TopbarMenuTrigger
        aria-label={t('live_topbar_new')}
        title={t('live_topbar_new')}
        className={topbarTab(false, 'data-[popup-open]:text-[var(--live-chrome-ink)]')}
        data-testid="live-tab-new"
      >
        <Plus aria-hidden="true" />
      </TopbarMenuTrigger>
      <TopbarMenuContent align="start" className="w-[260px]" data-testid="live-tab-new-menu">
        {plusItems}
      </TopbarMenuContent>
    </TopbarMenu>
  );

  return (
    <div className="relative flex h-full min-w-0 flex-1 items-center" data-testid="live-tabs-bar">
      {/* The invisible copy every tab is measured in. */}
      <div
        ref={measureRef}
        aria-hidden="true"
        className="pointer-events-none invisible absolute top-0 left-0 flex items-center gap-[2px]"
      >
        {tabs.map((tab, index) => (
          <span key={tabKey(tab)} data-measure-tab className={topbarTab(index === activeIndex)}>
            <TabLabel tab={tab} frozenLabel={frozenLabel} measure chevron={index === activeIndex} />
          </span>
        ))}
        <span data-measure-more className={topbarTab(false)}>
          <ChevronDown />
          {t('live_topbar_more', { count: 99 })}
        </span>
        <span data-measure-plus className={topbarTab(false)}>
          <Plus />
        </span>
      </div>
      <div ref={rowRef} className="flex h-full min-w-0 flex-1 items-center">
        {phone ? (
          phoneBar
        ) : (
          <>
            <div
              role="tablist"
              aria-label={t('live_topbar_tabs')}
              className="flex h-full shrink-0 items-center gap-[2px]"
              data-testid="live-tabs"
            >
              {visible.map((index) => {
                const tab = tabs[index];
                return tab ? tabButton(tab, index) : null;
              })}
            </div>
            {hidden.length > 0 ? (
              <TopbarMenu>
                <TopbarMenuTrigger
                  className={topbarTab(
                    false,
                    'ml-[2px] data-[popup-open]:text-[var(--live-chrome-ink)]',
                  )}
                  data-testid="live-tabs-more"
                >
                  <ChevronDown aria-hidden="true" />
                  {t('live_topbar_more', { count: hidden.length })}
                </TopbarMenuTrigger>
                <TopbarMenuContent
                  align="start"
                  className="w-[260px]"
                  data-testid="live-tabs-more-menu"
                >
                  {hidden.map((index) => {
                    const tab = tabs[index];
                    if (!tab) return null;
                    return (
                      <TopbarMenuItem
                        key={tabKey(tab)}
                        icon={tab.icon}
                        onClick={() => {
                          // It moves into the row and opens its index there.
                          indexAfterMore.current = tabKey(tab);
                          openTab(tab);
                        }}
                        {...prefetchOf(tab, index === activeIndex)}
                        trail={
                          tab.locked ? <Lock aria-label={frozenLabel} role="img" /> : undefined
                        }
                      >
                        {tab.label}
                      </TopbarMenuItem>
                    );
                  })}
                </TopbarMenuContent>
              </TopbarMenu>
            ) : null}
            <span className="ml-[2px] flex h-full shrink-0 items-center">{plusMenu}</span>
            <TabIndexMenu
              handle={indexHandle}
              brandId={brandId}
              tabOf={(key) => {
                const tab = tabs.find((candidate) => tabKey(candidate) === key);
                return tab ? { key, label: tab.label, icon: tab.icon, tools: toolsOf(tab) } : null;
              }}
            />
          </>
        )}
      </div>

      {archiveOpen ? (
        <Suspense fallback={null}>
          <ArchiveDialogPart.Component
            brandId={brandId}
            open
            onOpenChange={setArchiveOpen}
            onOpenCanvas={(id) => onOpenCanvas(id)}
          />
        </Suspense>
      ) : null}
      {creating || SaveCanvasDialogPart.loaded() ? (
        <Suspense fallback={null}>
          <SaveCanvasDialogPart.Component
            brandId={brandId}
            open={creating}
            onOpenChange={setCreating}
            onSaved={onOpenCanvas}
          />
        </Suspense>
      ) : null}
      {sharing ? (
        <Suspense fallback={null}>
          <ShareDialogPart.Component
            brandId={brandId}
            canvasId={sharing.id}
            canvasName={sharing.name}
            open
            onOpenChange={(open) => {
              if (!open) setSharing(null);
            }}
          />
        </Suspense>
      ) : null}
      {templating ? (
        <Suspense fallback={null}>
          <TemplateDialogPart.Component
            brandId={brandId}
            canvasId={templating.id}
            canvasName={templating.name}
            open
            onOpenChange={(open) => {
              if (!open) setTemplating(null);
            }}
          />
        </Suspense>
      ) : null}
      <CanvasNameDialog
        open={renaming !== null}
        onOpenChange={(open) => {
          if (!open) setRenaming(null);
        }}
        title={t('live_canvases_rename_title')}
        initialName={renaming?.name ?? ''}
        withLock={false}
        pending={rename.isPending}
        onSubmit={(name) => {
          if (!renaming) return;
          rename.mutate(
            { canvasId: renaming.id, name },
            {
              onSuccess: () => setRenaming(null),
              onError: () => toast?.show({ title: t('live_canvases_failed'), variant: 'error' }),
            },
          );
        }}
      />
    </div>
  );
}

/**
 * The tabs and the open panel's tools in the app header's slot: one bar. Without a header (a host that renders none) they
 * stand as the page's own first row, in the same bar, so nothing they carry is lost.
 */
export function LiveTabsInHeader(props: LiveTabsProps) {
  const { tools, ...tabProps } = props;
  return (
    <AppHeaderSlot fallbackClassName="flex h-[43px] shrink-0 items-center border-b border-[var(--live-chrome-line)] bg-[var(--live-surface)] px-[12px]">
      <div
        className="flex h-full min-w-0 flex-1 items-center gap-[8px]"
        data-testid="live-topbar-row"
      >
        <LiveTabs {...tabProps} />
        {tools}
      </div>
    </AppHeaderSlot>
  );
}
