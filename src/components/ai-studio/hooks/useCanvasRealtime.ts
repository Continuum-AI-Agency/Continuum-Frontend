'use client';

import { migrateStudioWorkflowGraph } from '@continuum/contracts';
import type { Edge } from '@xyflow/react';
import { useTranslations as useUiTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from '@/components/ui/toast-imperative';
import { useSession } from '@/hooks/useSession';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { subscribeToRowBroadcasts } from '@/lib/supabase/realtime';
import { stringToColor } from '@/lib/utils/color';
import { useStudioStore } from '@/StudioCanvas/stores/useStudioStore';
import type { StudioNode } from '@/StudioCanvas/types';
import { nodeNeedsResign, resignKey } from '@/StudioCanvas/utils/canvasMediaResign';
import { resignCanvasNodes } from '@/StudioCanvas/utils/resignCanvasNodes';
import {
  serializeForBroadcast,
  serializeWorkflowSnapshot,
  strippedInlineMedia,
} from '@/StudioCanvas/utils/workflowSerialization';
import { mergeEdges, mergeNodes } from './merge-strategy';

type CanvasSession = {
  brand_profile_id: string;
  room_id: string;
  nodes: any[];
  edges: any[];
  deleted_node_ids?: string[];
  deleted_edge_ids?: string[];
  updated_at: string;
  revision?: number | null;
  editor_session_id?: string | null;
};

type PresenceUser = {
  user_id: string;
  full_name: string;
  avatar_url: string;
  online_at: string;
  email?: string;
  selected_node_ids?: string[];
  color: string;
};

type RealtimeStatus = 'INITIALIZING' | 'SUBSCRIBED' | 'TIMED_OUT' | 'CLOSED' | 'ERROR';

type CanvasUpdatePayload = {
  nodes: any[];
  edges: any[];
  deleted_node_ids?: string[];
  deleted_edge_ids?: string[];
  updated_at: string;
  revision?: number | null;
  editor_session_id?: string | null;
};
type RemoteUpdateSource = 'realtime' | 'catchup';

const normalizeRealtimeStatus = (value: string): RealtimeStatus =>
  value === 'CHANNEL_ERROR' ? 'ERROR' : (value as RealtimeStatus);

const toStringArray = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : [];

const toFiniteNumber = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value)
    ? value
    : typeof value === 'string' && value.trim().length > 0 && Number.isFinite(Number(value))
      ? Number(value)
      : null;

const formatDbError = (error: unknown): Record<string, unknown> => {
  if (error && typeof error === 'object') {
    const e = error as Record<string, unknown>;
    return { message: e.message, code: e.code, details: e.details, hint: e.hint };
  }
  return { raw: String(error) };
};

// A run interrupted mid-stream (the tab was closed) persists isExecuting:true with
// no isComplete, and nothing reconciles it on load — so the node renders a skeleton
// forever. At load time nothing is actually executing, so any such node is stale:
// clear the flag and surface a retryable error so it offers "Run again" instead.
const reconcileStaleExecutingNodes = (nodes: StudioNode[]): StudioNode[] =>
  nodes.map((node) => {
    const data = node.data as Record<string, unknown> | undefined;
    if (!data || data.isExecuting !== true || data.isComplete === true) return node;
    return {
      ...node,
      data: {
        ...data,
        isExecuting: false,
        error:
          typeof data.error === 'string' && data.error.length > 0
            ? data.error
            : 'Generation was interrupted. Run again to retry.',
      },
    } as StudioNode;
  });

// Coalescing window for the full-document autosave. Matches the 1000ms the three
// text-editing nodes already used via useDebouncedSave, so typing behaves as before —
// what changes is that drag, connect, delete, undo and inspector edits coalesce too.
const SAVE_COALESCE_MS = 1000;
// A canvas that never goes quiet for a full window (a long drag session, a stream of
// inspector edits) still lands a save at least this often.
const SAVE_MAX_WAIT_MS = 5000;

const nextFrame = (callback: () => void): (() => void) => {
  if (typeof requestAnimationFrame === 'function') {
    const handle = requestAnimationFrame(callback);
    return () => cancelAnimationFrame(handle);
  }
  const handle = setTimeout(callback, 16);
  return () => clearTimeout(handle);
};

const isNewerUpdate = (candidate: CanvasUpdatePayload, current: CanvasUpdatePayload): boolean => {
  const candidateRevision = toFiniteNumber(candidate.revision);
  const currentRevision = toFiniteNumber(current.revision);
  if (candidateRevision !== null && currentRevision !== null) {
    return candidateRevision > currentRevision;
  }
  const candidateTime = Date.parse(candidate.updated_at);
  const currentTime = Date.parse(current.updated_at);
  if (Number.isFinite(candidateTime) && Number.isFinite(currentTime)) {
    return candidateTime >= currentTime;
  }
  return true;
};

/**
 * One frame's worth of remote rows folded into the one worth applying: the newest
 * revision (each row is a whole document, so older rows add nothing), carrying the
 * deletions every row in the batch announced so a skipped row's delete still lands.
 */
const coalesceRemoteUpdates = (batch: CanvasUpdatePayload[]): CanvasUpdatePayload | null => {
  if (batch.length <= 1) return batch[0] ?? null;
  let newest = batch[0];
  for (const payload of batch) if (isNewerUpdate(payload, newest)) newest = payload;
  const deletedNodeIds = new Set(
    batch.flatMap((payload) => toStringArray(payload.deleted_node_ids)),
  );
  const deletedEdgeIds = new Set(
    batch.flatMap((payload) => toStringArray(payload.deleted_edge_ids)),
  );
  return {
    ...newest,
    deleted_node_ids: [...deletedNodeIds],
    deleted_edge_ids: [...deletedEdgeIds],
  };
};

/**
 * The row's edges the canvas declined to draw, read right after they were handed to the
 * store. The save writes the whole edge list, so an edge left out of it is deleted for
 * everyone: these ride every save until a later row stops carrying them.
 */
const refusedRemoteEdges = (remoteEdges: Edge[]): Edge[] => {
  const { nodes, edges } = useStudioStore.getState();
  const drawn = new Set(edges.map((edge) => edge.id));
  const nodeIds = new Set(nodes.map((node) => node.id));
  const refused = remoteEdges.filter(
    (edge) => !drawn.has(edge.id) && nodeIds.has(edge.source) && nodeIds.has(edge.target),
  );
  if (refused.length > 0) {
    console.warn(
      '[Canvas Sync] keeping remote edges the canvas refused to draw; they stay saved',
      refused.map((edge) => edge.id),
    );
  }
  return refused;
};

const buildCanvasSessionId = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `canvas-session-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
};

export function useCanvasRealtime(brandProfileId: string, roomId?: string) {
  const supabase = createSupabaseBrowserClient();
  const { user } = useSession();
  const [remoteCursors, setRemoteCursors] = useState<
    Record<string, { x: number; y: number; name: string; color: string }>
  >({});
  const [isLoading, setIsLoading] = useState(true);
  const [onlineUsers, setOnlineUsers] = useState<PresenceUser[]>([]);
  const [status, setStatus] = useState<RealtimeStatus>('INITIALIZING');
  const [dbStatus, setDbStatus] = useState<RealtimeStatus>('INITIALIZING');
  const [isSaving, setIsSaving] = useState(false);
  const [selectedNodeIds, setSelectedNodeIds] = useState<string[]>([]);
  // Collaborative === another participant is present on the room. Solo edits stay
  // local-authoritative; this only drives status copy, not channel mounting.
  const [isCollaborative, setIsCollaborative] = useState(false);

  const localSessionIdRef = useRef<string>(buildCanvasSessionId());
  const lastUpdateRef = useRef<string | null>(null);
  const lastRevisionRef = useRef<number | null>(null);
  const savedGraphRef = useRef<string | null>(null);
  const isRemoteChangeRef = useRef<boolean>(false);
  const broadcastChannelRef = useRef<any>(null);
  // Whether broadcastChannelRef's CURRENT channel has joined. `status` cannot say: on a
  // re-render that recreates the channel, effects run in one commit with the old SUBSCRIBED.
  const broadcastJoinedRef = useRef(false);
  const lastSyncAtRef = useRef<number>(0);
  const hasLoadedInitialDataRef = useRef<boolean>(false);
  const lastRemoteNodeIdsRef = useRef<Set<string>>(new Set());
  const lastRemoteEdgeIdsRef = useRef<Set<string>>(new Set());
  const refusedRemoteEdgesRef = useRef<Edge[]>([]);
  const pendingSaveRef = useRef<boolean>(false);
  const saveInFlightRef = useRef<boolean>(false);
  // Callers that asked for a save while one was in flight: they wait for the follow-up save
  // that carries their state, so a caller that saves before asking the server to read the
  // room (a fast cut, a timeline render) is never answered from the previous revision.
  const pendingSaveWaitersRef = useRef<Array<(saved: boolean) => void>>([]);
  const pendingBroadcastPayloadRef = useRef<CanvasUpdatePayload | null>(null);
  const loadedRoomKeyRef = useRef<string | null>(null);
  const initialStore = useStudioStore.getState();
  const initialStoreRoomKeyRef = useRef<string | null>(
    initialStore.brandId && initialStore.activeRoomId
      ? `${initialStore.brandId}:${initialStore.activeRoomId}`
      : null,
  );
  const syncLatestCanvasSessionRef = useRef<(() => Promise<void>) | null>(null);
  const refillMediaRef = useRef<((nodes: StudioNode[]) => Promise<void>) | null>(null);
  const saveCanvasToDatabaseRef = useRef<(() => Promise<boolean>) | null>(null);
  // Durable pointers (bucket\npath) already re-signed this mount — guards against
  // re-signing the same media on every catch-up.
  const resignedPathsRef = useRef<Set<string>>(new Set());
  // True only while another participant is present on the room; solo edits stay
  // local-authoritative. Derived from presence, kept in a ref for stable callbacks.
  const isCollaborativeRef = useRef<boolean>(false);
  // Node ids that arrived from someone else and were not on this canvas before —
  // see the arrival block in handleRemoteUpdate for why the canvas needs them.
  const [arrivedNodeIds, setArrivedNodeIds] = useState<string[]>([]);

  const handleRemoteUpdate = useCallback(
    (payload: CanvasUpdatePayload, source: RemoteUpdateSource) => {
      const remoteTimestamp = payload.updated_at;
      const localTimestamp = lastUpdateRef.current;
      const remoteRevision = toFiniteNumber(payload.revision);
      const localRevision = lastRevisionRef.current;

      const hasNodeArray = Array.isArray(payload.nodes);
      const hasEdgeArray = Array.isArray(payload.edges);
      if (!hasNodeArray || !hasEdgeArray) {
        console.warn('[Canvas Sync] Ignoring malformed payload and requesting catch-up', {
          source,
          hasNodeArray,
          hasEdgeArray,
          timestamp: remoteTimestamp,
        });
        if (source === 'realtime') {
          void syncLatestCanvasSessionRef.current?.();
        }
        return;
      }

      const migrated = migrateStudioWorkflowGraph({ nodes: payload.nodes, edges: payload.edges });
      const remoteNodes = migrated.graph.nodes as StudioNode[];
      const remoteEdges = migrated.graph.edges as Edge[];
      const remoteDeletedNodeIds = toStringArray(payload.deleted_node_ids);
      const remoteDeletedEdgeIds = toStringArray(payload.deleted_edge_ids);

      if (remoteRevision !== null && localRevision !== null) {
        if (remoteRevision < localRevision) {
          return;
        }
        if (remoteRevision === localRevision) {
          return;
        }
      }

      if (remoteRevision === null) {
        if (remoteTimestamp && localTimestamp && remoteTimestamp === localTimestamp) {
          return;
        }

        const isRemoteNewer =
          !localTimestamp || new Date(remoteTimestamp) >= new Date(localTimestamp);
        if (!isRemoteNewer) return;
      }

      const store = useStudioStore.getState();

      const hasDeleteSignal = remoteDeletedNodeIds.length > 0 || remoteDeletedEdgeIds.length > 0;
      const violatesClearInvariant =
        source === 'realtime' &&
        remoteNodes.length === 0 &&
        remoteEdges.length === 0 &&
        !hasDeleteSignal &&
        (store.nodes.length > 0 || store.edges.length > 0) &&
        (lastRemoteNodeIdsRef.current.size > 0 || lastRemoteEdgeIdsRef.current.size > 0);

      if (violatesClearInvariant) {
        console.warn('[Canvas Sync] Ignoring invalid clear event and requesting catch-up', {
          timestamp: remoteTimestamp,
          revision: remoteRevision,
        });
        void syncLatestCanvasSessionRef.current?.();
        return;
      }

      const mergedNodes = mergeNodes(
        store.nodes,
        remoteNodes,
        remoteDeletedNodeIds,
        lastRemoteNodeIdsRef.current,
      );
      const mergedEdges = mergeEdges(
        store.edges,
        remoteEdges,
        remoteDeletedEdgeIds,
        lastRemoteEdgeIdsRef.current,
      );

      console.log('[Canvas Sync] State merged', {
        nodes: mergedNodes.length,
        timestamp: remoteTimestamp,
        revision: remoteRevision ?? 'legacy',
      });

      // Work that just appeared from someone else — the MCP co-pilot, the canvas
      // composer, a peer. `mergeGraphs` drops incoming nodes BELOW everything the
      // canvas already holds, so on a room that is not empty the arrival lands
      // outside the viewport; with React Flow's `onlyRenderVisibleElements` it is
      // not even in the DOM. Off-screen looks exactly like never-arrived — the
      // same report #307 answered for the planner handoff, which could pass a
      // ?focusNodeId= because it navigates. A live agent write cannot, so the
      // arrival is reported here and Flow frames it.
      // An arrival is work that appeared WHILE the user was watching. Before the
      // initial load resolves there is no "before", and the subscription's catch-up
      // can beat it (loadInitialState awaits a re-sign round-trip), which would
      // report the whole room as an arrival and move the viewport on page load.
      const localNodeIds = new Set(store.nodes.map((node) => node.id));
      const arrived = hasLoadedInitialDataRef.current
        ? remoteNodes
            .map((node) => node.id)
            .filter((id) => !localNodeIds.has(id) && !lastRemoteNodeIdsRef.current.has(id))
        : [];
      if (arrived.length > 0) setArrivedNodeIds(arrived);

      isRemoteChangeRef.current = true;
      store.setNodes(mergedNodes);
      store.setEdges(mergedEdges);
      refusedRemoteEdgesRef.current = refusedRemoteEdges(remoteEdges);
      // A merged row may carry durable storage pointers but no signed URL (the
      // persisted snapshot strips expiring URLs). Re-sign those so generated media
      // never renders blank after a sync round-trip.
      void refillMediaRef.current?.(mergedNodes);
      lastUpdateRef.current = remoteTimestamp;
      lastRevisionRef.current = remoteRevision;
      // Only the peer's graph is saved. The merge may also contain unsaved local work.
      savedGraphRef.current = JSON.stringify(
        serializeWorkflowSnapshot(remoteNodes, remoteEdges, store.defaultEdgeType),
      );

      lastRemoteNodeIdsRef.current = new Set(remoteNodes.map((n: any) => n.id));
      lastRemoteEdgeIdsRef.current = new Set(remoteEdges.map((e: any) => e.id));

      setTimeout(() => {
        isRemoteChangeRef.current = false;
      }, 100);
    },
    [],
  );

  // Realtime rows are applied at most once per animation frame. An agent build lands many
  // revisions in a burst; merging each into the whole graph (and re-rendering the canvas
  // for each) is the main-thread cost, and every row but the newest is superseded anyway.
  const pendingRemoteRef = useRef<CanvasUpdatePayload[]>([]);
  const cancelRemoteFrameRef = useRef<(() => void) | null>(null);

  const queueRemoteUpdate = useCallback(
    (payload: CanvasUpdatePayload) => {
      // Self-echo immunity: a row broadcast has no self-filter, so this client
      // receives its OWN persist-stripped UPDATE. Applying it would merge a row
      // with the media fields removed over the freshly generated local node. Drop
      // any live event we authored. Catch-up is an explicit re-read we still want
      // (its missing URLs are refilled by the re-sign pass), so it never comes here.
      const incomingEditorSessionId = payload.editor_session_id ?? null;
      if (
        incomingEditorSessionId !== null &&
        incomingEditorSessionId === localSessionIdRef.current
      ) {
        return;
      }
      pendingRemoteRef.current.push(payload);
      if (cancelRemoteFrameRef.current) return;
      cancelRemoteFrameRef.current = nextFrame(() => {
        cancelRemoteFrameRef.current = null;
        const newest = coalesceRemoteUpdates(pendingRemoteRef.current.splice(0));
        if (newest) handleRemoteUpdate(newest, 'realtime');
      });
    },
    [handleRemoteUpdate],
  );

  // Rows queued for a room being left are that room's, never the next one's.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the room is the trigger, the refs are the payload
  useEffect(() => {
    return () => {
      cancelRemoteFrameRef.current?.();
      cancelRemoteFrameRef.current = null;
      pendingRemoteRef.current = [];
    };
  }, [brandProfileId, roomId]);

  const syncLatestCanvasSession = useCallback(async () => {
    if (!brandProfileId || !roomId) return;

    const { data, error } = await supabase
      .schema('brand_profiles' as any)
      .from('canvas_sessions' as any)
      .select('*')
      .eq('brand_profile_id', brandProfileId)
      .eq('room_id', roomId)
      .maybeSingle();

    if (error) {
      console.error('[Canvas Sync] Catch-up load failed', formatDbError(error));
      return;
    }

    if (!data) return;
    const session = data as unknown as CanvasSession;
    handleRemoteUpdate(
      {
        nodes: session.nodes || [],
        edges: session.edges || [],
        deleted_node_ids: session.deleted_node_ids || [],
        deleted_edge_ids: session.deleted_edge_ids || [],
        updated_at: session.updated_at,
        revision: session.revision ?? null,
        editor_session_id: session.editor_session_id ?? null,
      },
      'catchup',
    );
  }, [brandProfileId, roomId, supabase, handleRemoteUpdate]);

  // Presence heartbeat: record which room this user is actively viewing so the
  // MCP co-pilot can target the live canvas (resolveCanvasRoom). Best-effort.
  useEffect(() => {
    if (!brandProfileId || !roomId) return;
    let cancelled = false;

    const beat = async () => {
      const { data } = await supabase.auth.getSession();
      const userId = data.session?.user?.id;
      if (!userId || cancelled) return;
      await supabase
        .schema('brand_profiles' as any)
        .from('canvas_active_view' as any)
        .upsert(
          {
            user_id: userId,
            brand_profile_id: brandProfileId,
            room_id: roomId,
            last_seen_at: new Date().toISOString(),
          },
          { onConflict: 'user_id,brand_profile_id' },
        );
    };

    void beat();
    const interval = setInterval(() => void beat(), 30_000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [brandProfileId, roomId, supabase]);

  useEffect(() => {
    syncLatestCanvasSessionRef.current = syncLatestCanvasSession;
    return () => {
      syncLatestCanvasSessionRef.current = null;
    };
  }, [syncLatestCanvasSession]);

  // Re-sign generated/reference media that arrived from a sync merge with its
  // signed URL stripped. Batched (one POST) and de-duped per durable pointer so
  // repeated catch-ups never trigger a re-sign storm.
  const refillMissingMediaUrls = useCallback(
    async (mergedNodes: StudioNode[]) => {
      const pending = mergedNodes.filter((node) => {
        if (!nodeNeedsResign(node)) return false;
        const key = resignKey(node);
        return key ? !resignedPathsRef.current.has(key) : false;
      });
      if (pending.length === 0) return;

      const resigned = await resignCanvasNodes(pending, brandProfileId);
      const resignedById = new Map(resigned.map((node) => [node.id, node]));

      let changed = false;
      const next = mergedNodes.map((node) => {
        const updated = resignedById.get(node.id);
        // resignCanvasNodes returns a new node object only when a URL was applied;
        // an unchanged reference means the sign failed — leave it for a later retry.
        if (!updated || updated.data === node.data) return node;
        const key = resignKey(updated);
        if (key) resignedPathsRef.current.add(key);
        changed = true;
        return updated;
      });
      if (!changed) return;

      isRemoteChangeRef.current = true;
      useStudioStore.getState().setNodes(next);
      setTimeout(() => {
        isRemoteChangeRef.current = false;
      }, 100);
    },
    [brandProfileId],
  );

  useEffect(() => {
    refillMediaRef.current = refillMissingMediaUrls;
    return () => {
      refillMediaRef.current = null;
    };
  }, [refillMissingMediaUrls]);

  useEffect(() => {
    const collaborative = onlineUsers.some((participant) => participant.user_id !== user?.id);
    isCollaborativeRef.current = collaborative;
    setIsCollaborative(collaborative);
  }, [onlineUsers, user?.id]);

  useEffect(() => {
    if (!brandProfileId || !roomId) {
      hasLoadedInitialDataRef.current = false;
      pendingBroadcastPayloadRef.current = null;
      pendingSaveRef.current = false;
      lastRevisionRef.current = null;
      if (!roomId) setIsLoading(false);
      return;
    }

    const roomKey = `${brandProfileId}:${roomId}`;
    const isRoomSwitch =
      (loadedRoomKeyRef.current !== null && loadedRoomKeyRef.current !== roomKey) ||
      (loadedRoomKeyRef.current === null &&
        initialStoreRoomKeyRef.current !== null &&
        initialStoreRoomKeyRef.current !== roomKey);
    loadedRoomKeyRef.current = roomKey;
    let cancelled = false;

    if (isRoomSwitch) {
      pendingBroadcastPayloadRef.current = null;
      pendingSaveRef.current = false;
      lastRevisionRef.current = null;
      lastRemoteNodeIdsRef.current = new Set();
      lastRemoteEdgeIdsRef.current = new Set();
      refusedRemoteEdgesRef.current = [];
      useStudioStore.getState().resetForRoomSwitch();
    }

    // A save requested before the room finished loading parks in pendingSaveRef, but
    // the effect that drains it is edge-triggered on isLoading. A bootstrap that
    // completes without an isLoading edge — the previous room's post-load timer has
    // already flipped it false — strands that save forever, so the first write into a
    // room with no canvas_sessions row is silently lost. Drain here instead: the
    // bootstrap completing IS the condition, and every branch below passes through it.
    const flushPendingSave = () => {
      if (!pendingSaveRef.current || saveInFlightRef.current) return;
      pendingSaveRef.current = false;
      void saveCanvasToDatabaseRef.current?.();
    };

    const loadInitialState = async () => {
      setIsLoading(true);
      hasLoadedInitialDataRef.current = false;

      const { data, error } = await supabase
        .schema('brand_profiles' as any)
        .from('canvas_sessions' as any)
        .select('*')
        .eq('brand_profile_id', brandProfileId)
        .eq('room_id', roomId)
        .maybeSingle();

      if (cancelled) return;

      if (error) {
        console.error('[Canvas Sync] Load failed', formatDbError(error));
        hasLoadedInitialDataRef.current = true;
        setIsLoading(false);
        flushPendingSave();
        return;
      }

      // Unsaved local work (drawn before a room existed, or before this load
      // resolved) must never be clobbered by a hard load of an older/empty row.
      const hadLocalContent = useStudioStore.getState().nodes.length > 0;

      if (data) {
        const session = data as unknown as CanvasSession;
        isRemoteChangeRef.current = true;
        hasLoadedInitialDataRef.current = true;

        const migrated = migrateStudioWorkflowGraph({
          nodes: session.nodes || [],
          edges: session.edges || [],
        });
        const rawNodes = migrated.graph.nodes as StudioNode[];
        const resignedNodes = reconcileStaleExecutingNodes(
          await resignCanvasNodes(rawNodes, brandProfileId),
        );

        const store = useStudioStore.getState();
        if (hadLocalContent) {
          // Adopt-up: merge the persisted baseline into the live local canvas so
          // freshly generated media survives the room being adopted.
          store.setNodes(mergeNodes(store.nodes, resignedNodes, [], lastRemoteNodeIdsRef.current));
          store.setEdges(
            mergeEdges(
              store.edges,
              migrated.graph.edges as Edge[],
              [],
              lastRemoteEdgeIdsRef.current,
            ),
          );
        } else {
          store.setNodes(resignedNodes);
          store.setEdges(migrated.graph.edges as Edge[]);
        }
        refusedRemoteEdgesRef.current = refusedRemoteEdges(migrated.graph.edges as Edge[]);
        lastUpdateRef.current = session.updated_at;
        lastRevisionRef.current = toFiniteNumber(session.revision);
        savedGraphRef.current = JSON.stringify(
          serializeWorkflowSnapshot(
            rawNodes,
            migrated.graph.edges as Edge[],
            store.defaultEdgeType,
          ),
        );

        lastRemoteNodeIdsRef.current = new Set(migrated.graph.nodes.map((node) => node.id));
        lastRemoteEdgeIdsRef.current = new Set(migrated.graph.edges.map((edge) => edge.id));

        setTimeout(() => {
          isRemoteChangeRef.current = false;
          setIsLoading(false);
        }, 100);
      } else if (hadLocalContent) {
        // No persisted row yet but the user has local work: adopt it as this
        // room's first revision instead of wiping. The pending-save drain
        // persists it once loading flips false.
        hasLoadedInitialDataRef.current = true;
        lastRevisionRef.current = null;
        pendingSaveRef.current = true;
        setIsLoading(false);
      } else {
        hasLoadedInitialDataRef.current = true;
        setIsLoading(false);
        lastRevisionRef.current = null;
        const store = useStudioStore.getState();
        store.setNodes([]);
        store.setEdges([]);
      }

      flushPendingSave();
    };

    loadInitialState();
    return () => {
      cancelled = true;
    };
  }, [brandProfileId, roomId, supabase]);

  useEffect(() => {
    if (!brandProfileId || !roomId) return;

    const channelTopic = `canvas:broadcast:${brandProfileId}:${roomId}`;
    console.log('[Canvas Sync] Creating broadcast channel:', channelTopic);

    const channel = supabase.channel(channelTopic, {
      config: { broadcast: { self: false } },
    });

    channel
      .on('broadcast' as any, { event: 'canvas_updated' }, ({ payload }: any) => {
        queueRemoteUpdate(payload);
      })
      .on('broadcast' as any, { event: 'cursor' }, ({ payload }: any) => {
        setRemoteCursors((prev) => ({
          ...prev,
          [payload.userId]: {
            x: payload.x,
            y: payload.y,
            name: payload.name,
            color: payload.color,
          },
        }));
      })
      .on('presence' as any, { event: 'sync' }, () => {
        const state = channel.presenceState();
        const users: PresenceUser[] = [];
        Object.values(state).forEach((entries: any) => {
          entries.forEach((entry: any) => users.push(entry as PresenceUser));
        });
        setOnlineUsers(users);
      })
      .on('presence' as any, { event: 'leave' }, ({ leftPresences }: any) => {
        setRemoteCursors((prev) => {
          const next = { ...prev };
          leftPresences.forEach((p: any) => delete next[p.user_id]);
          return next;
        });
      });

    let cancelled = false;
    // Same race as the row topics: a join before setAuth is `anon` and presence
    // / broadcast stay silent until the heartbeat. Bindings stay above; only the
    // join waits.
    void Promise.resolve(supabase.realtime.setAuth())
      .catch(() => undefined)
      .then(() => {
        if (cancelled) return;
        channel.subscribe((subStatus, err) => {
          console.log('[Canvas Sync] Broadcast channel status:', subStatus);
          if (err) console.error('[Canvas Sync] Broadcast error:', err);
          // A torn-down channel's late CLOSED must not overwrite its replacement's status.
          if (cancelled) return;
          broadcastJoinedRef.current = subStatus === 'SUBSCRIBED';
          setStatus(normalizeRealtimeStatus(subStatus));
        });
      });

    broadcastChannelRef.current = channel;

    return () => {
      cancelled = true;
      // The replacement has not joined; resetting `status` makes its join re-fire presence.
      broadcastJoinedRef.current = false;
      setStatus('INITIALIZING');
      console.log('[Canvas Sync] Tearing down broadcast channel');
      supabase.removeChannel(channel);
      broadcastChannelRef.current = null;
      pendingBroadcastPayloadRef.current = null;
    };
  }, [brandProfileId, roomId, supabase, queueRemoteUpdate]);

  useEffect(() => {
    if (!brandProfileId || !roomId) return;

    // The topic is the brand's; this room's rows are picked out here.
    const inRoom = (row: Record<string, unknown>) =>
      row.brand_profile_id === brandProfileId && row.room_id === roomId;

    const applySession = (row: Record<string, unknown>) => {
      if (!inRoom(row)) return;
      queueRemoteUpdate({
        nodes: row.nodes,
        edges: row.edges,
        deleted_node_ids: row.deleted_node_ids,
        deleted_edge_ids: row.deleted_edge_ids,
        updated_at: row.updated_at,
        revision: row.revision,
        editor_session_id: row.editor_session_id,
      } as CanvasUpdatePayload);
    };

    // The db half: the trigger-fed `canvas_sessions:<brand>` topic. The sibling
    // `canvas:broadcast:` channel above is the peers' own (cursors, presence) and keeps its
    // hand-built topic.
    return subscribeToRowBroadcasts({
      topic: `canvas_sessions:${brandProfileId}`,
      bindings: [
        { event: 'INSERT', onRow: applySession },
        { event: 'UPDATE', onRow: applySession },
        {
          event: 'DELETE',
          onRow: (row) => {
            if (!inRoom(row)) return;
            const store = useStudioStore.getState();
            if (store.nodes.length === 0 && store.edges.length === 0) {
              lastRemoteNodeIdsRef.current = new Set();
              lastRemoteEdgeIdsRef.current = new Set();
              lastRevisionRef.current = null;
            } else {
              // Keep unsaved local work (which may include freshly generated
              // media) and re-persist it instead of hard-reloading the page.
              console.warn('[Canvas Sync] Ignoring canvas_sessions DELETE; preserving local work');
              lastRevisionRef.current = null;
              store.triggerSave?.();
            }
          },
        },
      ],
      onStatus: (subStatus) => setDbStatus(normalizeRealtimeStatus(subStatus)),
      onSubscribed: () => {
        const now = Date.now();
        if (now - lastSyncAtRef.current > 2000) {
          lastSyncAtRef.current = now;
          void syncLatestCanvasSession();
        }
      },
    });
  }, [brandProfileId, roomId, queueRemoteUpdate, syncLatestCanvasSession]);

  useEffect(() => {
    // Presence tracked before the join throws "tried to push 'presence' ... before joining".
    if (
      status === 'SUBSCRIBED' &&
      user &&
      broadcastChannelRef.current &&
      broadcastJoinedRef.current
    ) {
      broadcastChannelRef.current.track({
        user_id: user.id,
        full_name: user.user_metadata?.full_name || user.email || 'Anonymous',
        avatar_url: user.user_metadata?.avatar_url || '',
        email: user.email || '',
        selected_node_ids: [],
        color: stringToColor(user.id),
        online_at: new Date().toISOString(),
      });
    }
  }, [status, user]);

  // Inline media (base64, data URLs) never reaches the saved row, so it is gone on reload.
  // The user hears about each node once, when it starts losing media, not on every save.
  const translateUi = useUiTranslations('studio');
  const warnedStrippedNodeIdsRef = useRef<Set<string>>(new Set());
  const warnStrippedInlineMedia = useCallback(
    (nodes: StudioNode[]) => {
      const report = strippedInlineMedia(nodes);
      const fresh = report.filter((entry) => !warnedStrippedNodeIdsRef.current.has(entry.nodeId));
      warnedStrippedNodeIdsRef.current = new Set(report.map((entry) => entry.nodeId));
      if (fresh.length === 0) return;
      console.warn('[Canvas Sync] inline media left out of the saved canvas', fresh);
      toast.warning(translateUi('not_saved_in_the_library_yet_69d75871'), {
        description: fresh.map((entry) => entry.label ?? entry.nodeId).join(', '),
      });
    },
    [translateUi],
  );

  const persistCanvas = useCallback(async (skipUnchanged = false) => {
    const currentRoom = () => loadedRoomKeyRef.current === `${brandProfileId}:${roomId}`;
    if (!brandProfileId || !roomId || !currentRoom()) return false;
    if (!hasLoadedInitialDataRef.current) {
      pendingSaveRef.current = true;
      return false;
    }
    if (saveInFlightRef.current) {
      pendingSaveRef.current = true;
      return new Promise<boolean>((resolve) =>
        pendingSaveWaitersRef.current.push((saved) => resolve(saved && currentRoom())),
      );
    }

    saveInFlightRef.current = true;
    setIsSaving(true);
    try {
      const maxAttempts = 4;
      let saved:
        | {
            data: Record<string, unknown>;
            state: ReturnType<typeof useStudioStore.getState>;
            nodes: StudioNode[];
            edges: Edge[];
            defaultEdgeType: ReturnType<typeof useStudioStore.getState>['defaultEdgeType'];
            deletedNodeIds: string[];
            deletedEdgeIds: string[];
            serialized: ReturnType<typeof serializeWorkflowSnapshot>;
          }
        | undefined;

      for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        if (!currentRoom()) return false;
        const state = useStudioStore.getState();
        const currentNodes = state.nodes;
        const drawnEdgeIds = new Set(state.edges.map((edge) => edge.id));
        const currentEdges = [
          ...state.edges,
          ...refusedRemoteEdgesRef.current.filter((edge) => !drawnEdgeIds.has(edge.id)),
        ];
        const defaultEdgeType = state.defaultEdgeType;
        const deletedNodeIds = state.getDeletedNodeIds();
        const deletedEdgeIds = state.getDeletedEdgeIds();
        const serialized = serializeWorkflowSnapshot(currentNodes, currentEdges, defaultEdgeType);
        // Every UPDATE advances the revision, even a clean flush just before approving a quote.
        if (
          skipUnchanged &&
          lastRevisionRef.current !== null &&
          !deletedNodeIds.length &&
          !deletedEdgeIds.length &&
          JSON.stringify(serialized) === savedGraphRef.current
        ) {
          warnStrippedInlineMedia(currentNodes);
          return true;
        }
        const payload = {
          brand_profile_id: brandProfileId,
          room_id: roomId,
          nodes: serialized.nodes as any,
          edges: serialized.edges as any,
          deleted_node_ids: deletedNodeIds,
          deleted_edge_ids: deletedEdgeIds,
          editor_session_id: localSessionIdRef.current,
          editor_user_id: user?.id ?? null,
        };
        const expectedRevision = lastRevisionRef.current;
        const table = supabase.schema('brand_profiles' as any).from('canvas_sessions' as any);
        const result =
          expectedRevision === null
            ? await table
                .insert(payload)
                .select('updated_at, revision, editor_session_id')
                .maybeSingle()
            : await table
                .update(payload)
                .eq('brand_profile_id', brandProfileId)
                .eq('room_id', roomId)
                .eq('revision', expectedRevision)
                .select('updated_at, revision, editor_session_id')
                .maybeSingle();

        if (!currentRoom()) return false;
        if (result.error && (result.error as { code?: string }).code !== '23505') {
          console.error('[Canvas Sync] Save failed', formatDbError(result.error));
          return false;
        }
        if (result.data) {
          saved = {
            data: result.data as Record<string, unknown>,
            state,
            nodes: currentNodes,
            edges: currentEdges,
            defaultEdgeType,
            deletedNodeIds,
            deletedEdgeIds,
            serialized,
          };
          break;
        }

        // A missing UPDATE row or duplicate INSERT means another writer won the
        // revision. Reconcile that row into the store, then serialize and retry
        // against its new revision instead of overwriting it with stale state.
        await syncLatestCanvasSessionRef.current?.();
      }

      if (!saved) {
        console.warn('[Canvas Sync] Save deferred after repeated revision conflicts');
        return false;
      }

      {
        const {
          data,
          state,
          nodes: currentNodes,
          edges: currentEdges,
          defaultEdgeType,
          deletedNodeIds,
          deletedEdgeIds,
          serialized,
        } = saved;
        const resolvedTimestamp = (data as any).updated_at as string;
        const resolvedRevision = toFiniteNumber((data as any).revision);
        const resolvedEditorSessionId = ((data as any).editor_session_id ??
          localSessionIdRef.current) as string;

        lastUpdateRef.current = resolvedTimestamp;
        lastRevisionRef.current = resolvedRevision;
        savedGraphRef.current = JSON.stringify(serialized);
        warnStrippedInlineMedia(currentNodes);

        // Broadcast a base64-stripped snapshot that KEEPS signed URLs — never the
        // raw store nodes. Inlined media (base64 data URIs) would blow past
        // Realtime's max message size and close the shared socket with code 1009.
        // Keeping the signed URLs lets peers render media instantly (no re-sign
        // round-trip); base64-only nodes fall back to mergeNodes preserving local
        // media when the field is omitted.
        const broadcastSnapshot = serializeForBroadcast(
          currentNodes,
          currentEdges,
          defaultEdgeType,
        );
        const syncPayload: CanvasUpdatePayload = {
          nodes: broadcastSnapshot.nodes as any[],
          edges: broadcastSnapshot.edges as any[],
          deleted_node_ids: deletedNodeIds,
          deleted_edge_ids: deletedEdgeIds,
          updated_at: resolvedTimestamp,
          revision: resolvedRevision,
          editor_session_id: resolvedEditorSessionId,
        };

        lastRemoteNodeIdsRef.current = new Set(serialized.nodes.map((n: any) => n.id));
        lastRemoteEdgeIdsRef.current = new Set(serialized.edges.map((e: any) => e.id));

        if (broadcastChannelRef.current && status === 'SUBSCRIBED') {
          broadcastChannelRef.current.send({
            type: 'broadcast',
            event: 'canvas_updated',
            payload: syncPayload,
          });
        } else {
          pendingBroadcastPayloadRef.current = syncPayload;
        }

        state.clearDeletedIds(deletedNodeIds, deletedEdgeIds);
      }
      return true;
    } catch (err) {
      console.error('[Canvas Sync] Save error', err);
      return false;
    } finally {
      saveInFlightRef.current = false;
      setIsSaving(false);
      // Taken here, so a waiter is always settled by the save it queued behind: after the
      // follow-up when one is still owed, at once when a room switch dropped it.
      const waiters = pendingSaveWaitersRef.current.splice(0);
      const settle = (written: boolean) => {
        for (const resolve of waiters) resolve(written);
      };
      if (pendingSaveRef.current) {
        pendingSaveRef.current = false;
        const followUp = saveCanvasToDatabaseRef.current;
        if (followUp) void followUp().then(settle, () => settle(false));
        else settle(false);
      } else settle(false);
    }
  }, [brandProfileId, roomId, supabase, status, user?.id, warnStrippedInlineMedia]);

  useEffect(() => {
    saveCanvasToDatabaseRef.current = persistCanvas;
    return () => {
      saveCanvasToDatabaseRef.current = null;
    };
  }, [persistCanvas]);

  // Every mutation path in the studio converges on `saveTrigger`, and each save
  // re-serializes and rewrites the WHOLE nodes+edges document. Firing on every bump
  // meant a drag-heavy session sent one full-graph round-trip per node release; the
  // busiest canvas in production sits at revision 2900 for a graph of 264 nodes.
  //
  // The debounce belongs HERE rather than at the call sites: this is the one place all
  // ~23 of them route through, and the three that opted into `useDebouncedSave` were
  // the only ones protected. The timer lives in a ref because the coalescing window has
  // to span renders — a timer scoped to the effect would be cleared and restarted by
  // the very re-render the trigger causes, which is not a debounce.
  const saveTrigger = useStudioStore((state) => state.saveTrigger);
  const coalesceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const maxWaitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancelCoalescedSave = useCallback(() => {
    if (coalesceTimerRef.current) clearTimeout(coalesceTimerRef.current);
    if (maxWaitTimerRef.current) clearTimeout(maxWaitTimerRef.current);
    coalesceTimerRef.current = null;
    maxWaitTimerRef.current = null;
  }, []);

  const flushCoalescedSave = useCallback(() => {
    cancelCoalescedSave();
    void saveCanvasToDatabaseRef.current?.();
  }, [cancelCoalescedSave]);

  // A server-side consumer needs the saved revision, including any queued follow-up.
  const flushSaveChecked = useCallback(async () => {
    if (persistCanvas !== saveCanvasToDatabaseRef.current) return false;
    cancelCoalescedSave();
    // An edit during the write makes the acknowledged revision stale for a run or navigation.
    const trigger = useStudioStore.getState().saveTrigger;
    return (await persistCanvas(true)) && trigger === useStudioStore.getState().saveTrigger;
  }, [cancelCoalescedSave, persistCanvas]);

  const saveCanvasToDatabase = useCallback(async () => {
    await persistCanvas();
  }, [persistCanvas]);

  useEffect(() => {
    if (saveTrigger <= 0) return;
    if (coalesceTimerRef.current) clearTimeout(coalesceTimerRef.current);
    coalesceTimerRef.current = setTimeout(flushCoalescedSave, SAVE_COALESCE_MS);
    // Started by the first edit of a window and never pushed back by later ones.
    maxWaitTimerRef.current ??= setTimeout(flushCoalescedSave, SAVE_MAX_WAIT_MS);
  }, [saveTrigger, flushCoalescedSave]);

  // Unmount only — leaving the room or closing the tab is exactly when the user expects
  // their last edit to have landed, so a coalescing window in flight is flushed, never
  // dropped. The flush reads refs only, so its identity never re-runs this.
  useEffect(() => {
    return () => {
      if (coalesceTimerRef.current) flushCoalescedSave();
    };
  }, [flushCoalescedSave]);

  useEffect(() => {
    if (
      !isLoading &&
      hasLoadedInitialDataRef.current &&
      pendingSaveRef.current &&
      !saveInFlightRef.current
    ) {
      pendingSaveRef.current = false;
      void saveCanvasToDatabase();
    }
  }, [isLoading, saveCanvasToDatabase]);

  useEffect(() => {
    if (
      status !== 'SUBSCRIBED' ||
      !broadcastChannelRef.current ||
      !pendingBroadcastPayloadRef.current
    ) {
      return;
    }

    broadcastChannelRef.current.send({
      type: 'broadcast',
      event: 'canvas_updated',
      payload: pendingBroadcastPayloadRef.current,
    });
    pendingBroadcastPayloadRef.current = null;
  }, [status]);

  const lastCursorSendRef = useRef<number>(0);
  const updateCursor = useCallback(
    (x: number, y: number) => {
      if (!user || !broadcastChannelRef.current || status !== 'SUBSCRIBED') return;
      const now = Date.now();
      if (now - lastCursorSendRef.current < 50) return;
      lastCursorSendRef.current = now;

      broadcastChannelRef.current.send({
        type: 'broadcast',
        event: 'cursor',
        payload: {
          userId: user.id,
          x,
          y,
          name: user.user_metadata?.full_name || user.email || 'Anonymous',
          color: stringToColor(user.id),
        },
      });
    },
    [user, status],
  );

  const updatePresence = useCallback(
    (nodeIds: string[]) => {
      if (!user || !broadcastChannelRef.current || status !== 'SUBSCRIBED') return;
      const sortedNew = [...nodeIds].sort().join(',');
      const sortedCurrent = [...selectedNodeIds].sort().join(',');
      if (sortedNew === sortedCurrent) return;

      setSelectedNodeIds(nodeIds);
      broadcastChannelRef.current.track({
        user_id: user.id,
        full_name: user.user_metadata?.full_name || user.email || 'Anonymous',
        avatar_url: user.user_metadata?.avatar_url || '',
        email: user.email || '',
        selected_node_ids: nodeIds,
        color: stringToColor(user.id),
        online_at: new Date().toISOString(),
      });
    },
    [user, selectedNodeIds, status],
  );

  return {
    remoteCursors,
    updateCursor,
    updatePresence,
    isLoading,
    onlineUsers,
    status,
    dbStatus,
    isCollaborative,
    isSaving,
    saveCanvasToDatabase,
    flushSaveChecked,
    arrivedNodeIds,
  };
}
