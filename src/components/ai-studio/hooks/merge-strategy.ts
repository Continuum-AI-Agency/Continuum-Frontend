import type { Edge } from '@xyflow/react';
import type { StudioNode } from '@/StudioCanvas/types';

const runtimeDataKeys = [
  'isExecuting',
  'runPhase',
  'runCost',
  'isComplete',
  'error',
  'executionTime',
  'generatedImage',
  'generatedVideo',
] as const;

const richInputDataKeys = [
  'image',
  'video',
  'audio',
  'documents',
  'inputs',
  'frameList',
  'fileName',
  'sourcePath',
  'sourceUrl',
  // Durable media pointers + signed URLs. Remote (broadcast) keeps signed URLs so
  // they propagate via the base spread; these fallbacks preserve a peer's local
  // value only when a remote update omits the field (e.g. a base64-only node).
  'bucket',
  'generatedImageUrl',
  'generatedImageStoragePath',
  'generatedImageBucket',
  'generatedVideoUrl',
  'generatedVideoStoragePath',
  'generatedVideoBucket',
] as const;

// `value` is the Text Block's prompt field — the same class of user-authored text
// as the generator prompts, and it was missing here, so a snapshot that arrived
// without it silently emptied the box the user was writing in.
const richTextDataKeys = ['positivePrompt', 'prompt', 'negativePrompt', 'value'] as const;

const localOnlyDataKeys = ['isToolbarVisible'] as const;

// LibraryContextSync stamps these locally and lets them ride the next save, so a row
// written meanwhile (an agent, a peer) arrives without them. Dropping them made the node a
// new object on every merge, and the sync then re-stamped it: every Library node rendered
// twice per remote revision.
const libraryStampDataKeys = ['libraryAckReviewStatus', 'libraryLineagePinnedFor'] as const;

const isRemoteValueEffectivelyMissing = (
  key: (typeof richInputDataKeys)[number],
  value: unknown,
) => {
  if (value === undefined || value === null) return true;
  if (typeof value === 'string') return value.trim().length === 0;
  if (Array.isArray(value)) {
    if (value.length === 0) return true;
    if (key === 'documents') {
      return value.every((entry) => {
        if (!entry || typeof entry !== 'object') return true;
        const content = (entry as Record<string, unknown>).content;
        return typeof content !== 'string' || content.trim().length === 0;
      });
    }
    if (key === 'inputs' || key === 'frameList') {
      return value.every((entry) => {
        if (!entry || typeof entry !== 'object') return true;
        const src = (entry as Record<string, unknown>).src;
        return typeof src !== 'string' || src.trim().length === 0;
      });
    }
  }

  return false;
};

const isRemoteRuntimeValueMissing = (value: unknown) => {
  if (value === undefined || value === null) return true;
  if (typeof value === 'string') return value.trim().length === 0;
  return false;
};

const isRemoteTextValueMissing = (value: unknown) => {
  if (value === undefined || value === null) return true;
  if (typeof value !== 'string') return false;
  return value.trim().length === 0;
};

const mergeExecutionFlags = (
  localData: Record<string, unknown>,
  mergedData: Record<string, unknown>,
) => {
  const localIsExecuting = localData.isExecuting === true;
  const localIsComplete = localData.isComplete === true;
  const remoteIsExecuting = mergedData.isExecuting === true;
  const remoteIsComplete = mergedData.isComplete === true;
  const remoteHasIsExecuting = typeof mergedData.isExecuting === 'boolean';
  const remoteHasIsComplete = typeof mergedData.isComplete === 'boolean';

  if (remoteIsComplete) {
    mergedData.isComplete = true;
    mergedData.isExecuting = false;
    return;
  }

  if (localIsExecuting && remoteHasIsExecuting && !remoteIsExecuting) {
    mergedData.isExecuting = true;
  }

  if (localIsComplete && remoteHasIsComplete && !remoteIsComplete && !remoteIsExecuting) {
    mergedData.isComplete = true;
  }
};

// Rows arrive as parsed JSON, so an untouched node is a new object with the same values.
// Handing that to React Flow as-is re-renders every node on every agent write; comparing
// values first keeps the canvas's own object for anything the write did not change.
function jsonEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  // A key set to undefined and a missing key say the same thing once persisted.
  const aRecord = a as Record<string, unknown>;
  const bRecord = b as Record<string, unknown>;
  return recordsEqual(aRecord, bRecord);
}

/** Compares without allocating a key set: b's keys missing from a must hold undefined. */
function recordsEqual(
  a: Record<string, unknown>,
  b: Record<string, unknown>,
  skip?: ReadonlySet<string>,
): boolean {
  for (const key in a) {
    if (skip?.has(key)) continue;
    if (!jsonEqual(a[key], b[key])) return false;
  }
  for (const key in b) {
    if (skip?.has(key) || key in a) continue;
    if (b[key] !== undefined) return false;
  }
  return true;
}

// `measured` and friends are React Flow's own bookkeeping on the local copy; a remote row
// never carries them, so they must not make an unchanged node look changed.
const LOCAL_ONLY_NODE_FIELDS = new Set(['measured', 'internals', 'resizing']);

function sameNode(local: StudioNode, next: StudioNode): boolean {
  const localRecord = local as unknown as Record<string, unknown>;
  const nextRecord = next as unknown as Record<string, unknown>;
  return recordsEqual(localRecord, nextRecord, LOCAL_ONLY_NODE_FIELDS);
}

export function mergeNodes(
  local: StudioNode[],
  remote: StudioNode[],
  remoteDeletedIds: string[],
  prevRemoteIds: Set<string> = new Set(),
): StudioNode[] {
  const localFiltered = local.filter((n) => !remoteDeletedIds.includes(n.id));

  const remoteMap = new Map(remote.map((n) => [n.id, n]));
  const localMap = new Map(localFiltered.map((n) => [n.id, n]));

  const merged = new Map<string, StudioNode>();

  // 1. All remote nodes are authoritative
  for (const remoteNode of remote) {
    const localNode = localMap.get(remoteNode.id);

    const mergedData: Record<string, unknown> = { ...remoteNode.data };
    if (localNode) {
      const localData = localNode.data as Record<string, unknown>;

      localOnlyDataKeys.forEach((key) => {
        const localValue = localData[key];
        if (localValue !== undefined) {
          mergedData[key] = localValue;
        }
      });

      [...runtimeDataKeys, ...libraryStampDataKeys].forEach((key) => {
        const localValue = localData[key];
        if (localValue === undefined) return;
        const remoteValue = mergedData[key];
        if (isRemoteRuntimeValueMissing(remoteValue)) {
          mergedData[key] = localValue;
        }
      });

      richInputDataKeys.forEach((key) => {
        const localValue = localData[key];
        if (localValue === undefined) return;
        const remoteValue = mergedData[key];
        if (isRemoteValueEffectivelyMissing(key, remoteValue)) {
          mergedData[key] = localValue;
        }
      });

      richTextDataKeys.forEach((key) => {
        const localValue = localData[key];
        if (typeof localValue !== 'string' || localValue.trim().length === 0) return;
        const remoteValue = mergedData[key];
        if (isRemoteTextValueMissing(remoteValue)) {
          mergedData[key] = localValue;
        }
      });

      mergeExecutionFlags(localData, mergedData);
    }

    const next = {
      ...remoteNode,
      // A node the person is dragging stays under their pointer; the rest of the write lands.
      ...(localNode?.dragging ? { position: localNode.position } : {}),
      selected: localNode?.selected,
      dragging: localNode?.dragging,
      data: mergedData as StudioNode['data'],
    } as StudioNode;
    merged.set(remoteNode.id, localNode && sameNode(localNode, next) ? localNode : next);
  }

  // 2. Handle local nodes that are not in the remote update
  for (const localNode of localFiltered) {
    if (!remoteMap.has(localNode.id)) {
      // If the node WAS in the previous remote state but is now missing,
      // it means it was deleted remotely. Don't resurrect it.
      if (prevRemoteIds.has(localNode.id)) {
        continue;
      }

      // Otherwise, it's a new local-only addition. Keep it.
      merged.set(localNode.id, localNode);
    }
  }

  return Array.from(merged.values());
}

export function mergeEdges(
  local: Edge[],
  remote: Edge[],
  remoteDeletedIds: string[],
  prevRemoteIds: Set<string> = new Set(),
): Edge[] {
  const localFiltered = local.filter((e) => !remoteDeletedIds.includes(e.id));

  const remoteMap = new Map(remote.map((e) => [e.id, e]));
  const localMap = new Map(localFiltered.map((e) => [e.id, e]));

  const merged = new Map<string, Edge>();

  for (const remoteEdge of remote) {
    const localEdge = localMap.get(remoteEdge.id);
    const next = { ...remoteEdge, selected: localEdge?.selected };
    merged.set(remoteEdge.id, localEdge && jsonEqual(localEdge, next) ? localEdge : next);
  }

  for (const localEdge of localFiltered) {
    if (!remoteMap.has(localEdge.id)) {
      if (prevRemoteIds.has(localEdge.id)) {
        continue;
      }
      merged.set(localEdge.id, localEdge);
    }
  }

  return Array.from(merged.values());
}
