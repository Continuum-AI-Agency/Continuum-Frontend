'use client';

import { useTranslations } from 'next-intl';
import {
  Fragment,
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useReducer,
  useRef,
  useState,
} from 'react';
import type { GroupImperativeHandle, Layout } from 'react-resizable-panels';
import {
  CalendarDays,
  Check,
  Columns2,
  Maximize2,
  MessageSquare,
  Minimize2,
  Shapes,
  X,
} from '@/components/icons';
import { TopbarMenuItem } from '@/components/live/header/TopbarMenu';
import { Button } from '@/components/ui/button';
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { useToast } from '@/components/ui/ToastProvider';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { cn } from '@/lib/utils';
import { OrganicCanvasSurface } from './OrganicCanvasSurface';
import { useStudioWorkspace } from './useStudioWorkspace';
import {
  layoutsEqual,
  rememberLayout,
  STUDIO_PANES,
  type StudioLayout,
  type StudioLayoutAction,
  type StudioPane,
  studioLayoutReducer,
  writeStudioUrlState,
} from './workspaceLayout';

// The Organic studio: chat, canvas and planner side by side.
//
// Wide screens get resizable panes; expanding one collapses the others to zero width
// rather than unmounting them, so a streaming chat or a half-edited planner draft survives
// an expand. Below 1024px one pane fills the screen and the chat lives in a side sheet that
// stays mounted while closed, so it can be opened over the canvas or the planner.

export const NARROW_STUDIO_QUERY = '(max-width: 1023px)';

export const PANE_LABEL_KEYS = {
  chat: 'paneChat',
  canvas: 'paneCanvas',
  planner: 'panePlanner',
} as const satisfies Record<StudioPane, string>;

export const PANE_ICONS = { chat: MessageSquare, canvas: Shapes, planner: CalendarDays } as const;

const PANE_WEIGHTS: Record<StudioPane, number> = { chat: 3, canvas: 5, planner: 5 };
const PANE_MIN_PX: Record<StudioPane, number> = { chat: 300, canvas: 360, planner: 420 };

/** Default pane sizes as percentages, proportional to each pane's weight. */
export function defaultPaneSizes(panes: StudioPane[]): Record<StudioPane, number> {
  const total = panes.reduce((sum, pane) => sum + PANE_WEIGHTS[pane], 0);
  return Object.fromEntries(
    panes.map((pane) => [pane, Math.round((PANE_WEIGHTS[pane] / total) * 1000) / 10]),
  ) as Record<StudioPane, number>;
}

/**
 * The layout an expansion asks for: the expanded pane at 100% and the rest collapsed, then on
 * restore the sizes saved before expanding (a pane opened meanwhile gets its default share).
 * Null when there is nothing to change.
 */
export function expandedPaneLayout(
  panes: StudioPane[],
  expanded: StudioPane | null,
  saved: { current: Layout | null },
  current: Layout,
): Layout | null {
  if (expanded) {
    saved.current ??= current;
    return Object.fromEntries(panes.map((pane) => [pane, pane === expanded ? 100 : 0]));
  }
  const previous = saved.current;
  if (!previous) return null;
  saved.current = null;
  const defaults = defaultPaneSizes(panes);
  const restored = panes.map((pane) =>
    (previous[pane] ?? 0) > 0 ? (previous[pane] as number) : defaults[pane],
  );
  const total = restored.reduce((sum, size) => sum + size, 0) || 1;
  return Object.fromEntries(panes.map((pane, index) => [pane, (restored[index] / total) * 100]));
}

export type StudioLayoutController = {
  layout: StudioLayout;
  sheetOpen: boolean;
  setSheetOpen: (open: boolean) => void;
  /** Panes this brand can open (the canvas needs AI Studio). */
  available: readonly StudioPane[];
  dispatch: (action: StudioLayoutAction) => void;
  /** Closes a pane, saving the canvas first; a failed save keeps the canvas open. */
  closePane: (pane: StudioPane) => Promise<void>;
  togglePane: (pane: StudioPane) => Promise<void>;
};

/**
 * Pane state with its side effects: every change is recorded in the URL and remembered for
 * the next visit, and a focus request from the workspace (the agent asking for the canvas)
 * opens that pane.
 */
export function useStudioLayoutController(
  initial: StudioLayout,
  available: readonly StudioPane[] = STUDIO_PANES,
): StudioLayoutController {
  const [layout, rawDispatch] = useReducer(studioLayoutReducer, initial);
  const [sheetOpen, setSheetOpen] = useState(
    initial.panes.length === 1 && initial.panes[0] === 'chat',
  );
  const dispatch = useCallback(
    (action: StudioLayoutAction) => {
      if (
        action.type !== 'split' &&
        action.type !== 'close' &&
        action.pane !== null &&
        !available.includes(action.pane)
      ) {
        return;
      }
      if (action.type === 'focus') setSheetOpen(action.pane === 'chat');
      else if (action.type === 'close' && action.pane === 'chat') setSheetOpen(false);
      rawDispatch(action);
    },
    [available],
  );
  const workspace = useStudioWorkspace();
  const { flush, surface } = workspace;
  const { show } = useToast();
  const uiText = useTranslations('organic.studioShell');
  const recorded = useRef(initial);

  useEffect(() => {
    if (layoutsEqual(recorded.current, layout)) return;
    recorded.current = layout;
    writeStudioUrlState({ layout });
    rememberLayout(layout);
  }, [layout]);

  // Only a CHANGE of surface is a request; the provider's starting value is not.
  const lastSurface = useRef(surface);
  useEffect(() => {
    if (surface === lastSurface.current) return;
    lastSurface.current = surface;
    if (surface) dispatch({ type: 'focus', pane: surface });
  }, [dispatch, surface]);

  const closePane = useCallback(
    async (pane: StudioPane) => {
      if (pane === 'canvas' && !(await flush())) {
        show({ title: uiText('canvasSaveFailed'), variant: 'error' });
        return;
      }
      dispatch({ type: 'close', pane });
    },
    [dispatch, flush, show, uiText],
  );

  const togglePane = useCallback(
    async (pane: StudioPane) => {
      if (
        pane !== 'chat' &&
        ((layout.stage && layout.stage !== pane) || !layout.panes.includes(pane))
      ) {
        dispatch({ type: 'focus', pane });
      } else if (layout.panes.includes(pane)) await closePane(pane);
      else dispatch({ type: 'open', pane });
    },
    [closePane, dispatch, layout.panes, layout.stage],
  );

  return { layout, available, dispatch, closePane, togglePane, sheetOpen, setSheetOpen };
}

/** The pane switches in the Organic header: one toggle per surface. */
export function StudioPaneToggles({
  controller,
  narrow,
  onOpenChat,
}: {
  controller: StudioLayoutController;
  narrow: boolean;
  onOpenChat?: () => void;
}) {
  const uiText = useTranslations('organic.studioShell');
  const { layout, togglePane, available, dispatch, sheetOpen } = controller;
  // Narrow, one pane shows at a time: the switch brings a pane on screen (chat opens its sheet)
  // instead of opening or closing it, as the narrow studio's own row used to.
  const shown = narrow ? narrowMainPane(layout, layout.stage ?? null) : null;
  return (
    <fieldset
      aria-label={uiText('panesLabel')}
      className="m-0 inline-flex min-w-0 shrink-0 items-center gap-0.5 rounded-lg border bg-muted/40 p-0.5"
    >
      {available.map((pane) => {
        const Icon = PANE_ICONS[pane];
        const open = narrow
          ? pane === 'chat'
            ? sheetOpen
            : shown === pane
          : layout.panes.includes(pane) &&
            (pane === 'chat' || !layout.stage || layout.stage === pane);
        const label = uiText(PANE_LABEL_KEYS[pane]);
        return (
          <button
            key={pane}
            type="button"
            aria-label={label}
            aria-pressed={open}
            title={
              open && !narrow
                ? uiText('hidePane', { pane: label })
                : uiText('showPane', { pane: label })
            }
            onClick={() => {
              if (narrow && pane === 'chat' && onOpenChat) onOpenChat();
              else if (narrow) dispatch({ type: 'focus', pane });
              else void togglePane(pane);
            }}
            className={cn(
              'flex h-7 items-center gap-1.5 rounded-md px-2 text-xs font-medium transition-colors sm:h-8 sm:px-2.5 sm:text-sm',
              open
                ? 'bg-background text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <Icon className="size-3.5" aria-hidden="true" />
            <span className="hidden md:inline">{label}</span>
          </button>
        );
      })}
      {!narrow && layout.stage && (
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label={uiText('restorePanes')}
          title={uiText('restorePanes')}
          onClick={() => controller.dispatch({ type: 'split' })}
        >
          <Columns2 />
        </Button>
      )}
    </fieldset>
  );
}

/**
 * The same switches as rows of the top bar's «…», for a phone (Live's pattern: what does not fit
 * the bar goes there). Chat opens its sheet; Canvas and Planner bring that pane on screen, the
 * one showing carries a check.
 */
export function StudioPaneMenuItems({ controller }: { controller: StudioLayoutController }) {
  const uiText = useTranslations('organic.studioShell');
  const { layout, available, dispatch } = controller;
  const shown = narrowMainPane(layout, layout.stage ?? null);
  return available.map((pane) => {
    const Icon = PANE_ICONS[pane];
    return (
      <TopbarMenuItem
        key={pane}
        icon={<Icon />}
        trail={pane === shown ? <Check aria-hidden="true" /> : undefined}
        onClick={() => dispatch({ type: 'focus', pane })}
        data-testid={`organic-menu-pane-${pane}`}
        data-active={pane === shown ? 'true' : undefined}
      >
        {uiText(PANE_LABEL_KEYS[pane])}
      </TopbarMenuItem>
    );
  });
}

type OrganicStudioShellProps = {
  brandId: string;
  controller: StudioLayoutController;
  chatSlot?: ReactNode;
  plannerSlot: ReactNode;
  initialRoomId?: string | null;
  /**
   * The narrow studio's own row (the Canvas | Planner switch and «Abrir chat»). Off where the
   * page's top bar already carries those switches (its pane switch, or «…» on a phone), so the
   * page keeps one bar.
   */
  paneRow?: boolean;
};

export function OrganicStudioShell({
  brandId,
  controller,
  chatSlot,
  plannerSlot,
  initialRoomId,
  paneRow = true,
}: OrganicStudioShellProps) {
  const narrow = useMediaQuery(NARROW_STUDIO_QUERY);
  const workspace = useStudioWorkspace();
  const { bindRoom } = workspace;

  // A room deep link binds the workspace to that room before the canvas mounts.
  const boundInitialRoom = useRef(false);
  useEffect(() => {
    if (boundInitialRoom.current) return;
    boundInitialRoom.current = true;
    if (initialRoomId && !workspace.roomId) bindRoom(initialRoomId);
  }, [bindRoom, initialRoomId, workspace.roomId]);

  // The chat session is part of the deep link, so a reload reopens the same conversation.
  useEffect(() => {
    if (workspace.sessionId) writeStudioUrlState({ sessionId: workspace.sessionId });
  }, [workspace.sessionId]);

  return narrow ? (
    <NarrowStudio
      brandId={brandId}
      controller={controller}
      chatSlot={chatSlot}
      plannerSlot={plannerSlot}
      initialRoomId={initialRoomId}
      paneRow={paneRow}
    />
  ) : (
    <WideStudio
      brandId={brandId}
      controller={controller}
      chatSlot={chatSlot}
      plannerSlot={plannerSlot}
      initialRoomId={initialRoomId}
    />
  );
}

type StudioViewProps = OrganicStudioShellProps;

function PaneControls({
  pane,
  controller,
  showClose,
}: {
  pane: StudioPane;
  controller: StudioLayoutController;
  showClose: boolean;
}) {
  const uiText = useTranslations('organic.studioShell');
  const { layout, dispatch, closePane } = controller;
  const label = uiText(PANE_LABEL_KEYS[pane]);
  const expanded = layout.expanded === pane;
  const Icon = PANE_ICONS[pane];
  return (
    <>
      <span className="flex shrink-0 items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <Icon className="size-3.5" aria-hidden="true" />
        {label}
      </span>
      {layout.panes.length > 1 ? (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={expanded ? uiText('restorePanes') : uiText('expandPane', { pane: label })}
          title={expanded ? uiText('restorePanes') : uiText('expandPane', { pane: label })}
          onClick={() => dispatch({ type: 'expand', pane: expanded ? null : pane })}
        >
          {expanded ? <Minimize2 /> : <Maximize2 />}
        </Button>
      ) : null}
      {showClose && layout.panes.length > 1 ? (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={uiText('closePane', { pane: label })}
          title={uiText('closePane', { pane: label })}
          onClick={() => void closePane(pane)}
        >
          <X />
        </Button>
      ) : null}
    </>
  );
}

function PaneFrame({
  pane,
  controller,
  children,
}: {
  pane: StudioPane;
  controller: StudioLayoutController;
  children: ReactNode;
}) {
  // A lone pane needs no chrome: the header toggles already say what is open.
  const chrome = controller.layout.panes.length > 1;
  return (
    <section
      data-studio-pane={pane}
      className="flex h-full min-h-0 w-full min-w-0 flex-col overflow-hidden"
    >
      {chrome ? (
        <div className="flex h-9 shrink-0 items-center gap-1 border-b px-2">
          <PaneControls pane={pane} controller={controller} showClose />
          <span className="flex-1" />
        </div>
      ) : null}
      <div className="min-h-0 flex-1 overflow-hidden">{children}</div>
    </section>
  );
}

function CanvasPane({
  brandId,
  controller,
  initialRoomId,
}: {
  brandId: string;
  controller: StudioLayoutController;
  initialRoomId?: string | null;
}) {
  return (
    <section data-studio-pane="canvas" className="h-full min-h-0 w-full min-w-0 overflow-hidden">
      <OrganicCanvasSurface
        brandId={brandId}
        home="pane"
        active={controller.layout.panes.includes('canvas')}
        initialRoomId={initialRoomId}
        toolbarStart={<PaneControls pane="canvas" controller={controller} showClose />}
      />
    </section>
  );
}

// Store only deliberate splits. A temporary focus or a constrained window must
// never overwrite the user's widths with a collapsed or clamped layout.
export function paneSplit(panes: StudioPane[], raw: string | null): Layout | null {
  if (!raw || panes.length < 2) return null;
  try {
    const sizes: unknown = JSON.parse(raw);
    if (
      !Array.isArray(sizes) ||
      sizes.length !== panes.length ||
      sizes.some((n) => typeof n !== 'number' || !Number.isFinite(n) || n <= 0) ||
      Math.abs(sizes.reduce((sum, n) => sum + n, 0) - 100) > 0.1
    )
      return null;
    return Object.fromEntries(panes.map((pane, i) => [pane, sizes[i]]));
  } catch {
    return null;
  }
}

function WideStudio({
  brandId,
  controller,
  chatSlot,
  plannerSlot,
  initialRoomId,
}: StudioViewProps) {
  const uiText = useTranslations('organic.studioShell');
  const { layout } = controller;
  const groupRef = useRef<GroupImperativeHandle | null>(null);
  const beforeExpand = useRef<Layout | null>(null);
  const stage = layout.stage;
  const hidden = stage === 'planner' ? 'canvas' : stage === 'canvas' ? 'planner' : null;
  // Keep the disabled surface after the active divider. A separator beside
  // a disabled panel cannot resize its neighbour, even at zero width.
  const panes = layout.panes
    .filter((pane) => pane !== 'chat' || chatSlot !== undefined)
    .sort((a, b) => Number(a === hidden) - Number(b === hidden));
  const paneKey = panes.join(',');
  const visible = panes.filter((pane) => pane !== hidden);
  const sizes = defaultPaneSizes(visible);
  // Canvas and Planner share the stage. Preserve the chat edge across both.
  const splitKey = 'organic-split:' + visible.map((p) => (p === 'chat' ? p : 'work')).join(',');
  const saveSplit = (next: Layout) => {
    if (layout.expanded || visible.length < 2) return;
    const raw = JSON.stringify(visible.map((p) => next[p]));
    if (!paneSplit(visible, raw)) return;
    try {
      localStorage.setItem(splitKey, raw);
    } catch {
      /* Private browsing. */
    }
  };
  const expanded = layout.expanded;
  const paneInert = (pane: StudioPane) => (expanded ? expanded !== pane : pane === hidden);

  // Expanding collapses the other panes to zero instead of unmounting them, and restoring
  // puts back the sizes the person had dragged to.
  useLayoutEffect(() => {
    const group = groupRef.current;
    if (!group) return;
    const open = paneKey.split(',') as StudioPane[];
    const current = group.getLayout();
    // Panel registration follows the commit that adds a pane. Keep the previous chat
    // width, but only apply a layout once the group knows the new set of panel IDs.
    const ready = (sizes: Layout) =>
      Object.keys(sizes).length === open.length && open.every((pane) => pane in sizes);
    const apply = () => {
      const registered = group.getLayout();
      if (!ready(registered)) return;
      const before = beforeExpand.current;
      const next = expandedPaneLayout(open, expanded, beforeExpand, current);
      if (!expanded && !before) {
        const shown = open.filter((p) => p !== hidden);
        let saved: Layout | null = null;
        try {
          saved = paneSplit(shown, localStorage.getItem(splitKey));
        } catch {
          /* No storage. */
        }
        if (saved) {
          group.setLayout({ ...Object.fromEntries(open.map((p) => [p, 0])), ...saved });
          return;
        }
      }
      if (!expanded && stage) {
        const width = before?.chat ?? current.chat ?? 0;
        const chat = width > 0 && width < 100 ? width : defaultPaneSizes(['chat', stage]).chat;
        const remaining = open.includes('chat') ? 100 - chat : 100;
        group.setLayout(
          Object.fromEntries(
            open.map((pane) => [pane, pane === 'chat' ? chat : pane === stage ? remaining : 0]),
          ),
        );
      } else if (next) group.setLayout(next);
      else if (open.some((pane) => registered[pane] === 0)) group.setLayout(defaultPaneSizes(open));
    };
    // Stage swaps keep the same IDs but reorder the disabled panel. Wait for
    // the group to register its new neighbours before restoring the divider.
    if (ready(current) && !stage) return apply();
    const frame = requestAnimationFrame(apply);
    return () => cancelAnimationFrame(frame);
  }, [expanded, paneKey, stage, hidden, splitKey]);

  return (
    <ResizablePanelGroup
      orientation="horizontal"
      groupRef={groupRef}
      onLayoutChanged={(next, meta) => {
        if (meta.isUserInteraction) saveSplit(next);
      }}
      disabled={layout.expanded !== null}
      className="h-full min-h-0"
    >
      {panes.map((pane, index) => (
        <Fragment key={pane}>
          {index > 0 ? (
            <ResizableHandle
              withHandle
              aria-label={uiText('resizePanes')}
              onDoubleClick={() => {
                const reset = Object.fromEntries(panes.map((p) => [p, sizes[p] ?? 0]));
                groupRef.current?.setLayout(reset);
                saveSplit(reset);
              }}
              className={cn((layout.expanded || pane === hidden) && 'hidden')}
            />
          ) : null}
          <ResizablePanel
            id={pane}
            defaultSize={`${sizes[pane] ?? 0}%`}
            disabled={!expanded && pane === hidden}
            minSize={PANE_MIN_PX[pane]}
            collapsible={!!expanded || pane === hidden}
            collapsedSize={0}
            className="min-w-0"
          >
            {/* A hidden or covered pane is inert on purpose; data-keep-inert tells the stranded
                lock guard it is this component's state, not a lock to release. */}
            <div
              className="h-full"
              inert={paneInert(pane)}
              data-keep-inert={paneInert(pane) ? '' : undefined}
            >
              {pane === 'canvas' ? (
                <CanvasPane
                  brandId={brandId}
                  controller={controller}
                  initialRoomId={initialRoomId}
                />
              ) : (
                <PaneFrame pane={pane} controller={controller}>
                  {pane === 'chat' ? (
                    <div className="@container/organic-chat h-full min-h-0 overflow-hidden px-2">
                      {chatSlot}
                    </div>
                  ) : (
                    <div className="h-full min-h-0 overflow-hidden px-[var(--card-pad)] pt-2">
                      {plannerSlot}
                    </div>
                  )}
                </PaneFrame>
              )}
            </div>
          </ResizablePanel>
        </Fragment>
      ))}
    </ResizablePanelGroup>
  );
}

/** Narrow: one main pane (canvas or planner); the chat lives in a sheet beside it. */
export function narrowMainPane(
  layout: StudioLayout,
  preferred: StudioPane | null,
): StudioPane | null {
  const mains = layout.panes.filter((pane) => pane !== 'chat');
  if (preferred && preferred !== 'chat' && mains.includes(preferred)) return preferred;
  if (layout.expanded && layout.expanded !== 'chat' && mains.includes(layout.expanded)) {
    return layout.expanded;
  }
  return mains[0] ?? null;
}

function NarrowStudio({
  brandId,
  controller,
  chatSlot,
  plannerSlot,
  initialRoomId,
  paneRow,
}: StudioViewProps) {
  const uiText = useTranslations('organic.studioShell');
  const { layout, dispatch, sheetOpen, setSheetOpen } = controller;
  const main = narrowMainPane(layout, layout.stage ?? null);
  const chatOpen = layout.panes.includes('chat') && chatSlot !== undefined;
  const mains = layout.panes.filter((pane) => pane !== 'chat');

  return (
    <div className="flex h-full min-h-0 flex-col">
      {paneRow && (mains.length > 1 || chatOpen) ? (
        <div className="flex h-10 shrink-0 items-center gap-2 border-b px-[var(--card-pad)]">
          {mains.length > 1 ? (
            <div className="inline-flex rounded-lg border bg-muted/40 p-0.5">
              {mains.map((pane) => (
                <button
                  key={pane}
                  type="button"
                  aria-pressed={main === pane}
                  onClick={() => dispatch({ type: 'focus', pane })}
                  className={cn(
                    'h-7 rounded-md px-3 text-xs font-medium',
                    main === pane
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground',
                  )}
                >
                  {uiText(PANE_LABEL_KEYS[pane])}
                </button>
              ))}
            </div>
          ) : null}
          <span className="flex-1" />
          {chatOpen ? (
            <Button type="button" variant="outline" size="sm" onClick={() => setSheetOpen(true)}>
              <MessageSquare />
              {uiText('openChat')}
            </Button>
          ) : null}
        </div>
      ) : null}

      <div className="relative min-h-0 flex-1 overflow-hidden">
        {layout.panes.includes('canvas') ? (
          <div className="h-full" hidden={main !== 'canvas'}>
            <CanvasPane brandId={brandId} controller={controller} initialRoomId={initialRoomId} />
          </div>
        ) : null}
        {layout.panes.includes('planner') ? (
          <div
            className="h-full overflow-hidden px-[var(--card-pad)] pt-2"
            hidden={main !== 'planner'}
          >
            {plannerSlot}
          </div>
        ) : null}
        {main === null ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 p-6">
            {controller.available
              .filter((pane) => pane !== 'chat')
              .map((pane) => (
                <Button
                  key={pane}
                  type="button"
                  variant="outline"
                  onClick={() => dispatch({ type: 'open', pane })}
                >
                  {uiText('showPane', { pane: uiText(PANE_LABEL_KEYS[pane]) })}
                </Button>
              ))}
          </div>
        ) : null}
      </div>

      {chatOpen ? (
        <Sheet open={sheetOpen} onOpenChange={setSheetOpen} modal={false}>
          <SheetContent
            side="right"
            keepMounted
            className="w-full gap-0 p-0 data-[side=right]:w-full sm:data-[side=right]:max-w-md"
          >
            <SheetTitle className="flex h-11 shrink-0 items-center border-b px-4 text-sm font-semibold">
              {uiText('paneChat')}
            </SheetTitle>
            <div className="@container/organic-chat min-h-0 flex-1 overflow-hidden px-2">
              {chatSlot}
            </div>
          </SheetContent>
        </Sheet>
      ) : null}
    </div>
  );
}
