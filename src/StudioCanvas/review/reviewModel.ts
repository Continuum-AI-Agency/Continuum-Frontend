import {
  createNodeData,
  PUBLISH_IMAGE_INPUT_HANDLE,
  PUBLISH_VIDEO_INPUT_HANDLE,
} from '@continuum/contracts';
import type { Edge } from '@xyflow/react';
import { liveAdTargetFor } from '@/lib/ai-studio/liveAdHandoff';
import { type OutputVersion, outputVersionsOf } from '../components/NodeShell';
import type { StudioNode } from '../types';
import { readNodeAssetRef } from '../utils/nodeAssetRef';

export type ReviewItem = OutputVersion & { nodeId: string; title: string };
const text = (value: unknown) => (typeof value === 'string' && value ? value : undefined);

export function reviewItems(nodes: StudioNode[]): ReviewItem[] {
  const items = new Map<string, ReviewItem>();
  for (const node of nodes) {
    const d: Record<string, unknown> = node.data;
    const title = text(d.label) ?? text(d.fileName) ?? '';
    const add = (item: Omit<OutputVersion, 'id'>, slot: string) => {
      if (!item.url && !item.storagePath && !(item.assetId && item.assetVersionId)) return;
      const id = JSON.stringify(
        item.assetId && item.assetVersionId
          ? [item.assetId, item.assetVersionId]
          : item.storagePath
            ? [item.kind, item.bucket, item.storagePath]
            : [node.id, slot, item.url],
      );
      const previous = items.get(id);
      if (!previous || (!previous.url && item.url))
        items.set(id, { ...item, id, nodeId: node.id, title });
    };
    const { versions } = outputVersionsOf(node.type ?? '', d);
    const ref = readNodeAssetRef(d);
    if (Array.isArray(d.generatedImages)) {
      for (const [i, v] of d.generatedImages.entries()) {
        if (!v || typeof v !== 'object') continue;
        add(
          {
            kind: 'image',
            url: text(v.url) ?? text(v.preview),
            storagePath: text(v.storagePath),
            bucket: text(v.storageBucket),
            assetId: text(v.assetId),
            assetVersionId: text(v.assetVersionId),
          },
          String(i),
        );
      }
    }
    for (const v of versions) {
      const prefix = v.kind === 'image' ? 'generatedImage' : 'generatedVideo';
      const current =
        node.type === 'omniGen'
          ? v.id === d.activeVariationId
          : v.storagePath === d[prefix + 'StoragePath'];
      add(
        {
          ...v,
          ...(current && !v.assetId
            ? { assetId: ref?.assetId, assetVersionId: ref?.versionId }
            : {}),
          url: v.url ?? (current ? (text(d[prefix + 'Url']) ?? text(d[prefix])) : undefined),
        },
        v.id,
      );
    }
    if (node.type === 'image' || node.type === 'video') {
      add(
        {
          kind: node.type,
          url: text(d[node.type]) ?? text(d.sourceUrl),
          storagePath: text(d.sourcePath),
          bucket: text(d.bucket),
          assetId: ref?.assetId,
          assetVersionId: ref?.versionId,
        },
        'source',
      );
    } else if (node.type !== 'omniGen') {
      for (const kind of ['image', 'video'] as const) {
        if (kind === 'image' && Array.isArray(d.generatedImages) && d.generatedImages.length)
          continue;
        const prefix = kind === 'image' ? 'generatedImage' : 'generatedVideo';
        const storagePath = text(d[prefix + 'StoragePath']);
        if (!storagePath && !text(d[prefix + 'Url']) && !text(d[prefix])) continue;
        if (versions.some((v) => v.storagePath === storagePath && v.kind === kind)) continue;
        add(
          {
            kind,
            url: text(d[prefix + 'Url']) ?? text(d[prefix]),
            storagePath,
            bucket: text(d[prefix + 'Bucket']),
            assetId: ref?.assetId,
            assetVersionId: ref?.versionId,
          },
          'current-' + kind,
        );
      }
    }
  }
  return [...items.values()];
}

export function reviewReference(item: ReviewItem): StudioNode {
  return {
    id: crypto.randomUUID(),
    type: item.kind,
    position: { x: 0, y: 0 },
    data: {
      assetId: item.assetId,
      assetVersionId: item.assetVersionId,
      sourcePath: item.storagePath,
      bucket: item.bucket,
      [item.kind]: item.url,
    },
  };
}

export function reviewDrafts(
  existing: StudioNode[],
  items: ReviewItem[],
  target: 'plannerDraft' | 'paidPublisher',
) {
  if (!items.length || items.some((i) => !i.assetId || !i.assetVersionId)) return null;
  const nodes: StudioNode[] = [];
  const edges: Edge[] = [];
  const x =
    existing.reduce(
      (max, n) => Math.max(max, n.position.x + (n.measured?.width ?? n.width ?? 400)),
      0,
    ) + 120;
  for (const [index, item] of items.entries()) {
    const y = index * 440;
    const source = reviewReference(item);
    source.position = { x, y };
    const config = createNodeData(target, {
      format: item.kind,
      ...(target === 'plannerDraft' ? { mode: 'create' } : {}),
    });
    const draft: StudioNode = {
      ...config,
      data: {
        ...config.data,
        format: item.kind,
        ...(target === 'paidPublisher' && items.length === 1
          ? liveAdTargetFor(existing.filter((n) => n.id === item.nodeId))
          : {}),
      },
      type: target,
      id: crypto.randomUUID(),
      position: { x: x + 480, y },
      selected: true,
    };
    nodes.push(source, draft);
    edges.push({
      id: crypto.randomUUID(),
      type: 'dataType',
      data: { dataType: item.kind, pathType: 'bezier' },
      source: source.id,
      sourceHandle: item.kind,
      target: draft.id,
      targetHandle: item.kind === 'image' ? PUBLISH_IMAGE_INPUT_HANDLE : PUBLISH_VIDEO_INPUT_HANDLE,
    });
  }
  return { nodes, edges };
}

export function reviewHref(
  location: string,
  roomId: string,
  nodeIds: string[],
  versionIds: string[],
) {
  const url = new URL(location);
  url.search = '';
  url.hash = '';
  url.searchParams.set('roomId', roomId);
  for (const id of new Set(nodeIds)) url.searchParams.append('studioSelection', id);
  for (const id of new Set(versionIds)) url.searchParams.append('reviewVersion', id);
  return url.toString();
}
