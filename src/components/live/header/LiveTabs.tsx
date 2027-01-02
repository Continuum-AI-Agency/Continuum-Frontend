'use client';

// Bar 1's panel tabs (owner-approved mockup, 2026-12-14): "Ahora", then the brand's starter panels
// (Pagos, Orgánico, Creativos — the Backend's LIVE_STARTER_CANVASES, locked and maker-less), then
// its saved canvases. They replace the canvas column that used to sit left of the canvas.
//
//   - A panel a person locked wears a lock after its name (the mockup's sign for it). A starter
//     panel is locked by construction (its layout does not follow the context), not by anyone's
//     choice, and a lock there read as a paywall (owner, 2026-12-29: no upsell locks): it wears
//     none. Its menu still says «Desbloquear».
//   - Tabs that do not fit go to "N más" (a list of them); the open one always stays in sight.
//     On a phone the row is one picker: the open tab, which opens the list of every tab and the
//     "+" menu's entries (one bar, owner decision 2026-12-17). It shrinks and truncates its name
//     before it would run under the tools beside it (launch-0108, 390px); at 400px and below it
//     drops the tab's icon so «Ahora» still fits beside the ring, the call button and "…".
//   - "+" opens a new panel or the module library, and holds the places the column used to keep:
//     Conversaciones (the sessions view), Archivo and "Rehacer desde un enlace".
//   - A saved panel's own actions (rename, lock, who sees it, share its link, use it as a
//     template, archive) are its tab's menu: a right-click, or the keyboard's menu key.
//   - "Ejecutar" (its mockup, 2026-12-15) follows the starters: not a panel but the place where
//     what was decided gets done, with the count of its open items once the page is idle.
//   - Every tab has an index (owner pick A, 2026-12-28; ../index): pressing a tab opens it and
//     drops the list of its parts under it; pressing the open tab again closes the list. On a
//     phone the picker opens a sheet with the tabs on top and the open tab's parts below.
//
// The row lives in the app header: it is portalled into the slot the header leaves for a page's own
// controls, as the Performance+ bar is, followed by the open panel's tools (LiveHeader), so Live has
// one top bar instead of two (owner decision 2026-12-17). Without that slot it stands on its own.

import { type LiveCanvas, liveCanvasIsArchived, liveUseCaseOf } from '@continuum/contracts';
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
import { createPortal } from 'react-dom';
import {
  Archive,
  Bookmark,
  ChevronDown,
  CirclePlay,
  Copy,
  History,
  Images,
  LayoutGrid,
  Library,
  Link2,
  Lock,
  LockOpen,
  Megaphone,
  Pencil,
  Plus,
  Radio,
  RotateCcwClock,
  Share2,
  Sprout,
} from '@/components/icons';
import { useShareCopy } from '@/components/live/share/copy';
import { APP_HEADER_MODULE_SLOT_ID } from '@/components/navigation/routes';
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
import { useExecuteTabCount } from '../execute/count';
import { createTabIndexHandle, TabIndexMenu, tabIndexTriggerId } from '../index/TabIndexMenu';
import { type SheetAction, TabIndexSheet } from '../index/TabIndexSheet';
import { lazyPart, preloadWhenIdle } from '../now/lazyPart';
import { useLiveContext } from '../shell/LiveContext';
import { USECASE_ICON } from '../usecases/UseCasePicker';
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
import { topbarTab } from './topbarStyles';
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

/** The phone layout: the tabs scroll sideways and every target is 44px tall. */
export const TOPBAR_PHONE_QUERY = '(max-width: 639.98px)';

export type StarterKind = 'paid' | 'organic' | 'creative';

// The Backend's names today (App/live/starters.ts: «Creativos» / "Creatives") and the older ones.
const STARTER_NAMES: Record<StarterKind, readonly string[]> = {
  paid: ['canales pagos', 'paid channels', 'pagos', 'paid'],
  organic: ['organico', 'organic'],
  creative: ['creativos', 'creatives', 'creative'],
};
const STARTER_ORDER: readonly StarterKind[] = ['paid', 'organic', 'creative'];

const fold = (name: string) => name.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();

/**
 * Which starter panel a canvas is: one the Backend made (no maker) under a starter's name, in
 * either language. A board a person named "Pagos" is theirs, not a starter.
 */
export function starterKindOf(canvas: Pick<LiveCanvas, 'name' | 'createdBy'>): StarterKind | null {
  if (canvas.createdBy !== null) return null;
  const name = fold(canvas.name);
  for (const kind of STARTER_ORDER) if (STARTER_NAMES[kind].includes(name)) return kind;
  return null;
}

/** The saved panels the tabs list, starters first in their own order: archived ones wait in the Archivo. */
export function tabCanvases(canvases: readonly LiveCanvas[] | undefined): LiveCanvas[] {
  const saved = (canvases ?? []).filter(
    (canvas) => canvas.kind === 'saved' && !liveCanvasIsArchived(canvas),
  );
  const rank = (canvas: LiveCanvas) => {
    const kind = starterKindOf(canvas);
    return kind ? STARTER_ORDER.indexOf(kind) : STARTER_ORDER.length;
  };
  return saved
    .map((canvas, index) => ({ canvas, index }))
    .sort((a, b) => rank(a.canvas) - rank(b.canvas) || a.index - b.index)
    .map(({ canvas }) => canvas);
}

/**
 * How many tabs fit before "N más": the open one always stays, taking the last visible place when
 * it would otherwise fall into the list, and so does every `pinned` tab (Ejecutar: every approved
 * mockup keeps it, with its count, in the row). Widths are the tabs' own, measured; `room` is the
 * row minus "+" (and minus "N más" once something overflows). The others fill what is left, in
 * their order.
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
  id: string | null;
  /** A panel (Ahora or a saved one), or the Ejecutar tab. */
  kind: 'panel' | 'execute';
  label: string;
  icon: ReactNode;
  /** Wears the lock glyph: a panel a person locked (never a starter, see the header). */
  locked: boolean;
  canvas: LiveCanvas | null;
  /** Ejecutar's open items. */
  count?: number | null;
};

/** The default tab whose «Herramientas» a tab's index ends with; null for a tab a person made. */
export function toolTabOf(tab: Pick<Tab, 'id' | 'kind' | 'canvas'>): LiveToolTab | null {
  if (tab.kind === 'execute') return 'execute';
  if (tab.canvas) return starterKindOf(tab.canvas);
  return tab.id === null ? 'now' : null;
}

/** Ejecutar's count (`.tc`): violet on soft violet, beside the label. */
const TAB_COUNT =
  'rounded-full bg-[var(--live-chrome-accent-soft)] px-[6px] text-[10.5px] leading-[1.5] font-semibold tabular-nums text-[var(--live-chrome-accent-ink)]';

const STARTER_ICON: Record<StarterKind, ReactNode> = {
  paid: <Megaphone aria-hidden="true" />,
  organic: <Sprout aria-hidden="true" />,
  creative: <Images aria-hidden="true" />,
};

/** The open tab's chevron: it opens the tab's index, and turns over while the index is open. */
const TAB_CHEVRON = 'size-[13px]! -mr-[3px] -ml-[2px] opacity-75 transition-transform';

function TabLabel({
  tab,
  frozenLabel,
  measure = false,
  chevron = false,
}: {
  tab: Tab;
  frozenLabel: string;
  /** The invisible copy that is only measured: no name, no test id. */
  measure?: boolean;
  /** The open tab wears the chevron of its index. */
  chevron?: boolean;
}) {
  return (
    <>
      {tab.icon}
      <span className="min-w-0 max-w-[180px] truncate">{tab.label}</span>
      {tab.count !== undefined && tab.count !== null && tab.count > 0 ? (
        <span
          className={TAB_COUNT}
          {...(measure ? {} : { 'data-testid': 'live-tab-execute-count' })}
        >
          {tab.count > 99 ? '99+' : tab.count}
        </span>
      ) : null}
      {tab.locked ? (
        <Lock
          className="text-[var(--live-chrome-ink-faint)]"
          {...(measure
            ? { 'aria-hidden': true }
            : { 'aria-label': frozenLabel, role: 'img', 'data-testid': 'live-tab-frozen' })}
        />
      ) : null}
      {chevron ? <ChevronDown aria-hidden="true" className={TAB_CHEVRON} /> : null}
    </>
  );
}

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
  /** Opens Ejecutar; without it the tab is not drawn. */
  onOpenExecute?: () => void;
  /** Ejecutar is on screen: its tab is the open one. */
  inExecute?: boolean;
};

export function LiveTabs({
  onOpenCanvas,
  onShowSessions,
  onRemake,
  inSessions = false,
  canvases,
  onOpenExecute,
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
  const executeCount = useExecuteTabCount(brandId, idle && onOpenExecute !== undefined);

  // A board a call runs on shows the red dot; a board kept for the next call, a bookmark (calllive).
  const callMarks = useCallTabMarks(brandId, idle && canvases === undefined);

  const tabs = useMemo<Tab[]>(() => {
    const saved = tabCanvases(canvases ?? read.data);
    const panel = (canvas: LiveCanvas): Tab => {
      const kind = starterKindOf(canvas);
      const useCase = kind ? null : liveUseCaseOf(canvas);
      return {
        id: canvas.id,
        kind: 'panel',
        label: canvas.name,
        icon: callMarks.live.has(canvas.id) ? (
          <span
            aria-hidden="true"
            className="inline-block size-2 rounded-full bg-[var(--live-bad)]"
            data-testid="call-tab-live"
          />
        ) : callMarks.kept.has(canvas.id) ? (
          <Bookmark aria-hidden="true" data-testid="call-tab-kept" />
        ) : kind ? (
          STARTER_ICON[kind]
        ) : useCase ? (
          USECASE_ICON[useCase]
        ) : (
          <LayoutGrid aria-hidden="true" />
        ),
        locked: canvas.locked && kind === null,
        canvas,
      };
    };
    const starters = saved.filter((canvas) => starterKindOf(canvas) !== null);
    const others = saved.filter((canvas) => starterKindOf(canvas) === null);
    return [
      {
        id: null,
        kind: 'panel',
        label: t('live_canvases_now'),
        icon: <Radio aria-hidden="true" />,
        locked: false,
        canvas: null,
      },
      ...starters.map(panel),
      ...(onOpenExecute
        ? [
            {
              id: null,
              kind: 'execute' as const,
              label: t('live_topbar_execute'),
              icon: <CirclePlay aria-hidden="true" />,
              locked: false,
              canvas: null,
              count: executeCount,
            },
          ]
        : []),
      ...others.map(panel),
    ];
  }, [canvases, read.data, t, onOpenExecute, executeCount, callMarks]);
  const activeIndex = inSessions
    ? -1
    : inExecute
      ? tabs.findIndex((tab) => tab.kind === 'execute')
      : tabs.findIndex((tab) => tab.kind === 'panel' && tab.id === canvasId);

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
    const execute = tabs.findIndex((tab) => tab.kind === 'execute');
    return fitTabs(widths, room - extras.plus, extras.more, activeIndex, [execute]);
  }, [phone, room, widths, tabs, extras, activeIndex]);

  const frozenLabel = t('live_canvases_locked');
  const prefetch = useTabPrefetch();
  // A board tab other than the open one reads ahead of its click (useTabPrefetch).
  const prefetchOf = (tab: Tab, active: boolean) =>
    tab.kind === 'panel' && !active ? prefetch(tab.id) : undefined;
  const openTab = useCallback(
    (tab: Tab) => (tab.kind === 'execute' ? onOpenExecute?.() : onOpenCanvas(tab.id)),
    [onOpenCanvas, onOpenExecute],
  );
  const tabKey = (tab: Tab) => (tab.kind === 'execute' ? 'execute' : (tab.id ?? 'now'));
  const activeTab = activeIndex >= 0 ? tabs[activeIndex] : null;
  const activeKey = activeTab ? tabKey(activeTab) : null;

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
    // A tab opens its panel and, on the same press, its index (the menu's own trigger behaviour:
    // the open tab pressed again closes it). The panel on screen is never opened again.
    const button = (
      <TopbarMenuTrigger
        key={key}
        handle={indexHandle}
        payload={key}
        id={tabIndexTriggerId(key)}
        role="tab"
        aria-selected={active}
        onClick={() => {
          if (active) return;
          pressedKey.current = key;
          openTab(tab);
        }}
        {...prefetchOf(tab, active)}
        className={topbarTab(
          active,
          cn(
            'data-[popup-open]:[&>svg:last-child]:rotate-180',
            tab.kind === 'execute' && active
              ? '[&>svg:first-child]:text-[var(--live-chrome-accent)]'
              : undefined,
          ),
        )}
        data-testid={
          tab.kind === 'execute' ? 'live-tab-execute' : tab.id ? 'live-tab' : 'live-tab-now'
        }
        data-canvas-id={tab.id ?? undefined}
        data-active={active ? 'true' : undefined}
      >
        <TabLabel tab={tab} frozenLabel={frozenLabel} chevron={active} />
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

  // A phone has room for one tab: the open one, which opens a sheet with every tab, the open
  // tab's parts and the "+" entries.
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
  const phonePicker = (
    <>
      <button
        type="button"
        aria-label={t('live_topbar_tabs')}
        aria-haspopup="dialog"
        aria-expanded={sheetOpen}
        className={topbarTab(
          true,
          cn(
            'min-w-0 max-w-[210px] shrink max-[400px]:px-[8px] max-[400px]:[&>svg:first-child]:hidden [&>svg:last-child]:transition-transform',
            sheetOpen && '[&>svg:last-child]:rotate-180',
          ),
        )}
        onClick={() => setSheetOpen(true)}
        data-testid="live-tabs-picker"
      >
        {activeTab ? (
          <TabLabel tab={activeTab} frozenLabel={frozenLabel} />
        ) : (
          <>
            <History aria-hidden="true" />
            <span className="max-w-[120px] truncate">{t('live_topbar_sessions')}</span>
          </>
        )}
        <ChevronDown aria-hidden="true" />
      </button>
      <TabIndexSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        brandId={brandId}
        tabs={tabs.map((tab) => ({
          key: tabKey(tab),
          label: tab.label,
          icon: tab.icon,
          count: tab.count ?? null,
          locked: tab.locked ? <Lock aria-label={frozenLabel} role="img" /> : undefined,
          tools: toolTabOf(tab),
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
          phonePicker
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
                return tab
                  ? { key, label: tab.label, icon: tab.icon, tools: toolTabOf(tab) }
                  : null;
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

type SlotLookup =
  | { status: 'pending' }
  | { status: 'found'; slot: HTMLElement }
  | { status: 'none' };

/**
 * The tabs and the open panel's tools in the app header's slot: one bar. Without a header (a host that renders none) they
 * stand as the page's own first row, in the same bar, so nothing they carry is lost.
 */
export function LiveTabsInHeader(props: LiveTabsProps) {
  const [lookup, setLookup] = useState<SlotLookup>({ status: 'pending' });
  useEffect(() => {
    const slot = document.getElementById(APP_HEADER_MODULE_SLOT_ID);
    setLookup(slot ? { status: 'found', slot } : { status: 'none' });
  }, []);
  if (lookup.status === 'pending') return null;
  const { tools, ...tabProps } = props;
  const row = (
    <div
      className="flex h-full min-w-0 flex-1 items-center gap-[8px]"
      data-testid="live-topbar-row"
    >
      <LiveTabs {...tabProps} />
      {tools}
    </div>
  );
  if (lookup.status === 'found') return createPortal(row, lookup.slot);
  return (
    <div
      className={cn(
        'flex h-[43px] shrink-0 items-center border-b border-[var(--live-chrome-line)] bg-[var(--live-surface)] px-[12px]',
      )}
    >
      {row}
    </div>
  );
}
