'use client';

// Live — the page that replaced Home at /dashboard. Holds what the person is looking at (tab,
// canvas, open session, the chat's session and the question handed to it) and mounts the realtime
// tail that keeps every Live query in step with the Backend. Server data lives in React Query
// (src/lib/live/api.ts); the URL carries the view so a reload or a shared link lands on the same
// place.
//
// One chat box (LiveChat, F01) answers for the whole page: a module's ask action, a suggested
// question, a Recipe rewrite the Backend could not match and "point and ask" (F05) all land in it.
//
// The client view (F40, switched from the canvas toolbar) is the page a client may watch: the
// canvas rail, the brief, Sessions and the chat are the team's and step out (AgencyOnly), and the
// header and every module frame drop their own agency tools the same way.

import type {
  LiveNowResponse,
  LiveParams,
  LiveSession,
  LiveSessionRef,
  LiveSuggestedQuestion,
} from '@continuum/contracts';
import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { ArchetypeActionsProvider } from '@/components/live/archetypes';
import { LiveSelectionProvider } from '@/components/live/ask';
import { LiveChat } from '@/components/live/composer';
import { LIVE_OPEN_INBOX_EVENT } from '@/components/live/organic';
import { RemakeDropZone } from '@/components/live/remake';
import { AgencyOnly, ExplainLevelProvider, useExplainLevels } from '@/components/live/share';
import { SinceLastVisit, SuggestedQuestions } from '@/components/live/suggest';
import { useToastContext } from '@/components/ui/ToastProvider';
import { Tabs, TabsContent } from '@/components/ui/tabs';
import { useLiveCanvases, useLiveOp } from '@/lib/live/api';
import { useLiveRealtime } from '@/lib/live/realtime';
import { cn } from '@/lib/utils';
import { CanvasChips, CanvasRail } from '../canvases/CanvasRail';
import { LiveHeader, type LiveTab } from '../header/LiveHeader';
import { NowPanel } from '../now/NowPanel';
import { SessionsPanel } from '../sessions/SessionsPanel';
import { LIVE_PAGE_FRAME, LIVE_PAGE_INNER } from './frame';
import { LiveContextProvider } from './LiveContext';
import { useLiveActions } from './useLiveActions';
import { useRefreshOnLiveRefusal } from './useRefreshOnLiveRefusal';

export type LiveShellProps = {
  brandId: string;
  brandName: string;
  userId: string | null;
  /** The Meta ad account Jaina answers about from the chat; null makes a paid turn say so. */
  adAccountId: string | null;
  initialNow?: LiveNowResponse | null;
  initialTab?: LiveTab;
  initialCanvasId?: string | null;
  initialSessionId?: string | null;
};

function writeUrl(state: { tab: LiveTab; canvasId: string | null; sessionId: string | null }) {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  const set = (key: string, value: string | null) =>
    value ? url.searchParams.set(key, value) : url.searchParams.delete(key);
  set('tab', state.tab === 'now' ? null : state.tab);
  set('canvas', state.canvasId);
  set('session', state.tab === 'sessions' ? state.sessionId : null);
  window.history.replaceState(window.history.state, '', url);
}

/** The rail column and the main column; the client view draws the main column alone. */
function ShellColumns({ rail, children }: { rail: ReactNode; children: ReactNode }) {
  const { clientView } = useExplainLevels();
  return (
    <div
      className={cn(
        'grid grid-cols-1 gap-6',
        !clientView && 'lg:grid-cols-[13.5rem_minmax(0,1fr)]',
      )}
      data-client-view={clientView ? 'true' : undefined}
    >
      {clientView ? null : rail}
      <div className="flex min-w-0 flex-col gap-5">{children}</div>
    </div>
  );
}

/** Entering the client view leaves Sessions (the client view has no Sessions tab). */
function LeaveAgencyTabs({ onClientView }: { onClientView: () => void }) {
  const { clientView } = useExplainLevels();
  useEffect(() => {
    if (clientView) onClientView();
  }, [clientView, onClientView]);
  return null;
}

export function LiveShell({
  brandId,
  brandName,
  userId,
  adAccountId,
  initialNow,
  initialTab = 'now',
  initialCanvasId = null,
  initialSessionId = null,
}: LiveShellProps) {
  const t = useTranslations('dashboard');
  const locale = useLocale().startsWith('es') ? 'es' : 'en';
  const toast = useToastContext();
  const [tab, setTab] = useState<LiveTab>(initialTab);
  const [canvasId, setCanvasId] = useState<string | null>(initialCanvasId);
  const [sessionId, setSessionId] = useState<string | null>(initialSessionId);
  // The unified Live session the chat continues (from Sessions), and a question handed to it.
  const [chatSessionId, setChatSessionId] = useState<string | null>(null);
  const [chatPrompt, setChatPrompt] = useState<{ id: string; text: string } | null>(null);
  // The inbox opens from the header and from a "since your last visit" line that names an Action.
  const [inboxOpen, setInboxOpen] = useState(false);
  // The organic calendar's "Ver en la Bandeja" (and its toast) asks for the inbox by window event.
  useEffect(() => {
    const open = () => setInboxOpen(true);
    window.addEventListener(LIVE_OPEN_INBOX_EVENT, open);
    return () => window.removeEventListener(LIVE_OPEN_INBOX_EVENT, open);
  }, []);
  const canvases = useLiveCanvases(brandId);
  // Mounted on every tab, so a refusal heard here reaches the server even off the Now tab.
  useRefreshOnLiveRefusal(canvases.error);
  const placeOp = useLiveOp(brandId).mutate;
  useLiveRealtime(brandId);

  useEffect(() => {
    writeUrl({ tab, canvasId, sessionId });
  }, [tab, canvasId, sessionId]);

  const openSession = useCallback((ref: LiveSessionRef) => {
    setTab('sessions');
    setSessionId(ref.sessionId);
  }, []);

  const continueSession = useCallback((session: LiveSession) => {
    setChatSessionId(session.id);
  }, []);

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
        { onError: () => toast?.show({ title: t('live_module_failed'), variant: 'error' }) },
      ),
    [canvasId, placeOp, t, toast],
  );

  const askSuggested = useCallback(
    (question: LiveSuggestedQuestion) => {
      if (question.module) {
        place(question.module.type, question.module.params, question.because[locale]);
      }
      ask(question.question[locale]);
    },
    [ask, locale, place],
  );

  const openCanvas = useCallback((id: string | null) => {
    setCanvasId(id);
    setTab('now');
  }, []);
  const showNow = useCallback(() => setTab('now'), []);

  const openCanvasRow = canvasId
    ? (canvases.data?.find((canvas) => canvas.id === canvasId) ?? null)
    : null;
  const canvasName = openCanvasRow?.name ?? null;

  return (
    <LiveContextProvider
      value={{
        brandId,
        canvasId,
        // NowPanel re-provides the lock from the canvas it read; this covers what sits outside it.
        canvasLocked: openCanvasRow?.locked ?? false,
        onOpenSession: openSession,
      }}
    >
      <ArchetypeActionsProvider value={actions}>
        <LiveSelectionProvider locale={locale}>
          <ExplainLevelProvider>
            <section className={LIVE_PAGE_FRAME} data-testid="live-page">
              <Tabs
                value={tab}
                onValueChange={(value) => setTab(value === 'sessions' ? 'sessions' : 'now')}
                className={`${LIVE_PAGE_INNER} gap-5 pb-4`}
                data-testid="live-shell"
              >
                <LiveHeader
                  brandId={brandId}
                  brandName={brandName}
                  canvasName={canvasName}
                  userId={userId}
                  inboxOpen={inboxOpen}
                  onInboxOpenChange={setInboxOpen}
                  onOpenCanvas={openCanvas}
                />
                <LeaveAgencyTabs onClientView={showNow} />
                <ShellColumns
                  rail={
                    <CanvasRail
                      onOpenCanvas={openCanvas}
                      className="hidden lg:sticky lg:top-4 lg:flex lg:self-start"
                    />
                  }
                >
                  <AgencyOnly>
                    <CanvasChips onOpenCanvas={openCanvas} className="lg:hidden" />
                  </AgencyOnly>
                  <TabsContent value="now" keepMounted={false} className="flex flex-col gap-4">
                    {canvasId === null ? (
                      <AgencyOnly>
                        <div className="flex flex-col gap-3" data-testid="live-now-brief">
                          <SinceLastVisit
                            brandId={brandId}
                            onOpen={(target) => {
                              if (target.kind === 'action') setInboxOpen(true);
                              else if (target.type) place(target.type, target.params);
                            }}
                          />
                          <SuggestedQuestions brandId={brandId} onAsk={askSuggested} />
                        </div>
                      </AgencyOnly>
                    ) : null}
                    <AgencyOnly>
                      <RemakeDropZone brandId={brandId} />
                    </AgencyOnly>
                    <NowPanel initialNow={canvasId ? null : initialNow} userId={userId} />
                  </TabsContent>
                  <AgencyOnly>
                    <TabsContent value="sessions">
                      <SessionsPanel
                        openSessionId={sessionId}
                        onOpenSession={(session) => setSessionId(session?.id ?? null)}
                        onContinue={continueSession}
                      />
                    </TabsContent>
                  </AgencyOnly>
                  <AgencyOnly keepMounted>
                    <LiveChat
                      brandId={brandId}
                      brandName={brandName}
                      userId={userId}
                      adAccountId={adAccountId}
                      sessionId={chatSessionId}
                      prompt={chatPrompt}
                      onPromptConsumed={() => setChatPrompt(null)}
                    />
                  </AgencyOnly>
                </ShellColumns>
              </Tabs>
            </section>
          </ExplainLevelProvider>
        </LiveSelectionProvider>
      </ArchetypeActionsProvider>
    </LiveContextProvider>
  );
}
