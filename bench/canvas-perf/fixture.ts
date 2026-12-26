/**
 * A 1,000-node canvas shaped like the largest production canvas (650 nodes: 323 string + 317
 * nanoGen copy-pasted pairs, 5 image, 5 videoGen, 824 edges, read 2026-12-06), scaled by
 * 1000/650. Node and edge keys, data keys, handles and per-node sizes (string ≈1.3 KB,
 * nanoGen ≈0.8 KB) follow that canvas; the text is generated, never copied.
 *
 * Deterministic: the same arrays on every call, so base and head bench the same graph.
 */
import type { Edge } from '@xyflow/react';
import type { StudioNode } from '../../src/StudioCanvas/types';

export const PAIRS = 488;
const STRINGS = 497;
const IMAGES = 8;
const VIDEOS = 7;
const NEGATIVE_EDGES = 285;
const PAIR_SPACING_Y = 373;

const words = 'warm studio light product hero shot soft shadow muted palette close detail texture brand lockup'.split(' ');

function prompt(seed: number): string {
  let text = '';
  for (let i = 0; text.length < 1200; i++) text += `${words[(seed * 7 + i * 3) % words.length]} `;
  return text.trim();
}

function stringNode(i: number): StudioNode {
  return {
    id: `string-${i}`,
    type: 'string',
    position: { x: -900, y: 120 + i * PAIR_SPACING_Y },
    width: 320,
    height: 300,
    style: { width: 320 },
    data: { label: `Prompt ${i + 1}`, promptMode: 'literal', value: prompt(i) },
  } as unknown as StudioNode;
}

function nanoGenNode(i: number): StudioNode {
  return {
    id: `nano-${i}`,
    type: 'nanoGen',
    position: { x: 0, y: 120 + i * PAIR_SPACING_Y },
    width: 320,
    height: 340,
    style: { width: 320 },
    data: {
      model: i % 3 === 0 ? 'nano-banana-2' : 'nano-banana-2-lite',
      aspectRatio: i % 4 === 0 ? '1:1' : '4:5',
      imageSize: '1K',
      positivePrompt: '',
      negativePrompt: '',
      awaitingInput: false,
      generatedImageBucket: 'studio-outputs',
      generatedImageStoragePath: `bench/canvas-perf/nano-${i}.png`,
      generationSignature: `sig2:${(i * 2654435761).toString(16)}`,
      assetId: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
      assetVersionId: `00000000-0000-4000-9000-${String(i).padStart(12, '0')}`,
      renderOutputAssetId: `00000000-0000-4000-a000-${String(i).padStart(12, '0')}`,
      renderOutputAssetVersionId: `00000000-0000-4000-b000-${String(i).padStart(12, '0')}`,
      libraryAckReviewStatus: 'approved',
    },
  } as unknown as StudioNode;
}

function imageNode(i: number): StudioNode {
  return {
    id: `image-${i}`,
    type: 'image',
    position: { x: -1800, y: 120 + i * 4000 },
    width: 320,
    height: 320,
    style: { width: 320 },
    data: {
      label: `Reference ${i + 1}`,
      image: `https://example.invalid/bench/ref-${i}.jpg`,
      bucket: 'library',
      sourcePath: `bench/canvas-perf/ref-${i}.jpg`,
      fileName: `ref-${i}.jpg`,
      aspectRatio: '4:5',
      assetId: `00000000-0000-4000-c000-${String(i).padStart(12, '0')}`,
      assetVersionId: `00000000-0000-4000-d000-${String(i).padStart(12, '0')}`,
      referenceType: 'image',
      referenceStatus: 'ready',
      libraryAckReviewStatus: 'approved',
    },
  } as unknown as StudioNode;
}

function videoGenNode(i: number): StudioNode {
  return {
    id: `video-${i}`,
    type: 'videoGen',
    position: { x: 900, y: 120 + (PAIRS + i) * PAIR_SPACING_Y },
    width: 320,
    height: 360,
    style: { width: 320 },
    data: {
      model: 'veo-3.1-fast',
      aspectRatio: '9:16',
      durationSeconds: 8,
      enhancePrompt: true,
      prompt: '',
      negativePrompt: '',
      awaitingInput: false,
      referenceMode: 'none',
    },
  } as unknown as StudioNode;
}

function edge(id: string, source: string, sourceHandle: string, target: string, targetHandle: string): Edge {
  return {
    id,
    source,
    sourceHandle,
    target,
    targetHandle,
    type: 'dataType',
    className: 'studio-edge studio-edge--connected',
    data: { dataType: sourceHandle === 'image' ? 'image' : 'text', pathType: 'bezier' },
  };
}

export function buildCanvas(): { nodes: StudioNode[]; edges: Edge[] } {
  const nodes: StudioNode[] = [];
  const edges: Edge[] = [];
  for (let i = 0; i < STRINGS; i++) nodes.push(stringNode(i));
  for (let i = 0; i < PAIRS; i++) nodes.push(nanoGenNode(i));
  for (let i = 0; i < IMAGES; i++) nodes.push(imageNode(i));
  for (let i = 0; i < VIDEOS; i++) nodes.push(videoGenNode(i));

  for (let i = 0; i < PAIRS; i++) {
    edges.push(edge(`e-prompt-${i}`, `string-${i}`, 'text', `nano-${i}`, 'prompt'));
    edges.push(edge(`e-ref-${i}`, `image-${i % IMAGES}`, 'image', `nano-${i}`, 'ref-image'));
  }
  for (let i = 0; i < NEGATIVE_EDGES; i++) {
    edges.push(edge(`e-neg-${i}`, `string-${i + 1}`, 'text', `nano-${i}`, 'negative'));
  }
  for (let i = 0; i < VIDEOS; i++) {
    edges.push(edge(`e-video-${i}`, `string-${PAIRS + i}`, 'text', `video-${i}`, 'prompt-in'));
  }
  return { nodes, edges };
}
