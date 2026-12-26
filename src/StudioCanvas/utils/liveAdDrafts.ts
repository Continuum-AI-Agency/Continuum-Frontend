import { type CreativeCanvasSource, validateConnection } from '@continuum/contracts';
import type { Edge } from '@xyflow/react';
import type { LiveAdBrief } from '@/lib/ai-studio/liveAdHandoff';
import { reviewItems, reviewReference } from '../review/reviewModel';
import type { StudioNode } from '../types';
import { createNodeConfig } from './createNodeConfig';

// A server run reads media by storage path. Pin the reviewed version itself,
// including an inactive version or a non-first result from a multi-image run.
export function liveSourceItem(source: CreativeCanvasSource | null, node: StudioNode | undefined) {
  if (!source || !node || node.id !== source.nodeId) return null;
  return (
    reviewItems([node]).find(
      (item) =>
        item.kind === source.kind &&
        item.assetId === source.assetId &&
        item.assetVersionId === source.versionId &&
        item.bucket &&
        item.storagePath,
    ) ?? null
  );
}

// Build the entire selection before editing the room. Only new generation nodes
// receive edges. An existing publisher can never be fed by this operation.
export function buildLiveDrafts(
  brief: LiveAdBrief,
  prompts: readonly [string, string, string],
  nodes: StudioNode[],
  edges: Edge[],
  useReference: boolean,
) {
  const source = nodes.find((n) => n.id === brief.source?.nodeId);
  const item = useReference ? liveSourceItem(brief.source, source) : null;
  if (useReference && !item) return null;
  const reference = item ? reviewReference(item) : null;
  const type = brief.kind === 'image' ? 'nanoGen' : reference ? 'omniGen' : 'videoGen';
  const x = nodes.reduce(
    (max, node) =>
      Math.max(max, node.position.x + (node.measured?.width ?? node.width ?? 420) + 120),
    0,
  );
  const y = source?.position.y ?? nodes[0]?.position.y ?? 0;
  if (reference) reference.position = { x, y };
  const drafts = prompts.map((prompt, index) => {
    const config = createNodeConfig(type);
    return {
      id: `${type}-${crypto.randomUUID()}`,
      type,
      position: { x: reference ? x + 500 : x, y: y + (index - 1) * 510 },
      selected: true,
      style: config.style,
      data: {
        ...config.data,
        ...(type === 'nanoGen' ? { positivePrompt: prompt } : { prompt }),
        ...(type === 'omniGen' ? { videoTask: 'edit' } : {}),
        ...(brief.target ? { liveAdTarget: brief.target } : {}),
      },
    } as StudioNode;
  });
  const additions: Edge[] = [];
  if (reference) {
    const allNodes = [...nodes, reference, ...drafts];
    for (const draft of drafts) {
      const edge = {
        id: `e-${crypto.randomUUID()}`,
        source: reference.id,
        sourceHandle: brief.kind,
        target: draft.id,
        targetHandle: brief.kind === 'image' ? 'ref-image' : 'ref-video',
        type: 'dataType',
        data: { dataType: brief.kind, pathType: 'bezier' },
      };
      if (!validateConnection(edge, [...edges, ...additions], allNodes).valid) return null;
      additions.push(edge);
    }
  }
  return { drafts, reference, edges: additions };
}

export function draftsStillWired(
  ids: string[],
  reference: StudioNode | null,
  nodes: StudioNode[],
  edges: Edge[],
) {
  if (reference) {
    const held = nodes.find((n) => n.id === reference.id);
    if (
      !held ||
      held.type !== reference.type ||
      ['assetId', 'assetVersionId', 'bucket', 'sourcePath'].some(
        (k) => held.data[k] !== reference.data[k],
      )
    )
      return false;
  }
  return (
    ids.length === 3 &&
    ids.every((id) => {
      const target = nodes.find((n) => n.id === id);
      const incoming = edges.filter((e) => e.target === id);
      if (!target || !['nanoGen', 'omniGen', 'videoGen'].includes(target.type ?? '')) return false;
      if (!reference) return incoming.length === 0;
      return (
        incoming.length === 1 &&
        incoming[0]?.source === reference.id &&
        incoming[0]?.sourceHandle === reference.type &&
        incoming[0]?.targetHandle === (reference.type === 'image' ? 'ref-image' : 'ref-video')
      );
    })
  );
}
