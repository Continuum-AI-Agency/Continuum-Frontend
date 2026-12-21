'use client';
import {
  CREATIVE_WORKSPACE_ROUTE,
  type CreativeDecision,
  type CreativeProposal,
  type CreativeWorkspaceRequest,
  creativeWorkspaceResponseSchema,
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
import { request } from '@/lib/api/http';
import { useCalendarStore } from '@/lib/organic/store';

type Surface = 'chat' | 'canvas' | 'planner';
type Flush = () => Promise<boolean>;
const send = (body: CreativeWorkspaceRequest) =>
  request<ReturnType<typeof creativeWorkspaceResponseSchema.parse>>({
    path: CREATIVE_WORKSPACE_ROUTE,
    method: 'POST',
    schema: creativeWorkspaceResponseSchema,
    body,
  });
function useWorkspaceState(brandId: string) {
  const t = useTranslations('organic');
  const { show } = useToast();
  const [sessionId, setSession] = useState<string>();
  const [selectionCount, setSelectionCount] = useState(0);
  const [roomId, setRoom] = useState<string>();
  const [proposal, setProposal] = useState<CreativeProposal | null>(null);
  const [busy, setBusy] = useState(false);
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
  const [target, setTarget] = useState<{ ref: string } | null>(null);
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
  const failure = useCallback(
    () => show({ title: t('creativeSyncFailed'), variant: 'error' }),
    [show, t],
  );
  const refresh = useCallback(async () => {
    const state = current.current;
    if (!state.sessionId) return;
    const ticket = ++seq.current;
    try {
      const result = await send({ operation: 'read', brandId, sessionId: state.sessionId });
      if (seq.current !== ticket) return;
      if (result.roomId && state.roomId !== result.roomId) {
        if (!(await flush())) throw new Error('Unsaved room');
        if (seq.current !== ticket) return;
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
        if (seq.current !== ticket) return;
        state.bound = true;
        setProposal(result.proposal);
      } else setProposal(result.proposal);
    } catch {
      if (seq.current === ticket) failure();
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
        .catch(failure);
    },
    [brandId, failure],
  );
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
        if (!(await flush())) throw new Error('Unsaved room');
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
      } catch {
        failure();
        return false;
      }
    },
    [brandId, flush, failure, refresh],
  );
  const update = useCallback(
    async (action: CreativeDecision['action'] | CreativeProposal['input']) => {
      if (!proposal || busy || !sessionId || !roomId) return;
      const { id, revision } = proposal;
      const context = { sessionId, roomId, brandId, selection: current.current.selection };
      setBusy(true);
      const ticket = ++seq.current;
      try {
        if ((action === 'run' || typeof action === 'object') && !(await flush()))
          throw new Error('Unsaved room');
        if (ticket !== seq.current) return;
        const result = await send(
          typeof action === 'string'
            ? { operation: 'decide', context, decision: { id, revision, action } }
            : { operation: 'revise', id, revision, context, input: action },
        );
        if (ticket !== seq.current) return;
        setProposal(result.proposal);
        if (action === 'place' || action === 'schedule' || action === 'publish') {
          useCalendarStore.getState().requestCalendarRefetch();
          focus('planner');
        }
      } catch {
        if (ticket === seq.current) {
          failure();
          setBusy(false);
          await refresh();
        }
      } finally {
        if (ticket === seq.current) setBusy(false);
      }
    },
    [proposal, busy, sessionId, roomId, brandId, failure, flush, refresh],
  );
  const requestCreative = useCallback((value: string) => {
    setBrief(value);
    focus('canvas');
  }, []);
  const onFocus = useCallback((ref: string) => {
    setTarget({ ref });
    focus('canvas');
  }, []);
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
      onDecision: update,
      onRevise: update,
      onFocus,
      refresh,
      selection,
      selectionCount,
      selectionListener,
      prepareTurn,
      target,
      requestCreative,
      brief,
      setBrief,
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
      update,
      onFocus,
      refresh,
      selection,
      selectionCount,
      prepareTurn,
      target,
      requestCreative,
      brief,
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
  return <Workspace.Provider value={value}>{children}</Workspace.Provider>;
}
export const useCreativeWorkspace = () => useContext(Workspace);
