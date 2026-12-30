'use client';

// Live — the page that replaced Home at /dashboard. Holds what the person is looking at (view,
// canvas, open session, the chat's session and the question handed to it) and mounts the realtime
// tail that keeps every Live query in step with the Backend. Server data lives in React Query
// (src/lib/live/api.ts); the URL carries the view so a reload or a shared link lands on the same
// place.
//
// V3.1 — the demo's window. On desktop the page is one screen under the app top bar and never
// scrolls. One top bar (owner decision 2026-12-17, it was two): the app header, whose slot holds the
// panel tabs (LiveTabs: Ahora, the starter panels, the saved canvases — they replaced the canvas
// column) and then the open panel's tools (LiveHeader). Under it the chat drawer (440px,
// resizable 320–640, toggled by "Chat") and the dotted canvas, whose modules are fitted to its
// height. Below md everything stacks and the page scrolls. Sessions is not a tab: the tabs' "+"
// menu opens it in place of the canvas (`?tab=sessions` still lands there), with a way back to
// Ahora on top of it. Ejecutar is a tab (`?tab=execute`): its body (../execute/ExecuteView) is a
// chunk of its own drawn in place of the canvas, and the tools then hold its agency/client switch.
// The recommended-actions sheet (InboxSheet) is the page's, opened from Ejecutar, the canvas's
// module, a "since your last visit" line or the organic calendar.
//
// The chat drawer's "Empezar de cero" clears the conversation and the canvas being viewed
// (useStartFresh: the unpinned, unlocked modules leave it, with Undo in the toast).
//
// One chat box (LiveChat, F01) answers for the whole page: a module's ask action, a suggested
// question, a Recipe rewrite the Backend could not match and "point and ask" (F05) all land in it,
// and any of them opens the drawer. "Desde tu última visita" (F08) is the drawer's empty state. The
// suggested questions (F09) live under Jaina's brief on the canvas (the `home-brief` module's three
// buttons, ../brief); only a canvas without the brief keeps "Para preguntar ahora" in the chat. "Rehacer con un gesto" (F28) is an entry of the tabs' "+" menu that opens a
// small dialog, and a link dropped anywhere on the canvas opens its cost dialog directly.
//
// Live 1.0 mobile — below md the page is one column: Jaina's brief on top, then the canvas (its
// headline KPI band first, every chart full width), and the conversation in a bottom sheet with a
// peek bar to ask from (ChatDrawer's phone mode, ../mobile). Desktop is untouched.

import type {
  LiveLocalized,
  LiveNowResponse,
  LiveParams,
  LiveSession,
  LiveSessionRef,
  LiveSuggestOpen,
} from '@continuum/contracts';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { type DragEvent, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft } from '@/components/icons';
import { ArchetypeActionsProvider } from '@/components/live/archetypes/actions';
import { LiveSelectionProvider } from '@/components/live/ask/LiveSelectionProvider';
import { flashModuleWhenThere } from '@/components/live/composer/JainaReceipt';
import { LiveChat, type LiveChatProps } from '@/components/live/composer/LiveChat';
import { PHONE_PEEK_CLEARANCE, PhoneBrief } from '@/components/live/mobile/PhoneBrief';
import { LIVE_OPEN_INBOX_EVENT } from '@/components/live/organic/api';
import type { RemakeSource } from '@/components/live/remake/api';
import { useRemakeCopy } from '@/components/live/remake/copy';
import { linkFromDrop } from '@/components/live/remake/dropLink';
import {
  type BriefPromptHandlers,
  BriefPromptsProvider,
} from '@/components/live/suggest/BriefPrompts';
import { SinceLastVisit } from '@/components/live/suggest/SinceLastVisit';
import { SuggestedQuestions } from '@/components/live/suggest/SuggestedQuestions';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useToastContext } from '@/components/ui/ToastProvider';
import { useIsMobile } from '@/hooks/use-mobile';
import { useLiveCanvas, useLiveCanvases, useLiveOp } from '@/lib/live/api';
import { liveQueryKeys } from '@/lib/live/cache';
import { loadLiveCatalogTitles } from '@/lib/live/catalogIndex';
import { type LiveView, stopClientPreview, useLiveView } from '@/lib/live/clientView';
import { useLiveRealtime } from '@/lib/live/realtime';
import { type LiveServerReads, primeLiveServerReads } from '@/lib/live/serverRead';
import { useAfterIdle } from '@/lib/live/useAfterIdle';
import { cn } from '@/lib/utils';
import { LivePauseBanner } from '../ahora/PauseBanner';
import { LivePauseProvider, useBrandPause } from '../ahora/paused';
import { LiveCanvasBackdrop } from '../backdrop/LiveCanvasBackdrop';
import { LiveCanvasSky } from '../backdrop/LiveSky';
import { CallBoardLayer } from '../calllive/CallBoardLayer';
import { LiveProjectTabBody } from '../creative/pane/LiveProjectTabBody';
import { LIVE_OPEN_EXECUTE_EVENT, type OpenExecuteDetail } from '../execute/events';
import { LiveHeader, type LiveTab } from '../header/LiveHeader';
import { LiveTabsInHeader } from '../header/LiveTabs';
import { InboxSheet } from '../inbox/InboxSheet';
import { lazyPart, preloadWhenIdle } from '../now/lazyPart';
import { NowPanel } from '../now/NowPanel';
import { LiveShimmer } from '../states/LiveStates';
import { LiveVitals } from '../vitals/LiveVitals';
import { ChatDrawer } from './ChatDrawer';
import { ClientPreviewBanner } from './ClientPreviewBanner';
import { LIVE_CANVAS_BACKDROP_HOST, LIVE_STAGE_FRAME } from './frame';
import { LiveContextProvider, useLiveContext } from './LiveContext';
import { LiveCanvasLanguage, useLiveCanvasLocale } from './LiveLocaleProvider';
import { useLiveActions } from './useLiveActions';
import { useLivePersistence } from './useLivePersistence';
import { useRefreshOnLiveRefusal } from './useRefreshOnLiveRefusal';
import { useStartFresh } from './useStartFresh';
import { useTurnUndo } from './useTurnUndo';
import '../tokens.generated.css';

// What the shell draws only on a gesture is a chunk of its own, loaded when idle: the remake drop
// zone and cost dialog (a drop or the header's "Rehacer"), and the sessions list (its tab).
const RemakeDropZonePart = lazyPart('RemakeDropZone', () =>
  import('@/components/live/remake/RemakeDropZone').then((loaded) => loaded.RemakeDropZone),
);
const RemakeDialogPart = lazyPart('RemakeDialog', () =>
  import('@/components/live/remake/RemakeDialog').then((loaded) => loaded.RemakeDialog),
);
const SessionsPanelPart = lazyPart('SessionsPanel', () =>
  import('../sessions/SessionsPanel').then((loaded) => loaded.SessionsPanel),
);
const ExecuteViewPart = lazyPart('ExecuteView', () =>
  import('../execute/ExecuteView').then((loaded) => loaded.ExecuteView),
);
preloadWhenIdle([RemakeDropZonePart, RemakeDialogPart, SessionsPanelPart, ExecuteViewPart]);

export type LiveShellProps = {
  brandId: string;
  brandName: string;
  userId: string | null;
  /** The Meta ad account Jaina answers about from the chat; null makes a paid turn say so. */
  adAccountId: string | null;
  initialNow?: LiveNowResponse | null;
  /**
   * Board reads the server started for this page and did not wait for (it streamed the shell
   * first): the canvas and tab queries take them instead of asking again after hydration.
   */
  serverReads?: LiveServerReads;
  initialTab?: LiveTab;
  initialCanvasId?: string | null;
  initialSessionId?: string | null;
  /**
   * The reader's role on the brand, from the session (the page's app shell read). It decides the
   * view: a client always gets the client's; an owner or admin may preview it (clientView.ts).
   */
  readerRole: string | null;
};

/** Per-viewer convenience: the chat drawer stays as the person left it. */
const CHAT_OPEN_KEY = 'continuum.live.chatOpen';
function readChatOpen(): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(CHAT_OPEN_KEY) === '1';
  } catch {
    return false;
  }
}

function writeChatOpen(open: boolean) {
  try {
    window.localStorage.setItem(CHAT_OPEN_KEY, open ? '1' : '0');
  } catch {
    // Storage blocked (a private window): the drawer simply starts closed next time.
  }
}

/** The chat's own session in the URL, so a reload opens the same conversation. */
const CHAT_PARAM = 'chat';

function readChatSession(): string | null {
  if (typeof window === 'undefined') return null;
  const id = new URL(window.location.href).searchParams.get(CHAT_PARAM);
  return id && /^[\w-]{8,80}$/.test(id) ? id : null;
}

/** A module named in the URL (`?module=`, a link from Claude or a share): scrolled to and flashed
 *  once the canvas draws it, then dropped from the URL so a reload does not flash it again. */
const MODULE_PARAM = 'module';
const UUID_PARAM = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function takeLinkedModule(): string | null {
  if (typeof window === 'undefined') return null;
  const url = new URL(window.location.href);
  const id = url.searchParams.get(MODULE_PARAM);
  if (!id) return null;
  url.searchParams.delete(MODULE_PARAM);
  window.history.replaceState(window.history.state, '', url.toString());
  return UUID_PARAM.test(id) ? id : null;
}

function writeUrl(state: {
  tab: LiveTab;
  canvasId: string | null;
  sessionId: string | null;
  chatSessionId: string | null;
}) {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  const set = (key: string, value: string | null) =>
    value ? url.searchParams.set(key, value) : url.searchParams.delete(key);
  set('tab', state.tab === 'now' ? null : state.tab);
  set('canvas', state.canvasId);
  set('session', state.tab === 'sessions' ? state.sessionId : null);
  set(CHAT_PARAM, state.chatSessionId);
  window.history.replaceState(window.history.state, '', url);
}

/**
 * The chat drawer's conversation, whose "Empezar de cero" also clears the canvas being viewed.
 * It reads the canvases the page holds (the same cached queries the canvas draws from), so a Jaina
 * turn can say which modules its answer placed, on the canvas on screen or, when that one is
 * locked, on Now.
 */
function ShellChat({
  initialNow,
  ...props
}: Omit<LiveChatProps, 'onStartFresh' | 'viewed' | 'canvasAt' | 'onUndoTurn'> & {
  initialNow: LiveNowResponse | null;
}) {
  const startFresh = useStartFresh();
  const { brandId, canvasId, canvasLocked } = useLiveContext();
  const queryClient = useQueryClient();
  const undoTurn = useTurnUndo(brandId);
  // The same queries (and seed) the header and the canvas read. Now is read too while another
  // canvas is on screen only when that one is locked: an answer to it lands on Now. An open saved
  // canvas never pays for a Now read it does not show.
  const canvas = useLiveCanvas(brandId, canvasId, canvasId ? null : initialNow);
  const viewedLocked = canvas.data?.canvas.locked ?? canvasLocked;
  useLiveCanvas(brandId, null, initialNow, canvasId !== null && viewedLocked);
  const canvasAt = (id: string | null) =>
    queryClient.getQueryData<LiveNowResponse>(
      id ? liveQueryKeys.canvas(brandId, id) : liveQueryKeys.now(brandId),
    );
  return (
    <LiveChat
      {...props}
      canvasAt={canvasAt}
      onStartFresh={startFresh}
      onUndoTurn={undoTurn}
      viewed={{ canvasId, locked: viewedLocked }}
    />
  );
}

/** "Rehacer con un gesto" from the header menu: the drop zone and its paste field, in a dialog. */
function RemakeEntryDialog({
  brandId,
  open,
  onOpenChange,
  forClient,
}: {
  brandId: string;
  open: boolean;
  /** The client's view (or an owner's preview of it): the read is drawn without its cost. */
  forClient: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const copy = useRemakeCopy();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg" data-testid="live-remake-entry">
        <DialogHeader>
          <DialogTitle>{copy.dropTitle}</DialogTitle>
          <DialogDescription>{copy.dropHint}</DialogDescription>
        </DialogHeader>
        <Suspense fallback={null}>
          <RemakeDropZonePart.Component brandId={brandId} forClient={forClient} />
        </Suspense>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Whether the canvas draws Jaina's brief with its buttons, where the suggested questions now live.
 * Only a ready brief draws them (pending, missing and unavailable draw their state instead), so
 * until then the chat keeps the questions.
 */
export function hasBriefModule(
  modules: readonly { type: string; state: string; envelope: { status: string } }[],
): boolean {
  return modules.some(
    (module) =>
      module.type === 'home-brief' &&
      module.state !== 'removed' &&
      module.envelope.status === 'ready',
  );
}

/**
 * Whether Now draws the brief's three questions, so the chat leaves them out. On Ahora (Now served
 * with Ahora's plan) the brief takes the page's width without them (approved S1/S2): the chat
 * keeps them.
 */
export function briefDrawsQuestions(data: {
  modules: Parameters<typeof hasBriefModule>[0];
  ahora?: unknown;
}): boolean {
  return !data.ahora && hasBriefModule(data.modules);
}

/**
 * Live for this reader. The view is their role (a client always gets the client's), or an owner's or
 * admin's preview of it («Ver como cliente»). The preview is drawn by a Live of its own, over a
 * query cache of its own: every read asks the Backend for the client's answer (`as=client`), no
 * board read for the agency is ever drawn under it, nothing of it is kept in this browser, and
 * leaving it puts back the agency's Live as it was, at once.
 */
export function LiveShell({ readerRole, ...props }: LiveShellProps) {
  const view = useLiveView(props.brandId, readerRole);
  const main = useQueryClient();
  const [preview, setPreview] = useState<QueryClient | null>(null);
  if (view.previewing && !preview)
    setPreview(new QueryClient({ defaultOptions: main.getDefaultOptions() }));
  if (!view.previewing && preview) setPreview(null);
  if (view.previewing && preview)
    return (
      <QueryClientProvider client={preview}>
        <LiveShellBody
          {...props}
          initialNow={null}
          serverReads={undefined}
          view={view}
          keepsNothing
        />
      </QueryClientProvider>
    );
  return <LiveShellBody {...props} view={view} />;
}

function LiveShellBody({
  brandId,
  brandName,
  userId,
  adAccountId,
  initialNow,
  serverReads,
  initialTab = 'now',
  initialCanvasId = null,
  initialSessionId = null,
  view,
  keepsNothing = false,
}: Omit<LiveShellProps, 'readerRole'> & {
  view: LiveView;
  /** The preview: nothing is kept in this browser or read back from it. */
  keepsNothing?: boolean;
}) {
  // Before any query below mounts: their first fetch takes the server's reads (browser only).
  useState(() => {
    if (serverReads) primeLiveServerReads(brandId, serverReads);
    return null;
  });
  const t = useTranslations('dashboard');
  const locale = useLocale().startsWith('es') ? 'es' : 'en';
  // What lands on the canvas is in the brand's language, whatever the page is in (2026-12-16).
  const canvasLocale = useLiveCanvasLocale(locale);
  // Paused for non-payment (S5): the frame says it on every tab, and Jaina's chat waits.
  const pause = useBrandPause(brandId);
  const toast = useToastContext();
  const [tab, setTab] = useState<LiveTab>(initialTab);
  // Below md the page is one column and the chat is a bottom sheet (../mobile).
  const phone = useIsMobile();
  const [canvasId, setCanvasId] = useState<string | null>(initialCanvasId);
  const [sessionId, setSessionId] = useState<string | null>(initialSessionId);
  // The unified Live session the chat continues (from Sessions), and a question handed to it.
  const [chatSessionId, setChatSessionId] = useState<string | null>(null);
  const [chatPrompt, setChatPrompt] = useState<{ id: string; text: string } | null>(null);
  const [chatOpen, setChatOpenState] = useState(false);
  useEffect(() => {
    if (readChatOpen()) setChatOpenState(true);
  }, []);
  const setChatOpen = useCallback((open: boolean) => {
    setChatOpenState(open);
    writeChatOpen(open);
  }, []);
  // The inbox opens from the header and from a "since your last visit" line that names an Action.
  const [inboxOpen, setInboxOpen] = useState(false);
  // F28: the header menu's entry, and a link dropped anywhere on the canvas.
  const [remakeEntryOpen, setRemakeEntryOpen] = useState(false);
  const [dropped, setDropped] = useState<RemakeSource | null>(null);
  const [dragOver, setDragOver] = useState(false);
  // The organic calendar's "Ver en la Bandeja" (and its toast) asks for the inbox by window event.
  useEffect(() => {
    const open = () => setInboxOpen(true);
    window.addEventListener(LIVE_OPEN_INBOX_EVENT, open);
    return () => window.removeEventListener(LIVE_OPEN_INBOX_EVENT, open);
  }, []);
  const executeAudience = view.audience;
  const clientView = view.audience === 'client';
  // Ejecutar: the plan the chat card sent to it, and when its views were last read (bar 2's
  // "Actualizado hace…").
  const [executeFocus, setExecuteFocus] = useState<string | null>(null);
  const [executeUpdatedAt, setExecuteUpdatedAt] = useState<number | null>(null);
  useEffect(() => {
    const open = (event: Event) => {
      const detail = (event as CustomEvent<OpenExecuteDetail>).detail;
      setExecuteFocus(detail?.executionId ?? null);
      setTab('execute');
    };
    window.addEventListener(LIVE_OPEN_EXECUTE_EVENT, open);
    return () => window.removeEventListener(LIVE_OPEN_EXECUTE_EVENT, open);
  }, []);
  const clearExecuteFocus = useCallback(() => setExecuteFocus(null), []);
  // The last canvas and tab row this browser saw paint at once; the reads reconcile them.
  useLivePersistence({ brandId, userId: keepsNothing ? null : userId, canvasId });
  // A module placed from the page names its stand-in frame with the catalog's title (api.ts).
  const idle = useAfterIdle();
  useEffect(() => {
    if (idle) void loadLiveCatalogTitles().catch(() => undefined);
  }, [idle]);
  const canvases = useLiveCanvases(brandId);
  // Mounted on every tab, so a refusal heard here reaches the server even off the Now tab.
  useRefreshOnLiveRefusal(canvases.error);
  const placeOp = useLiveOp(brandId).mutate;
  useLiveRealtime(brandId);

  // The chat's session as the chat holds it (minted, switched or continued), for the URL.
  const [liveChatSessionId, setLiveChatSessionId] = useState<string | null>(null);
  useEffect(() => {
    const held = readChatSession();
    if (held) setChatSessionId(held);
    const linked = takeLinkedModule();
    // A first visit draws the canvas in a few seconds: wait up to 20 for the module to appear.
    if (linked) flashModuleWhenThere(linked, 300, 20_000);
  }, []);
  useEffect(() => {
    writeUrl({ tab, canvasId, sessionId, chatSessionId: liveChatSessionId });
  }, [tab, canvasId, sessionId, liveChatSessionId]);

  const openSession = useCallback((ref: LiveSessionRef) => {
    setTab('sessions');
    setSessionId(ref.sessionId);
  }, []);

  const continueSession = useCallback(
    (session: LiveSession) => {
      setChatSessionId(session.id);
      setChatOpen(true);
    },
    [setChatOpen],
  );

  const ask = useCallback((text: string) => {
    setChatPrompt({ id: crypto.randomUUID(), text });
  }, []);
  const actions = useLiveActions({ brandId, canvasId, onAsk: ask });

  /** Places a catalog type on the canvas being viewed (Now when none is open). */
  const place = useCallback(
    (type: string, params: LiveParams, reason?: string) =>
      placeOp(
        {
          canvasId,
          op: { op: 'place', module: { type, params, ...(reason ? { reason } : {}) } },
        },
        {
          // A person's module lands in their layer, under the shared base: show them where.
          onSuccess: (response) => {
            const placed = response.modules.find((module) => module.type === type);
            if (placed) flashModuleWhenThere(placed.id, 300);
          },
          onError: () => toast?.show({ title: t('live_module_failed'), variant: 'error' }),
        },
      ),
    [canvasId, placeOp, t, toast],
  );

  /** A suggested question (the chat's, or a brief button's): arm its module, then ask it. */
  const askSuggested = useCallback(
    (question: {
      question: LiveLocalized;
      because: LiveLocalized | null;
      module: { type: string; params: LiveParams } | null;
    }) => {
      if (question.module) {
        place(question.module.type, question.module.params, question.because?.[canvasLocale]);
      }
      ask(question.question[locale]);
    },
    [ask, canvasLocale, locale, place],
  );
  /** A summary line or a brief action: an inbox Action opens the inbox, a module is placed. */
  const openSuggested = useCallback(
    (target: LiveSuggestOpen) => {
      if (target.kind === 'action') setInboxOpen(true);
      else if (target.type) place(target.type, target.params);
    },
    [place],
  );
  const briefPrompts = useMemo<BriefPromptHandlers>(
    () => ({
      onAsk: (prompt) => askSuggested({ ...prompt, question: prompt.text }),
      onOpen: openSuggested,
    }),
    [askSuggested, openSuggested],
  );
  // The questions' one home is the brief on the canvas; the chat keeps them only without it.
  const shown = useLiveCanvas(brandId, canvasId, canvasId ? null : initialNow);
  const briefOnCanvas =
    tab === 'now' &&
    briefDrawsQuestions({ modules: shown.data?.modules ?? [], ahora: shown.data?.ahora });

  const openCanvas = useCallback((id: string | null) => {
    setCanvasId(id);
    setTab('now');
  }, []);
  const showNow = useCallback(() => setTab('now'), []);
  const showSessions = useCallback(() => setTab('sessions'), []);
  const showExecute = useCallback(() => setTab('execute'), []);

  const onCanvasDragOver = (event: DragEvent<HTMLElement>) => {
    if (!event.dataTransfer.types.some((type) => type === 'text/uri-list' || type === 'text/plain'))
      return;
    event.preventDefault();
    setDragOver(true);
  };
  const onCanvasDrop = (event: DragEvent<HTMLElement>) => {
    setDragOver(false);
    const link = linkFromDrop(event.dataTransfer);
    if (!link) return;
    event.preventDefault();
    setDropped({ url: link });
  };

  const brief = (
    <div className="flex flex-col gap-3 text-left" data-testid="live-now-brief">
      <SinceLastVisit brandId={brandId} onOpen={openSuggested} />
      {briefOnCanvas ? null : <SuggestedQuestions brandId={brandId} onAsk={askSuggested} />}
    </div>
  );

  const openCanvasRow = canvasId
    ? (canvases.data?.find((canvas) => canvas.id === canvasId) ?? null)
    : null;

  return (
    <LiveContextProvider
      value={{
        brandId,
        canvasId,
        readerId: userId,
        // NowPanel re-provides the lock from the canvas it read; this covers what sits outside it.
        canvasLocked: openCanvasRow?.locked ?? false,
        onOpenSession: openSession,
        audience: executeAudience,
      }}
    >
      <ArchetypeActionsProvider value={actions}>
        <BriefPromptsProvider value={briefPrompts}>
          <LiveSelectionProvider locale={locale}>
            <LiveVitals brandId={brandId} />
            <section className={LIVE_STAGE_FRAME} data-testid="live-page">
              <div className="flex min-h-full flex-col gap-0 md:h-full" data-testid="live-shell">
                {/* One top bar: the panel tabs and the open panel's tools sit in the app header (owner
                    decision 2026-12-17; LiveTabsInHeader portals both there). */}
                <LiveTabsInHeader
                  onOpenCanvas={openCanvas}
                  onShowSessions={showSessions}
                  onRemake={() => setRemakeEntryOpen(true)}
                  inSessions={tab === 'sessions'}
                  onOpenExecute={showExecute}
                  inExecute={tab === 'execute'}
                  executeAudience={executeAudience}
                  tools={
                    <LiveHeader
                      onReviewStudio={
                        openCanvasRow?.locked
                          ? undefined
                          : (roomId, nodeIds) =>
                              place('canvas-run', {
                                roomId,
                                ...(nodeIds.length ? { nodeIds: JSON.stringify(nodeIds) } : {}),
                              })
                      }
                      brandId={brandId}
                      userId={userId}
                      initialNow={initialNow ?? null}
                      onOpenCanvas={openCanvas}
                      chatOpen={chatOpen}
                      onChatOpenChange={setChatOpen}
                      tab={tab}
                      executeAudience={executeAudience}
                      executeUpdatedAt={executeUpdatedAt}
                    />
                  }
                />
                {/* A client reads no billing words: no pause banner, and Jaina's chat says none. */}
                <LivePauseProvider value={clientView ? null : pause}>
                  <div className="relative flex min-h-0 flex-1 flex-col md:flex-row">
                    <ChatDrawer open={chatOpen} onOpenChange={setChatOpen} onAsk={ask}>
                      <ShellChat
                        initialNow={initialNow ?? null}
                        brandId={brandId}
                        brandName={brandName}
                        userId={userId}
                        adAccountId={adAccountId}
                        sessionId={chatSessionId}
                        prompt={chatPrompt}
                        onPromptConsumed={() => setChatPrompt(null)}
                        onOpenCanvas={openCanvas}
                        onSessionChange={setLiveChatSessionId}
                        open={chatOpen}
                        onOpenChange={setChatOpen}
                        // A phone shows the brief on the page, above the canvas, not in the sheet.
                        emptyState={phone ? null : brief}
                      />
                    </ChatDrawer>
                    <main
                      className={cn(
                        'relative flex min-h-0 min-w-0 flex-1 flex-col bg-background',
                        LIVE_CANVAS_BACKDROP_HOST,
                        dragOver && 'ring-2 ring-primary ring-inset',
                        phone && PHONE_PEEK_CLEARANCE,
                      )}
                      aria-label={t('live_canvas_label')}
                      data-testid="live-canvas"
                      onDragOver={onCanvasDragOver}
                      onDragLeave={() => setDragOver(false)}
                      onDrop={onCanvasDrop}
                    >
                      <LiveCanvasBackdrop />
                      {view.previewing ? (
                        <ClientPreviewBanner
                          className="relative mx-4 mt-4 shrink-0 md:mx-6"
                          onExit={stopClientPreview}
                        />
                      ) : null}
                      {pause && !clientView ? (
                        <LivePauseBanner
                          className="relative mx-4 mt-4 shrink-0 md:mx-6"
                          locale={locale}
                          pause={pause}
                        />
                      ) : null}
                      {phone && tab === 'now' ? <PhoneBrief>{brief}</PhoneBrief> : null}
                      {tab === 'now' ? (
                        <div className="relative min-h-0 flex-1" data-testid="live-now-view">
                          {/* A call's board (calllive): its header, proposals, marks and banner. */}
                          <CallBoardLayer
                            brandId={brandId}
                            canvasId={canvasId}
                            canvasName={openCanvasRow?.name ?? null}
                            readerId={userId}
                            phone={phone}
                            onOpenCanvas={openCanvas}
                          >
                            <LiveCanvasLanguage>
                              <LiveCanvasSky>
                                <LiveProjectTabBody brandId={brandId} canvasId={canvasId}>
                                  <NowPanel initialNow={canvasId ? null : initialNow} />
                                </LiveProjectTabBody>
                              </LiveCanvasSky>
                            </LiveCanvasLanguage>
                          </CallBoardLayer>
                        </div>
                      ) : tab === 'execute' ? (
                        <div
                          className="relative flex min-h-0 flex-1 flex-col"
                          data-testid="live-execute-view"
                        >
                          <Suspense fallback={<LiveShimmer className="m-5 h-48" />}>
                            <ExecuteViewPart.Component
                              brandId={brandId}
                              audience={executeAudience}
                              previewing={view.previewing}
                              focusId={executeFocus}
                              onFocusConsumed={clearExecuteFocus}
                              onUpdatedAt={setExecuteUpdatedAt}
                            />
                          </Suspense>
                        </div>
                      ) : (
                        <div
                          className="min-h-0 flex-1 p-4 md:overflow-y-auto md:p-5"
                          data-testid="live-sessions-view"
                        >
                          <div className="mb-3 flex items-center gap-2">
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 gap-1 px-2 text-xs max-md:h-11"
                              onClick={showNow}
                              data-testid="live-sessions-back"
                            >
                              <ArrowLeft className="size-3.5" aria-hidden="true" />
                              {t('live_canvases_back_to_now')}
                            </Button>
                            <h2 className="text-sm font-semibold text-foreground">
                              {t('live_tab_sessions')}
                            </h2>
                          </div>
                          <Suspense fallback={<LiveShimmer className="h-48 w-full" />}>
                            <SessionsPanelPart.Component
                              openSessionId={sessionId}
                              onOpenSession={(session) => setSessionId(session?.id ?? null)}
                              onContinue={continueSession}
                            />
                          </Suspense>
                        </div>
                      )}
                    </main>
                  </div>
                </LivePauseProvider>
              </div>
              <InboxSheet
                brandId={brandId}
                open={inboxOpen}
                onOpenChange={setInboxOpen}
                {...(userId ? { currentUserId: userId } : {})}
                onOpenSession={openSession}
              />
              <RemakeEntryDialog
                brandId={brandId}
                forClient={clientView}
                open={remakeEntryOpen}
                onOpenChange={setRemakeEntryOpen}
              />
              {/* Drawn from the first drop on (it stays mounted to animate its close). */}
              {dropped !== null || RemakeDialogPart.loaded() ? (
                <Suspense fallback={null}>
                  <RemakeDialogPart.Component
                    brandId={brandId}
                    forClient={clientView}
                    source={dropped}
                    open={dropped !== null}
                    onOpenChange={(open) => {
                      if (!open) setDropped(null);
                    }}
                  />
                </Suspense>
              ) : null}
            </section>
          </LiveSelectionProvider>
        </BriefPromptsProvider>
      </ArchetypeActionsProvider>
    </LiveContextProvider>
  );
}
