'use client';

// Keeps the room's Library context fresh and does the two writes that context enables.
//
// READ: one media.canvas_library_context call for every asset + pinned version the room
// holds, re-run when the set of pointers changes, when the Library changes a row we hold
// (Realtime on the brand's media.assets — head version and review decision live there —
// and media.comments), and when the tab regains focus.
//
// WRITES, both idempotent:
// - the review decision a node has SEEN (`libraryAckReviewStatus`) is stamped the first
//   time the node meets its asset, so a later decision reads as a change, not as news;
// - an output registered while the room is open gets its lineage re-pointed at the exact
//   versions its inputs pinned (media.record_canvas_lineage), whichever path registered it
//   (the Backend generator, register-canvas, an action). Outputs that were already there
//   when the room loaded are left alone: their wiring may have changed since they ran.

import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useUiErrorMessage } from '@/i18n/errors';
import { subscribeToRowBroadcasts } from '@/lib/supabase/realtime';
import { useStudioStore } from '../stores/useStudioStore';
import {
  fetchCanvasLibraryContext,
  recordCanvasLineage,
  useLibraryContextStore,
} from './libraryContextStore';
import { libraryNodeRef, pinnedUpstreamSources } from './libraryNodeRef';

const REFRESH_DEBOUNCE_MS = 300;

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.length > 0 ? value : null;

export function LibraryContextSync() {
  const uiErrorText = useUiErrorMessage();

  const brandId = useStudioStore((state) => state.brandId) ?? null;
  const roomId = useStudioStore((state) => state.activeRoomId) ?? null;
  const nodes = useStudioStore((state) => state.nodes);
  const edges = useStudioStore((state) => state.edges);
  const assets = useLibraryContextStore((state) => state.assets);

  const pointers = useMemo(() => {
    const assetIds = new Set<string>();
    const versionIds = new Set<string>();
    for (const node of nodes) {
      const ref = libraryNodeRef(node.data);
      if (!ref) continue;
      assetIds.add(ref.assetId);
      if (ref.versionId) versionIds.add(ref.versionId);
    }
    return { assetIds: [...assetIds].sort(), versionIds: [...versionIds].sort() };
  }, [nodes]);
  const pointerKey = `${pointers.assetIds.join(',')}|${pointers.versionIds.join(',')}`;
  const pointersRef = useRef(pointers);
  pointersRef.current = pointers;

  const refresh = useCallback(async () => {
    const current = pointersRef.current;
    if (!brandId || current.assetIds.length === 0) return;
    try {
      const context = await fetchCanvasLibraryContext(
        brandId,
        current.assetIds,
        current.versionIds,
      );
      useLibraryContextStore.getState().apply(brandId, context);
    } catch (error) {
      useLibraryContextStore
        .getState()
        .fail(error instanceof Error ? error.message : 'Could not read the Library');
    }
  }, [brandId]);

  useEffect(() => {
    useLibraryContextStore.getState().reset(brandId);
  }, [brandId]);

  useEffect(() => {
    if (!brandId || pointerKey === '|') return;
    const timer = setTimeout(() => void refresh(), REFRESH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [brandId, pointerKey, refresh]);

  useEffect(() => {
    if (!brandId) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = (assetId: unknown) => {
      if (typeof assetId !== 'string' || !pointersRef.current.assetIds.includes(assetId)) return;
      clearTimeout(timer);
      timer = setTimeout(() => void refresh(), REFRESH_DEBOUNCE_MS);
    };
    const stopAssets = subscribeToRowBroadcasts({
      topic: `assets:${brandId}`,
      bindings: [{ event: 'UPDATE', onRow: (row) => schedule(row.id) }],
    });
    const stopComments = subscribeToRowBroadcasts({
      topic: `comments:${brandId}`,
      bindings: [{ event: '*', onRow: (row) => schedule(row.asset_id) }],
    });
    const onFocus = () => void refresh();
    window.addEventListener('focus', onFocus);
    return () => {
      clearTimeout(timer);
      stopAssets();
      stopComments();
      window.removeEventListener('focus', onFocus);
    };
  }, [brandId, refresh]);

  // First sight of a node's asset: remember the decision it was linked under.
  //
  // One store write for the whole pass, and never a save of its own. These nodes mostly
  // arrive from someone else (an agent build, a peer); asking for a save here made every
  // remote revision answer with a local one, which then raced the writer's next revision
  // on the CAS. The stamp rides the next save the user's own edits cause.
  useEffect(() => {
    const store = useStudioStore.getState();
    let stamped = false;
    const next = store.nodes.map((node) => {
      const ref = libraryNodeRef(node.data);
      const asset = ref ? assets[ref.assetId] : undefined;
      if (!asset || text((node.data as Record<string, unknown>).libraryAckReviewStatus)) {
        return node;
      }
      stamped = true;
      return { ...node, data: { ...node.data, libraryAckReviewStatus: asset.reviewStatus } };
    });
    if (stamped) store.setNodes(next);
  }, [assets, nodes]);

  // Output version each node held when first seen; only a CHANGE is a fresh registration.
  const seenOutputs = useRef(new Map<string, string | null>());
  const recorded = useRef(new Set<string>());
  useEffect(() => {
    if (!brandId) return;
    for (const node of nodes) {
      const data = node.data as Record<string, unknown>;
      const versionId = text(data.renderOutputAssetVersionId);
      if (!seenOutputs.current.has(node.id)) {
        seenOutputs.current.set(node.id, versionId);
        continue;
      }
      if (!versionId || seenOutputs.current.get(node.id) === versionId) continue;
      if (data.libraryLineagePinnedFor === versionId || recorded.current.has(versionId)) continue;
      const sources = pinnedUpstreamSources(nodes, edges, node.id);
      if (sources.length === 0) continue;
      recorded.current.add(versionId);
      recordCanvasLineage({
        p_brand_id: brandId,
        p_derived_version_id: versionId,
        p_operation: 'canvas_generation',
        p_sources: sources,
        p_parameters: { roomId, nodeId: node.id },
      })
        // Bookkeeping only (the lineage row is already written): it rides the next save
        // rather than forcing one, for the same reason as the stamp above.
        .then(() => {
          useStudioStore
            .getState()
            .updateNodeData(node.id, { libraryLineagePinnedFor: versionId });
        })
        .catch((error: unknown) => {
          console.warn('[canvas-library] pinned lineage not recorded', {
            nodeId: node.id,
            error: uiErrorText(error),
          });
        });
    }
  }, [brandId, roomId, nodes, edges, uiErrorText]);

  return null;
}
