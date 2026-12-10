// Reads a lipSync node's wiring into an ElevenLabs lip-sync request.
//
// Faces are the images wired into `faces` and lines the audio wired into `lines`, both in
// WIRING ORDER (edge array order, the same order every other multi-input port reads). Line i
// is spoken by face `turnSpeakers[i]`; a line with no choice alternates A, B, A, B — the shape
// of almost every two-person dialogue. Each input travels as the lightest thing that names it:
// a Library asset id, else a public https URL, else the bytes the canvas already holds.
import {
  type ElevenLabsLipSyncRequest,
  type ElevenLabsMediaInput,
  LIP_SYNC_FACES_HANDLE,
  LIP_SYNC_LINES_HANDLE,
  variationIndexFromHandle,
} from '@continuum/contracts';
import type { Edge } from '@xyflow/react';
import type { NodeOutput } from '../types/execution';
import { parseDataUrl } from './dataUrl';
import { readNodeAssetRef } from './nodeAssetRef';

export const SPEAKER_LABELS = ['A', 'B', 'C', 'D'] as const;

interface NodeLike {
  id: string;
  type?: string;
  data: unknown;
}

const isHttps = (value: unknown): value is string =>
  typeof value === 'string' && value.startsWith('https://');

function mediaFrom(
  sourceNode: NodeLike | undefined,
  output: NodeOutput | undefined,
  kind: 'image' | 'audio',
  sourceHandle?: string | null,
): ElevenLabsMediaInput | null {
  if (!sourceNode) return null;
  const data = (sourceNode.data ?? {}) as Record<string, unknown>;
  if (kind === 'image') {
    const item = output?.type === 'image' ? output : output?.type === 'images'
      ? (output.items[variationIndexFromHandle(sourceHandle)] ?? output.items[0]) : undefined;
    if (item?.assetId) return { assetId: item.assetId };
    if (isHttps(item?.url)) return { url: item.url };
    if (item?.base64) return { base64: item.base64, mimeType: item.mimeType };
  }

  const ref = readNodeAssetRef(data);
  if (ref?.assetId) return { assetId: ref.assetId };

  for (const value of kind === 'image'
    ? [data.image, data.imageUrl]
    : [data.audio, data.sourceUrl]) {
    const parsed = parseDataUrl(typeof value === 'string' ? value : undefined);
    if (parsed?.base64) return { base64: parsed.base64, mimeType: parsed.mimeType };
    if (isHttps(value)) return { url: value };
  }
  return null;
}

export type LipSyncBuild =
  | { ok: true; request: ElevenLabsLipSyncRequest }
  | {
      ok: false;
      reason: 'no_faces' | 'no_lines' | 'face_missing' | 'line_missing';
      index?: number;
    };

export function speakerForLine(turnSpeakers: unknown, line: number, faces: number): number {
  const chosen = Array.isArray(turnSpeakers) ? turnSpeakers[line] : undefined;
  return typeof chosen === 'number' && chosen >= 0 && chosen < faces ? chosen : line % faces;
}

export function buildLipSyncRequest(params: {
  brandId: string;
  node: NodeLike;
  edges: Edge[];
  nodeById: Map<string, NodeLike>;
  resolvedOutputs: Map<string, NodeOutput>;
}): LipSyncBuild {
  const incoming = params.edges.filter((e) => e.target === params.node.id);
  const faceEdges = incoming.filter((e) => e.targetHandle === LIP_SYNC_FACES_HANDLE);
  const lineEdges = incoming.filter((e) => e.targetHandle === LIP_SYNC_LINES_HANDLE);
  if (faceEdges.length === 0) return { ok: false, reason: 'no_faces' };
  if (lineEdges.length === 0) return { ok: false, reason: 'no_lines' };

  const speakers: ElevenLabsLipSyncRequest['speakers'] = [];
  for (const [index, edge] of faceEdges.entries()) {
    const image = mediaFrom(
      params.nodeById.get(edge.source),
      params.resolvedOutputs.get(edge.source),
      'image',
      edge.sourceHandle,
    );
    if (!image) return { ok: false, reason: 'face_missing', index };
    speakers.push({ id: SPEAKER_LABELS[index] ?? String(index), image });
  }

  const data = (params.node.data ?? {}) as Record<string, unknown>;
  const turns: ElevenLabsLipSyncRequest['turns'] = [];
  for (const [index, edge] of lineEdges.entries()) {
    const audio = mediaFrom(params.nodeById.get(edge.source), undefined, 'audio');
    if (!audio) return { ok: false, reason: 'line_missing', index };
    turns.push({
      speakerId: speakers[speakerForLine(data.turnSpeakers, index, speakers.length)].id,
      audio,
    });
  }

  return {
    ok: true,
    request: {
      brandId: params.brandId,
      speakers,
      turns,
      model: data.model === 'creatify-aurora' ? 'creatify-aurora' : 'creatify-aurora-2',
      resolution:
        data.resolution === '480p' || data.resolution === '1080p' ? data.resolution : '720p',
    },
  };
}
