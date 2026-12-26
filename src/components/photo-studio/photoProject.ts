// A photo project: ONE `layerEditor` node saved as a brand Canvas workflow
// (`brand_profiles.canvas_workflows`), marked by `metadata.photoProject`. The document is the
// Layer Editor's own, so the same row also loads on the Canvas. Pure: the server store and the
// browser workspace both read and write the row through this file.

import { z } from 'zod';
import type { AiStudioWorkflowRow } from '@/lib/schemas/aiStudio';
import type { LayerEditorLayer } from '@/StudioCanvas/types';
import {
  FRAME_MAX_SIZE,
  FRAME_MIN_SIZE,
  type Frame,
  writeFrame,
} from '@/StudioCanvas/utils/layers/frameModel';
import type { LayerDoc } from '@/StudioCanvas/utils/layers/layerDocReducer';
import { BLEND_MODES, createLayer } from '@/StudioCanvas/utils/layers/layerOps';

export const PHOTO_NODE_ID = 'photo-layers';
const PHOTO_NODE_SIZE = 320;

const point = z.object({ x: z.number(), y: z.number() });

// Loose: the Layer Editor owns its layer type, and a field this file has never heard of (a new
// effect, a tone setting) must survive the round trip instead of being dropped on save.
const layerShape = z.looseObject({
  id: z.string().min(1),
  name: z.string(),
  sourceAssetId: z.string().optional(),
  sourceVersionId: z.string().optional(),
  sourceBucket: z.string().optional(),
  sourceStoragePath: z.string().optional(),
  sourceWidth: z.number().positive(),
  sourceHeight: z.number().positive(),
  anchor: point,
  position: point,
  scale: point,
  rotation: z.number(),
  opacity: z.number().min(0).max(1),
  blendMode: z.enum(BLEND_MODES),
  visible: z.boolean(),
  locked: z.boolean(),
});

const frameEdge = z.number().int().min(FRAME_MIN_SIZE).max(FRAME_MAX_SIZE);

export const photoDocumentSchema = z.object({
  frame: z.object({ width: frameEdge, height: frameEdge }),
  layers: z.array(z.custom<LayerEditorLayer>((value) => layerShape.safeParse(value).success)),
  background: z
    .string()
    .regex(/^#[0-9a-f]{6}$/i)
    .optional(),
});

/** The Library asset + exact version the last "Save to Library" wrote. */
export const photoOutputSchema = z.object({
  assetId: z.string().uuid(),
  versionId: z.string().uuid(),
  bucket: z.string().min(1),
  storagePath: z.string().min(1),
});
export type PhotoOutput = z.infer<typeof photoOutputSchema>;

const photoMetadataSchema = z.object({
  photoProject: z.object({
    version: z.literal(1),
    sourceAssetId: z.string().uuid(),
    sourceVersionId: z.string().uuid(),
    outputAssetId: z.string().uuid().optional(),
  }),
});

const photoNodeSchema = z.looseObject({
  type: z.literal('layerEditor'),
  data: z.looseObject({}),
});

export type PhotoProject = {
  projectId: string;
  brandId: string;
  title: string;
  /** The row's `updated_at`, verbatim: it is the compare-and-swap token for the next save. */
  updatedAt: string;
  document: LayerDoc;
  source: { assetId: string; versionId: string };
  output: PhotoOutput | null;
};

/** The photo project a workflow row holds, or null when it is any other kind of workflow. */
export function parsePhotoProject(row: AiStudioWorkflowRow): PhotoProject | null {
  const metadata = photoMetadataSchema.safeParse(row.metadata);
  const nodes = row.nodes ?? [];
  const node = photoNodeSchema.safeParse(nodes[0]);
  if (!metadata.success || !node.success || nodes.length !== 1 || !row.updated_at) return null;
  const { data } = node.data;
  const document = photoDocumentSchema.safeParse(data);
  if (!document.success) return null;
  const output = photoOutputSchema.safeParse({
    assetId: data.renderOutputAssetId,
    versionId: data.renderOutputAssetVersionId,
    bucket: data.generatedImageBucket,
    storagePath: data.generatedImageStoragePath,
  });
  return {
    projectId: row.id,
    brandId: row.brand_profile_id,
    title: row.name,
    updatedAt: row.updated_at,
    document: document.data,
    source: {
      assetId: metadata.data.photoProject.sourceAssetId,
      versionId: metadata.data.photoProject.sourceVersionId,
    },
    output: output.success ? output.data : null,
  };
}

/** The photo's own size, scaled down (never up, never stretched) to the largest legal frame. */
export function frameForPhoto(width: number, height: number): Frame {
  const fit = Math.min(1, FRAME_MAX_SIZE / Math.max(width, height));
  return writeFrame(width * fit, height * fit).frame;
}

export type PhotoSource = {
  assetId: string;
  versionId: string;
  bucket: string;
  storagePath: string;
  name: string;
  width: number;
  height: number;
};

/** What a new project stores: the photo as its only layer, pinned to the version it was opened at. */
export function newPhotoWorkflow(source: PhotoSource): {
  nodes: unknown[];
  metadata: Record<string, unknown>;
} {
  const frame = frameForPhoto(source.width, source.height);
  const document: LayerDoc = {
    frame,
    layers: [
      createLayer({
        name: source.name,
        sourceWidth: source.width,
        sourceHeight: source.height,
        frame,
        sourceAssetId: source.assetId,
        sourceVersionId: source.versionId,
        sourceBucket: source.bucket,
        sourceStoragePath: source.storagePath,
      }),
    ],
  };
  return {
    nodes: [
      {
        id: PHOTO_NODE_ID,
        type: 'layerEditor',
        position: { x: 0, y: 0 },
        style: { width: PHOTO_NODE_SIZE, height: PHOTO_NODE_SIZE },
        data: documentData(document),
      },
    ],
    metadata: {
      photoProject: {
        version: 1,
        sourceAssetId: source.assetId,
        sourceVersionId: source.versionId,
      },
    },
  };
}

// `background` is always a key: spread over a stored node, an absent one would keep the old fill.
function documentData(document: LayerDoc) {
  return {
    ...document,
    background: document.background,
    aspectRatio: writeFrame(document.frame.width, document.frame.height).aspectRatio,
  };
}

/** The row's next `nodes` (and `metadata`, when an output is recorded). Unknown fields survive. */
export function updatedPhotoWorkflow(
  row: AiStudioWorkflowRow,
  change: { document?: LayerDoc; output?: PhotoOutput },
): { nodes: unknown[]; metadata?: Record<string, unknown> } {
  const node = photoNodeSchema.parse(row.nodes?.[0]);
  const { document, output } = change;
  const nodes = [
    {
      ...node,
      data: {
        ...node.data,
        ...(document ? documentData(document) : {}),
        ...(output
          ? {
              renderOutputAssetId: output.assetId,
              renderOutputAssetVersionId: output.versionId,
              generatedImageBucket: output.bucket,
              generatedImageStoragePath: output.storagePath,
            }
          : {}),
      },
    },
  ];
  if (!output) return { nodes };
  const { photoProject } = photoMetadataSchema.parse(row.metadata);
  return {
    nodes,
    metadata: {
      ...row.metadata,
      photoProject: { ...photoProject, outputAssetId: output.assetId },
    },
  };
}

export type StoredVersion = { id: string; assetId: string; bucket: string; storagePath: string };

/**
 * Every layer tied to the exact stored version its pixels come from.
 *
 * The Layer Editor's Library picker places an asset without its version id, so that one is found
 * by the file it points at (a version's file never changes). `versions` is oldest first: a
 * rollback re-lists the same file as a newer version, and the pin must not move when it does.
 */
export function pinLayers(
  layers: readonly LayerEditorLayer[],
  versions: readonly StoredVersion[],
): { layers: LayerEditorLayer[]; missing: string[] } {
  const missing: string[] = [];
  const pinned = layers.map((layer) => {
    const version = versions.find(
      (candidate) =>
        candidate.assetId === layer.sourceAssetId &&
        candidate.bucket === layer.sourceBucket &&
        candidate.storagePath === layer.sourceStoragePath &&
        (!layer.sourceVersionId || candidate.id === layer.sourceVersionId),
    );
    if (!version) missing.push(layer.name);
    return version ? { ...layer, sourceVersionId: version.id } : layer;
  });
  return { layers: pinned, missing };
}

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value)
      .sort(([left], [right]) => (left < right ? -1 : 1))
      .map(([key, entry]) => [key, canonical(entry)]),
  );
}

/** Same content, whatever order Postgres returned the keys in. */
export function sameContent(left: unknown, right: unknown): boolean {
  return JSON.stringify(canonical(left)) === JSON.stringify(canonical(right));
}
