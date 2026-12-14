// Open in Canvas: the Library hands one asset to the Studio Canvas as a ready-to-run graph.
// The Backend route (LIBRARY_API.openInCanvas) builds and writes the graph, the Frontend
// button picks the template, the canvas drop reads the same pick of what a Library asset
// draws as — so every piece here is pure and shared, never copied.
//
// The node shapes are NOT invented: they mirror what the canvas already persists and
// executes (StudioCanvas seed builders, executeWorkflow handle resolution). A reference
// node carries DURABLE storage coordinates (bucket + sourcePath) and no signed URL — the
// canvas re-signs on load and inlines the bytes at run time, so the seed never rots the way
// a stored signed URL would.

import { z } from 'zod';
import type { BrandBookPieceKind } from '../ai-studio/brand-enforcement';
import { snapNodeDimensionsToAspectRatio } from '../ai-studio/node-sizing';
import {
  type CanvasLibraryContext,
  type CanvasLibraryNodeType,
  type CanvasLibrarySource,
  type CanvasLibraryVersionContext,
  canvasLibrarySource,
} from './library-reference';

// ─── Presets the Library's Brand quick look and Smart resize share with the canvas ─────

export const QUICK_LOOK_BASE_PROMPT =
  'Edit the provided reference image so it aligns with our brand identity. ' +
  'Keep the original subject, composition, and intent recognizable; change only what is needed to match the brand.';

export type ResizePlatform = 'Instagram' | 'X (Twitter)';

export type ResizePreset = {
  id: string;
  label: string;
  platform: ResizePlatform;
  /** Display ratio, e.g. "1.91:1". */
  ratio: string;
  /** Model-supported integer ratio sent on the wire, e.g. "16:9". */
  apiAspectRatio: string;
  /** File name suffix, e.g. "1x1" -> photo-1x1.png. */
  fileSuffix: string;
};

export const RESIZE_PRESETS: readonly ResizePreset[] = [
  {
    id: 'ig-feed-square',
    label: 'Feed square',
    platform: 'Instagram',
    ratio: '1:1',
    apiAspectRatio: '1:1',
    fileSuffix: '1x1',
  },
  {
    id: 'ig-feed-portrait',
    label: 'Feed portrait',
    platform: 'Instagram',
    ratio: '4:5',
    apiAspectRatio: '4:5',
    fileSuffix: '4x5',
  },
  {
    id: 'ig-feed-landscape',
    label: 'Feed landscape',
    platform: 'Instagram',
    ratio: '1.91:1',
    apiAspectRatio: '16:9',
    fileSuffix: '191x100',
  },
  {
    id: 'ig-story-reel',
    label: 'Story / Reel',
    platform: 'Instagram',
    ratio: '9:16',
    apiAspectRatio: '9:16',
    fileSuffix: '9x16',
  },
  {
    id: 'x-in-stream',
    label: 'In-stream',
    platform: 'X (Twitter)',
    ratio: '16:9',
    apiAspectRatio: '16:9',
    fileSuffix: '16x9',
  },
];

// ─── Template graphs ────────────────────────────────────────────────────────────────

export const LIBRARY_CANVAS_TEMPLATES = ['brand-align', 'resize-pack', 'blank'] as const;
export type LibraryCanvasTemplate = (typeof LIBRARY_CANVAS_TEMPLATES)[number];

// The canvas's own default for a generation node that has no explicit selection is
// the whole brand book; the seed states it rather than relying on the implicit
// default, so what the user sees on the node chip is what the Backend enforces.
export const DEFAULT_SEED_BRAND_PIECES: readonly BrandBookPieceKind[] = ['full'];

const GEN_MODEL = 'nano-banana-2';
const GEN_IMAGE_SIZE = '1K';
const REFERENCE_NODE_SIZE = 208;
const AUDIO_NODE_HEIGHT = 100;
const GEN_MIN_WIDTH = 260;
const GEN_MIN_HEIGHT = 180;
const GEN_TARGET_EDGE = 400;
const GEN_COLUMN_X = 620;
const GEN_ROW_GAP = 60;
const ORIGIN = { x: 120, y: 160 } as const;

export type LibrarySeedAsset = {
  id: string;
  /** The node the canvas draws this asset as (`canvasLibrarySource(...).nodeType`). */
  kind: CanvasLibraryNodeType;
  /** Coordinates of the file the node SHOWS: the original, or its Library rendition. */
  bucket: string;
  storagePath: string;
  fileName: string;
  /** `media.assets.head_version_id`, when the row has one. Pins the reference. */
  headVersionId?: string | null;
  /** Set when the node shows a rendition (a PSD's preview_image, an MKV's proxy). */
  renditionRole?: string | null;
  /** MIME of the shown file; tells a document node pdf from txt. */
  mimeType?: string;
};

export type CanvasTemplateNode = {
  id: string;
  type: CanvasLibraryNodeType | 'nanoGen';
  position: { x: number; y: number };
  data: Record<string, unknown>;
  style: { width: number; height: number };
};

export type CanvasTemplateEdge = {
  id: string;
  source: string;
  sourceHandle: string;
  target: string;
  targetHandle: string;
  type: 'dataType';
  data: { dataType: 'image'; pathType: 'bezier' };
};

export type CanvasTemplateGraph = {
  nodes: CanvasTemplateNode[];
  edges: CanvasTemplateEdge[];
};

export type BuildTemplateInput = {
  template: LibraryCanvasTemplate;
  asset: LibrarySeedAsset;
  /** Stable token distinguishing this seeding from an earlier one of the same asset. */
  seedId: string;
  brandPieces?: readonly BrandBookPieceKind[];
  /** Defaults to every RESIZE_PRESETS entry; narrowed by the caller for a subset pack. */
  presets?: readonly ResizePreset[];
};

// A generation node sized to its own aspect ratio, so the canvas reads as the pack it
// produces rather than a column of identical squares. This used to be a hand-rolled
// clone of snapNodeDimensionsToAspectRatio and would have drifted from the canvas the
// first time either changed; only the envelope is local now — a library pack is drawn
// larger than a bare node, and the shape comes from the one shared helper.
function genNodeSize(aspectRatio: string): { width: number; height: number } {
  return snapNodeDimensionsToAspectRatio({
    aspectRatio,
    currentWidth: GEN_TARGET_EDGE,
    currentHeight: GEN_TARGET_EDGE,
    minWidth: GEN_MIN_WIDTH,
    minHeight: GEN_MIN_HEIGHT,
    fallbackWidth: GEN_TARGET_EDGE,
  });
}

export function referenceNodeId(seedId: string): string {
  return `library-${seedId}-ref`;
}

export function genNodeId(seedId: string, suffix: string): string {
  return `library-${seedId}-gen-${suffix}`;
}

// Durable-only: no `image` / `sourceUrl`. The canvas re-signs from bucket+sourcePath
// on load (resignCanvasNodes) and inlines the bytes at run (rehydrateWorkflowMedia).
// `libraryAssetId` is the breadcrumb the round-trip reads back.
//
// `assetId`/`assetVersionId` carry the SAME pointer under the names every canvas
// reader uses (drag-from-Library writes these). Seeding only `libraryAssetId` is what
// made Remove Background say "save this to the Library first" about an asset that had
// come straight out of it, and greyed out the node's Reformat button with it.
//
// A document node reads `documents[]`, so its pointer and coordinates live on the entry.
function buildReferenceNode(asset: LibrarySeedAsset, seedId: string): CanvasTemplateNode {
  const version = asset.headVersionId ? { assetVersionId: asset.headVersionId } : {};
  const node = { id: referenceNodeId(seedId), type: asset.kind, position: { ...ORIGIN } };
  if (asset.kind === 'document') {
    const isPdf =
      asset.mimeType === 'application/pdf' || asset.fileName.toLowerCase().endsWith('.pdf');
    return {
      ...node,
      data: {
        libraryAssetId: asset.id,
        documents: [
          {
            name: asset.fileName,
            type: isPdf ? 'pdf' : 'txt',
            bucket: asset.bucket,
            storagePath: asset.storagePath,
            assetId: asset.id,
            ...version,
          },
        ],
      },
      style: { width: REFERENCE_NODE_SIZE, height: REFERENCE_NODE_SIZE },
    };
  }
  return {
    ...node,
    data: {
      fileName: asset.fileName,
      bucket: asset.bucket,
      sourcePath: asset.storagePath,
      libraryAssetId: asset.id,
      assetId: asset.id,
      ...version,
      ...(asset.renditionRole ? { renditionRole: asset.renditionRole } : {}),
      ...(asset.kind === 'image' ? { referenceType: 'default' } : {}),
    },
    style: {
      width: REFERENCE_NODE_SIZE,
      height: asset.kind === 'audio' ? AUDIO_NODE_HEIGHT : REFERENCE_NODE_SIZE,
    },
  };
}

// `sourceAssetId` on the generation node is what makes the round-trip work: the
// register-canvas route reads it back off the persisted graph and stamps it into the
// new asset's origin_ref, so a canvas output stays traceable to the Library asset it
// came from even after the node is deleted.
function buildGenNode(params: {
  id: string;
  prompt: string;
  aspectRatio: string;
  brandPieces: readonly BrandBookPieceKind[];
  sourceAssetId: string;
  position: { x: number; y: number };
}): CanvasTemplateNode {
  return {
    id: params.id,
    type: 'nanoGen',
    position: params.position,
    data: {
      model: GEN_MODEL,
      imageSize: GEN_IMAGE_SIZE,
      positivePrompt: params.prompt,
      aspectRatio: params.aspectRatio,
      brandBookPieces: [...params.brandPieces],
      maxReferenceImages: 1,
      sourceAssetId: params.sourceAssetId,
    },
    style: genNodeSize(params.aspectRatio),
  };
}

function buildReferenceEdge(sourceId: string, targetId: string): CanvasTemplateEdge {
  return {
    id: `e-${sourceId}-${targetId}-ref`,
    source: sourceId,
    sourceHandle: 'image',
    target: targetId,
    targetHandle: 'ref-image',
    type: 'dataType',
    data: { dataType: 'image', pathType: 'bezier' },
  };
}

export function resizePresetPrompt(preset: ResizePreset): string {
  return (
    `Reframe the reference image for a ${preset.platform} ${preset.label.toLowerCase()} placement ` +
    `at a ${preset.ratio} aspect ratio. Keep the subject, product, and brand marks fully in frame ` +
    'and uncropped; extend or recompose the background as needed rather than stretching the image.'
  );
}

// Only an image node can drive a generation node; video, audio and documents land as a
// reference the user can wire in themselves.
export function templateSupportsAsset(
  template: LibraryCanvasTemplate,
  kind: LibrarySeedAsset['kind'],
): boolean {
  if (template === 'blank') return true;
  return kind === 'image';
}

export function buildLibraryCanvasTemplate(input: BuildTemplateInput): CanvasTemplateGraph {
  const { template, asset, seedId } = input;
  if (!templateSupportsAsset(template, asset.kind)) {
    throw new Error(`Template "${template}" needs an image asset, got "${asset.kind}"`);
  }

  const brandPieces = input.brandPieces ?? DEFAULT_SEED_BRAND_PIECES;
  const reference = buildReferenceNode(asset, seedId);

  if (template === 'blank') {
    return { nodes: [reference], edges: [] };
  }

  if (template === 'brand-align') {
    const gen = buildGenNode({
      id: genNodeId(seedId, 'brand'),
      prompt: QUICK_LOOK_BASE_PROMPT,
      aspectRatio: '1:1',
      brandPieces,
      sourceAssetId: asset.id,
      position: { x: GEN_COLUMN_X, y: ORIGIN.y },
    });
    return { nodes: [reference, gen], edges: [buildReferenceEdge(reference.id, gen.id)] };
  }

  const presets = input.presets ?? RESIZE_PRESETS;
  const nodes: CanvasTemplateNode[] = [reference];
  const edges: CanvasTemplateEdge[] = [];
  let cursorY = ORIGIN.y;

  for (const preset of presets) {
    const gen = buildGenNode({
      id: genNodeId(seedId, preset.fileSuffix),
      prompt: resizePresetPrompt(preset),
      aspectRatio: preset.apiAspectRatio,
      brandPieces,
      sourceAssetId: asset.id,
      position: { x: GEN_COLUMN_X, y: cursorY },
    });
    nodes.push(gen);
    edges.push(buildReferenceEdge(reference.id, gen.id));
    cursorY += gen.style.height + GEN_ROW_GAP;
  }

  return { nodes, edges };
}

// ─── Additive merge ─────────────────────────────────────────────────────────────────
// Append-only graph merge, deduped by id: a seed lands NEXT TO whatever is already on the
// canvas, never over it, and re-applying the same seed is a no-op. Pure, because a lost
// revision race replays it against the graph that won; the canvas's planner handoff needs
// the same guarantee.

export type PersistedGraph = {
  nodes: unknown[];
  edges: unknown[];
};

// Anything id-bearing: a StudioNode/Edge pair from the planner seed, or a
// CanvasTemplateGraph from the Library. Only the id is read.
export type SeedGraph = {
  nodes: { id: string }[];
  edges: { id: string }[];
};

function idsOf(items: unknown[]): Set<string> {
  const ids = new Set<string>();
  for (const item of items) {
    const id = (item as { id?: unknown })?.id;
    if (typeof id === 'string') ids.add(id);
  }
  return ids;
}

export function mergeSeedIntoGraph(current: PersistedGraph, seed: SeedGraph): PersistedGraph {
  const nodeIds = idsOf(current.nodes);
  const edgeIds = idsOf(current.edges);
  return {
    nodes: [...current.nodes, ...seed.nodes.filter((node) => !nodeIds.has(node.id))],
    edges: [...current.edges, ...seed.edges.filter((edge) => !edgeIds.has(edge.id))],
  };
}

// ─── Revision-guarded write ─────────────────────────────────────────────────────────
// The canvas the user is looking at is whatever the canvas_sessions row says, so a blind
// upsert built from a stale read would erase work they did between our read and our write.
// Read, re-apply the merge, write only at the revision read, and replay against the winner
// on a lost race. The store is a port so the loop is testable without Supabase; the Backend
// route adapts it to the caller's client.

export type CanvasGraphSnapshot = {
  graph: PersistedGraph;
  /** null when the room has no canvas_sessions row yet. */
  revision: number | null;
};

export interface CanvasGraphStore {
  read(roomId: string): Promise<CanvasGraphSnapshot>;
  /** false when another writer inserted the row first (unique-violation race). */
  insert(roomId: string, graph: PersistedGraph): Promise<boolean>;
  /** false when the row no longer sits at expectedRevision. */
  update(roomId: string, graph: PersistedGraph, expectedRevision: number): Promise<boolean>;
}

export const MAX_SEED_ATTEMPTS = 4;

export class CanvasSeedConflictError extends Error {
  constructor() {
    super('The canvas kept changing while the Library seed was being applied.');
    this.name = 'CanvasSeedConflictError';
  }
}

export type SeedOutcome = {
  graph: PersistedGraph;
  attempts: number;
};

export async function seedCanvasGraph(
  store: CanvasGraphStore,
  roomId: string,
  seed: CanvasTemplateGraph,
  maxAttempts: number = MAX_SEED_ATTEMPTS,
): Promise<SeedOutcome> {
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const { graph, revision } = await store.read(roomId);
    const next = mergeSeedIntoGraph(graph, seed);
    const written =
      revision === null
        ? await store.insert(roomId, next)
        : await store.update(roomId, next, revision);
    if (written) return { graph: next, attempts: attempt };
  }
  throw new CanvasSeedConflictError();
}

// ─── What a Library asset draws as ──────────────────────────────────────────────────

export type LibraryCanvasPick = {
  version: CanvasLibraryVersionContext;
  /** Null when the version has nothing drawable yet (a proxy still rendering, an Office file). */
  source: CanvasLibrarySource | null;
};

/** The pinned version when the context holds it, else the head. Null for a missing or trashed asset. */
export function pickCanvasLibrarySource(
  context: CanvasLibraryContext,
  assetId: string,
  versionId?: string | null,
): LibraryCanvasPick | null {
  const asset = context.assets.find((candidate) => candidate.id === assetId);
  if (!asset || asset.deletedAt) return null;
  const version =
    context.versions.find((v) => v.assetId === assetId && v.id === versionId) ??
    context.versions.find((v) => v.id === asset.headVersionId);
  if (!version) return null;
  return {
    version,
    source: canvasLibrarySource({
      kind: asset.kind,
      fileName: version.fileName,
      mimeType: version.mimeType,
      bucket: version.bucket,
      storagePath: version.storagePath,
      renditions: version.renditions,
    }),
  };
}

// ─── Wire ───────────────────────────────────────────────────────────────────────────

export const openInCanvasRequestSchema = z
  .object({
    brandId: z.string().uuid(),
    assetId: z.string().uuid(),
    template: z.enum(LIBRARY_CANVAS_TEMPLATES),
  })
  .strict();
export type OpenInCanvasRequest = z.infer<typeof openInCanvasRequestSchema>;

/** The room the seed landed in, so the canvas opens that room and not the first in the list. */
export const openInCanvasResponseSchema = z
  .object({
    roomId: z.string().uuid(),
    seedId: z.string().min(1),
    referenceNodeId: z.string().min(1),
    genNodeIds: z.array(z.string().min(1)),
  })
  .strict();
export type OpenInCanvasResponse = z.infer<typeof openInCanvasResponseSchema>;
