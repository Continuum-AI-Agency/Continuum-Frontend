'use client';
import {
  type CreativeDecision,
  type CreativeProposal,
  type CreativeWorkspaceError,
  type CreativeWorkspaceRequest,
  creativeWorkspaceError,
  creativeWorkspaceErrorFrom,
} from '@continuum/contracts';
import { useTranslations } from 'next-intl';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useToast } from '@/components/ui/ToastProvider';
import { ApiError, isFetchFailure } from '@/lib/api/errors';
import { isRequestTimeout } from '@/lib/api/timeout';
import { useCalendarStore } from '@/lib/organic/store';
import type { ChatTarget } from './agent/useChatDrag';
import type { CreativeWorkspaceResponse } from './creativeWorkspaceRequest';
import type { CreativeHandoffTarget } from './hooks/useAiStudioHandoff';

/** The Planner posts a handoff asked for, and the chat its brief was put in (none yet: unset). */
type Handoff = { targets: readonly CreativeHandoffTarget[]; sessionId?: string };
const NO_HANDOFF: Handoff = { targets: [] };

type Surface = 'chat' | 'canvas' | 'planner';
type Flush = () => Promise<boolean>;

/** What the last proposal step could not do, and what the person can safely do next. */
export type CreativeWorkspaceNotice = CreativeWorkspaceError & {
  /** The latest saved proposal was read back after the failure. */
  reloaded: boolean;
  /** The revision the person asked to save. It was not saved; it is kept so it can be restored. */
  unsavedInput?: CreativeProposal['input'];
};

class UnsavedCanvasError extends Error {
  override name = 'UnsavedCanvasError';
}

/**
 * The typed reason behind a failed workspace request. A step that may already have reached the
 * server (an approval whose answer was lost) is never reported as safe to send again.
 */
export function workspaceFailureOf(error: unknown, mayHaveStarted = false): CreativeWorkspaceError {
  if (error instanceof UnsavedCanvasError) return creativeWorkspaceError('unsaved_canvas');
  if (error instanceof ApiError) {
    const failure = creativeWorkspaceErrorFrom(error.status, error.payload);
    return mayHaveStarted && error.status >= 500 && failure.retrySafe
      ? creativeWorkspaceError('outcome_unknown')
      : failure;
  }
  if (mayHaveStarted) return creativeWorkspaceError('outcome_unknown');
  if (isRequestTimeout(error)) return creativeWorkspaceError('timeout');
  if (isFetchFailure(error)) return creativeWorkspaceError('network');
  return creativeWorkspaceError('unknown');
}
type RequestModule = typeof import('./creativeWorkspaceRequest');
let requestModule: RequestModule | null = null;
const loadRequest = async (): Promise<RequestModule> => {
  requestModule ??= await import('./creativeWorkspaceRequest');
  return requestModule;
};
// Once loaded, a step is sent in the same tick it is taken, as before the split.
const send = (body: CreativeWorkspaceRequest): Promise<CreativeWorkspaceResponse> =>
  requestModule
    ? requestModule.sendCreativeWorkspace(body)
    : loadRequest().then((module) => module.sendCreativeWorkspace(body));
function useWorkspaceState(brandId: string) {
  const t = useTranslations('organic');
  const { show } = useToast();
  const [sessionId, setSession] = useState<string>();
  const chatTarget = useRef<ChatTarget | null>(null);
  const [selectionCount, setSelectionCount] = useState(0);
  const [roomId, setRoom] = useState<string>();
  const [savedProposal, setProposal] = useState<CreativeProposal | null>(null);
  const [refusedQuote, setRefusedQuote] = useState<Pick<CreativeProposal, 'id' | 'revision'>>();
  // A read can return the exact price the server just refused. Only a new revision or an explicit price check can clear it.
  const proposal = useMemo(
    () =>
      savedProposal?.status === 'proposed' &&
      savedProposal.id === refusedQuote?.id &&
      savedProposal.revision === refusedQuote.revision
        ? { ...savedProposal, quote: null }
        : savedProposal,
    [savedProposal, refusedQuote],
  );
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<CreativeWorkspaceNotice | null>(null);
  const dismissNotice = useCallback(() => setNotice(null), []);
  const [surface, setSurface] = useState<Surface>();
  const focus = useCallback((which: Surface) => {
    setSurface(which);
  }, []);
  useEffect(() => {
    if (!surface) return;
    const frame = requestAnimationFrame(() => setSurface(undefined));
    return () => cancelAnimationFrame(frame);
  }, [surface]);
  const [brief, setBrief] = useState('');
  const version = proposal && `${proposal.id}/${proposal.revision}`;
  const [pendingTarget, setTarget] = useState<{
    ref: string;
    review?: string;
    version?: string | null;
  } | null>(null);
  const target = pendingTarget?.review && pendingTarget.version !== version ? null : pendingTarget;
  const flushCanvas = useRef<Flush | null>(null);
  const flush = useCallback(() => flushCanvas.current?.() ?? Promise.resolve(true), []);
  const registerFlush = useCallback((fn: Flush) => {
    flushCanvas.current = fn;
    return () => {
      if (flushCanvas.current === fn) flushCanvas.current = null;
    };
  }, []);
  const current = useRef<{
    sessionId?: string;
    roomId?: string;
    restoring?: boolean;
    bound?: boolean;
    selection: string[];
  }>({ selection: [] });
  const seq = useRef(0);
  const lastSelection = useRef<string | undefined>(undefined);
  const selectionListener = useRef<((ids: string[]) => void) | null>(null);
  // A sync failure outside a proposal step. A billing 402 already showed its own buy-credits toast.
  const failure = useCallback(
    (error?: unknown) => {
      const { error: reason, recovery } = workspaceFailureOf(error);
      if (reason === 'insufficient_credits' || reason === 'plan_required') return;
      show({
        title: t(`creativeWorkspaceError.reason.${reason}`),
        description: t(`creativeWorkspaceError.recovery.${recovery}`),
        variant: 'error',
      });
    },
    [show, t],
  );
  const refresh = useCallback(async (): Promise<boolean> => {
    const state = current.current;
    if (!state.sessionId) return false;
    const ticket = ++seq.current;
    try {
      const result = await send({ operation: 'read', brandId, sessionId: state.sessionId });
      if (seq.current !== ticket) return false;
      if (result.roomId && state.roomId !== result.roomId) {
        if (!(await flush())) throw new UnsavedCanvasError();
        if (seq.current !== ticket) return false;
        state.roomId = result.roomId;
        state.selection = [];
        setSelectionCount(0);
        setRoom(result.roomId);
      }
      state.restoring = false;
      state.bound = !!result.roomId;
      if (!result.roomId && state.roomId) {
        const boundRoom = state.roomId;
        const result = await send({
          operation: 'bind',
          context: {
            sessionId: state.sessionId,
            brandId,
            roomId: boundRoom,
            selection: state.selection,
          },
        });
        if (seq.current !== ticket) return false;
        state.bound = true;
        setProposal(result.proposal);
      } else setProposal(result.proposal);
      return true;
    } catch (error) {
      if (seq.current === ticket) failure(error);
      return false;
    }
  }, [brandId, failure, flush]);
  const bindSession = useCallback(
    (id: string) => {
      if (id === current.current.sessionId) return;
      lastSelection.current = undefined;
      current.current = {
        sessionId: id,
        roomId: current.current.roomId,
        selection: [],
        restoring: true,
      };
      setProposal(null);
      setNotice(null);
      setSelectionCount(0);
      setSession(id);
      setBusy(false);
      setTarget(null);
      void refresh();
    },
    [refresh],
  );
  const bindRoom = useCallback(
    (id: string) => {
      const state = current.current;
      if (state.roomId === id) return;
      lastSelection.current = undefined;
      state.roomId = id;
      state.selection = [];
      state.bound = false;
      setSelectionCount(0);
      setRoom(id);
      setProposal(null);
      setNotice(null);
      setTarget(null);
      setBusy(false);
      if (!state.sessionId || state.restoring) return;
      const ticket = ++seq.current;
      void send({
        operation: 'bind',
        context: { brandId, sessionId: state.sessionId, roomId: id, selection: [] },
      })
        .then((result) => {
          if (ticket !== seq.current) return;
          state.bound = true;
          setProposal(result.proposal);
        })
        .catch((error: unknown) => {
          if (ticket === seq.current) failure(error);
        });
    },
    [brandId, failure],
  );
  const selectionIds = useCallback(() => current.current.selection, []);
  const selection = useCallback((ids: string[]) => {
    const next = ids.slice(0, 32);
    const previous = current.current.selection;
    if (next.length === previous.length && next.every((id, i) => id === previous[i])) return;
    current.current.selection = next;
    setSelectionCount(next.length);
    selectionListener.current?.(next);
  }, []);
  const prepareTurn = useCallback(
    async (id: string) => {
      const state = current.current;
      if (state.sessionId !== id) return false;
      if (state.restoring) {
        await refresh();
        if (state !== current.current || state.restoring) return false;
      }
      if (!state.roomId) return true;
      try {
        if (!(await flush())) throw new UnsavedCanvasError();
        if (state !== current.current) return false;
        const key = JSON.stringify(state.selection);
        if (!state.bound || key !== lastSelection.current) {
          const room = state.roomId;
          await send({
            operation: 'bind',
            context: { brandId, sessionId: id, roomId: room, selection: state.selection },
          });
          if (state !== current.current || state.roomId !== room) return false;
          lastSelection.current = key;
          state.bound = true;
        }
        return true;
      } catch (error) {
        if (state === current.current) failure(error);
        return false;
      }
    },
    [brandId, flush, failure, refresh],
  );
  // The Planner posts a handoff asked for. Kept beside the brief, never in it, so the proposal
  // card can name any the proposal does not cover, and hold a run that would place none.
  const [handoff, setHandoff] = useState(NO_HANDOFF);
  const inAnotherChat = handoff.sessionId !== undefined && handoff.sessionId !== sessionId;
  const handoffTargets = (inAnotherChat ? NO_HANDOFF : handoff).targets;
  const claimHandoff = useCallback(
    (id: string) => setHandoff((held) => (held.sessionId ? held : { ...held, sessionId: id })),
    [],
  );
  const update = useCallback(
    async (action: CreativeDecision['action'] | CreativeProposal['input']) => {
      if (!proposal || busy || !sessionId || !roomId) return;
      const { id, revision } = proposal;
      const state = current.current;
      const context = { sessionId, roomId, brandId, selection: state.selection };
      setBusy(true);
      setNotice(null);
      const ticket = ++seq.current;
      // Once an approval is sent its outcome is the server's; a lost answer is never resent.
      let sent = false;
      try {
        if ((action === 'run' || typeof action === 'object') && !(await flush()))
          throw new UnsavedCanvasError();
        if (ticket !== seq.current) return;
        sent = true;
        const result = await send(
          typeof action === 'string'
            ? { operation: 'decide', context, decision: { id, revision, action } }
            : { operation: 'revise', id, revision, context, input: action },
        );
        // The handoff is answered: a later proposal in this chat owes those posts nothing.
        if (action === 'run' || action === 'reject')
          setHandoff((held) =>
            held.sessionId && held.sessionId !== sessionId ? held : NO_HANDOFF,
          );
        if (ticket !== seq.current) return;
        setProposal(result.proposal);
        if (typeof action === 'object') setRefusedQuote(undefined);
        if (action === 'place' || action === 'schedule' || action === 'publish') {
          useCalendarStore.getState().requestCalendarRefetch();
          focus('planner');
        }
      } catch (error) {
        if (ticket === seq.current) {
          const reason = workspaceFailureOf(
            error,
            sent && typeof action === 'string' && action !== 'reject',
          );
          if (
            action === 'run' &&
            (reason.error === 'canvas_changed' || reason.error === 'price_changed')
          )
            setRefusedQuote({ id, revision });
          setBusy(false);
          // Read the saved state back so the card shows what actually happened; never resubmit.
          const reloaded = await refresh();
          if (state === current.current)
            setNotice({
              ...reason,
              reloaded,
              ...(typeof action === 'object' && action !== proposal.input
                ? { unsavedInput: action }
                : {}),
            });
        }
      } finally {
        if (ticket === seq.current) setBusy(false);
      }
    },
    [proposal, busy, sessionId, roomId, brandId, flush, refresh],
  );
  // Keep the attempt across card remounts. Only the saved input can be repriced,
  // and an error stays available for explicit recovery instead of a retry loop.
  const lastReprice = useRef<string | null>(null);
  const onAutoReprice = useCallback(
    async (candidate: CreativeProposal) => {
      if (
        busy ||
        notice ||
        !proposal?.quote ||
        proposal.status !== 'proposed' ||
        candidate.id !== proposal.id ||
        candidate.revision !== proposal.revision ||
        proposal.roomId !== current.current.roomId ||
        proposal.sessionId !== current.current.sessionId ||
        !(Date.parse(proposal.quote.expires_at) <= Date.now())
      )
        return;
      const key = proposal.id + '/' + proposal.revision;
      if (lastReprice.current === key) return;
      lastReprice.current = key;
      await update(proposal.input);
    },
    [busy, notice, proposal, update],
  );
  const requestCreative = useCallback(
    (value: string, targets: readonly CreativeHandoffTarget[] = []) => {
      setBrief(value);
      setHandoff({ targets });
      focus('canvas');
    },
    [],
  );
  const finishReviewRequest = useCallback((id: string) => {
    setTarget((current) => (current?.review === id ? null : current));
  }, []);
  const onFocus = useCallback(
    (ref: string, review = false) => {
      setTarget(review ? { ref, review: crypto.randomUUID(), version } : { ref });
      focus('canvas');
    },
    [version],
  );
  useEffect(() => {
    const url = new URL(window.location.href);
    const retry = url.searchParams.get('retryJob');
    const query = url.searchParams.get('brief');
    if (!retry && !query) return;
    requestCreative(
      retry ? t('creativeRetry', { jobId: retry.slice(0, 200) }) : (query?.slice(0, 4000) ?? ''),
    );
    url.searchParams.delete('brief');
    url.searchParams.delete('retryJob');
    window.history.replaceState(window.history.state, '', url);
  }, [requestCreative, t]);
  const pending =
    proposal?.status === 'applying' ||
    (proposal?.status === 'running' && proposal.receipts.some((r) => r.status === 'queued'));
  useEffect(() => {
    if (busy || !pending) return;
    let stopped = false;
    let delay = 2500;
    let timer = window.setTimeout(tick, delay);
    async function tick() {
      if (!document.hidden) await refresh();
      if (!stopped) {
        delay = Math.min(15000, delay * 1.5);
        timer = window.setTimeout(tick, delay);
      }
    }
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [busy, pending, refresh]);
  return useMemo(
    () => ({
      sessionId,
      roomId,
      bindSession,
      bindRoom,
      flush,
      registerFlush,
      focus,
      surface,
      proposal,
      busy,
      notice,
      dismissNotice,
      onDecision: update,
      onRevise: update,
      onAutoReprice,
      onFocus,
      finishReviewRequest,
      refresh,
      selection,
      chatTarget,
      selectionCount,
      selectionIds,
      selectionListener,
      prepareTurn,
      target,
      requestCreative,
      brief,
      setBrief,
      handoffTargets,
      claimHandoff,
    }),
    [
      sessionId,
      roomId,
      bindSession,
      bindRoom,
      flush,
      registerFlush,
      surface,
      proposal,
      busy,
      notice,
      dismissNotice,
      update,
      onAutoReprice,
      onFocus,
      finishReviewRequest,
      refresh,
      selection,
      selectionCount,
      selectionIds,
      prepareTurn,
      target,
      requestCreative,
      brief,
      handoffTargets,
      claimHandoff,
    ],
  );
}
const Workspace = createContext<ReturnType<typeof useWorkspaceState> | null>(null);
export function CreativeWorkspaceProvider({
  brandId,
  children,
}: {
  brandId: string;
  children?: ReactNode;
}) {
  return (
    <BrandWorkspace key={brandId} brandId={brandId}>
      {children}
    </BrandWorkspace>
  );
}
function BrandWorkspace({ brandId, children }: { brandId: string; children: ReactNode }) {
  const value = useWorkspaceState(brandId);
  // Off the first load, but fetched once the page is up so the first proposal step never waits.
  useEffect(() => {
    void loadRequest();
  }, []);
  return <Workspace.Provider value={value}>{children}</Workspace.Provider>;
}
export const useCreativeWorkspace = () => useContext(Workspace);

/**
 * Put a handed-off brief in the composer of the chat on screen, which then owns the posts it
 * asked for. The panel may open after the handoff, so the brief waits for its first chat.
 */
export function useBriefDelivery(sessionId: string | null, deliver: (brief: string) => void) {
  const { brief, setBrief, claimHandoff } = useCreativeWorkspace() ?? {};
  useEffect(() => {
    if (!brief || !sessionId) return;
    deliver(brief);
    claimHandoff?.(sessionId);
    setBrief?.('');
  }, [brief, claimHandoff, deliver, sessionId, setBrief]);
}
