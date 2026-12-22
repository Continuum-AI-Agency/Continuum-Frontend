import {
  canvasVisualSections,
  coerceVideoGeneratorDuration,
  DESIGN_REF_IMAGE_OUTPUT_HANDLE,
  type DesignRefNodeData,
  designRefEmission,
  isVideoGeneratorModel,
  NANO_BANANA_3_CANVAS_MODEL,
  NANO_BANANA_3_WIRE_MODEL,
  resolveAmbientDesignSections,
  suppressedDesignSections,
  variationIndexFromHandle,
} from '@continuum/contracts';
import type { Edge } from '@xyflow/react';
import type { BackendChatImageRequestPayload } from '@/lib/types/chatImage';
import type {
  ImageNodeData,
  NanoGenNodeData,
  StringNodeData,
  StudioNode,
  VideoGenNodeData,
} from '../types';
import type { EnrichPromptPayload, GenerationPayload, NodeOutput } from '../types/execution';
import { effectiveBrandBookPieces } from './brandEnforcement';
import { compositeImages } from './compositeImages';
import { parseDataUrl } from './dataUrl';
import { isVideoGeneratorNodeType } from './videoModel';

// A reference image for an enrich payload. A signed `imageUrl` is the source of
// truth; base64 `data` is the emergency fallback (un-uploaded media).
type ImageRef = {
  data?: string;
  imageUrl?: string;
  mimeType: string;
};

const isHttpUrl = (value?: string | null): value is string =>
  typeof value === 'string' && /^https?:\/\//i.test(value.trim());

// The one place an upstream image output becomes a reference, for both the
// single-image and multi-variation shapes. A variation is chosen by the edge's
// source handle and then resolved identically.
const imageRefFromOutput = (
  output: NodeOutput | undefined,
  sourceHandle?: string | null,
): ImageRef | undefined => {
  const item =
    output?.type === 'image'
      ? output
      : output?.type === 'images'
        ? (output.items[variationIndexFromHandle(sourceHandle)] ?? output.items[0])
        : undefined;
  if (!item) return undefined;
  if (item.base64) return { data: item.base64, mimeType: item.mimeType };
  if (isHttpUrl(item.url)) {
    return { imageUrl: item.url.trim(), mimeType: item.mimeType };
  }
  return undefined;
};

const imageRefFromValue = (
  value: string | undefined,
  fallbackMime = 'image/png',
): ImageRef | undefined => {
  const parsed = parseDataUrl(value);
  if (parsed?.base64) return { data: parsed.base64, mimeType: parsed.mimeType };
  if (isHttpUrl(value)) return { imageUrl: value.trim(), mimeType: fallbackMime };
  return undefined;
};

// A `designRef` is a SOURCE, like an `image` node: it never runs, so nothing ever puts
// it in `resolvedData` and the builder reads its emission straight off the node.
//
// Only the `image` port carries the section specimen; the `text` port carries the
// token summary, which must never be handed to a reference-image port as though it
// were a picture (see `resolveImageInput`).
const designRefImageRef = (node: StudioNode): ImageRef | undefined => {
  const data = node.data as unknown as DesignRefNodeData;
  if (!designRefEmission(data)?.emitsImage) return undefined;
  return imageRefFromValue(data.specimenUrl, data.specimenMimeType || 'image/png');
};

function resolveVideoInput(
  nodeId: string,
  handleId: string,
  resolvedData: Map<string, NodeOutput>,
  nodes: StudioNode[],
  edges: Edge[],
):
  | {
      data?: string;
      mimeType: string;
      filename?: string;
      sourcePath?: string;
      sourceUrl?: string;
    }
  | undefined {
  const incomingEdge = edges.find((e) => e.target === nodeId && e.targetHandle === handleId);

  if (!incomingEdge) return undefined;

  const sourceOutput = resolvedData.get(incomingEdge.source);
  if (sourceOutput?.type === 'video') {
    const parsed = parseDataUrl(sourceOutput.url);
    if (parsed?.base64) {
      return { data: parsed.base64, mimeType: parsed.mimeType };
    }
    if (sourceOutput.url.trim()) {
      return {
        mimeType: 'video/mp4',
        sourceUrl: sourceOutput.url.trim(),
        sourcePath: sourceOutput.storagePath,
      };
    }
    return undefined;
  }

  const sourceNode = nodes.find((n) => n.id === incomingEdge.source);
  if (sourceNode?.type === 'video') {
    const parsed = parseDataUrl((sourceNode.data as any).video as string | undefined);
    if (parsed?.base64) {
      return {
        data: parsed.base64,
        mimeType: parsed.mimeType,
        filename: (sourceNode.data as any).fileName,
        sourcePath: (sourceNode.data as any).sourcePath,
        sourceUrl: (sourceNode.data as any).sourceUrl,
      };
    }
    const sourceUrl =
      (typeof (sourceNode.data as any).sourceUrl === 'string' &&
        (sourceNode.data as any).sourceUrl.trim()) ||
      (typeof (sourceNode.data as any).video === 'string' && (sourceNode.data as any).video.trim());
    if (sourceUrl) {
      return {
        mimeType: 'video/mp4',
        filename: (sourceNode.data as any).fileName,
        sourcePath: (sourceNode.data as any).sourcePath,
        sourceUrl,
      };
    }
  }

  return undefined;
}

async function resolveImageInput(
  edge: Edge,
  resolvedData: Map<string, NodeOutput>,
  nodeById: Map<string, StudioNode>,
): Promise<
  | { data?: string; imageUrl?: string; mimeType: string; sourcePath?: string; sourceUrl?: string }
  | undefined
> {
  const output = resolvedData.get(edge.source);
  const outputRef = imageRefFromOutput(output, edge.sourceHandle);
  if (outputRef) {
    return { data: outputRef.data, imageUrl: outputRef.imageUrl, mimeType: outputRef.mimeType };
  }

  const sourceNode = nodeById.get(edge.source);
  if (sourceNode?.type === 'designRef') {
    // Only the `image` port carries a picture. A `text` edge landing on a reference-image
    // handle is a token summary, and it contributes nothing rather than a text/plain
    // "image" the model would be handed as though it were one.
    if (edge.sourceHandle !== DESIGN_REF_IMAGE_OUTPUT_HANDLE) return undefined;
    const ref = designRefImageRef(sourceNode);
    return ref ? { data: ref.data, imageUrl: ref.imageUrl, mimeType: ref.mimeType } : undefined;
  }

  if (sourceNode?.type === 'image') {
    const imageData = sourceNode.data as ImageNodeData;

    if (imageData.markupLayer && imageData.originalImage) {
      try {
        const composited = await compositeImages(imageData.originalImage, imageData.markupLayer);
        return {
          data: composited.base64,
          mimeType: composited.mimeType,
          sourcePath: imageData.sourcePath,
          sourceUrl: imageData.sourceUrl,
        };
      } catch (error) {
        console.error('Failed to composite image with markup:', error);
      }
    }

    const ref = imageRefFromValue(imageData.image);
    if (ref) {
      return {
        data: ref.data,
        imageUrl: ref.imageUrl,
        mimeType: ref.mimeType,
        sourcePath: imageData.sourcePath,
        sourceUrl: imageData.sourceUrl,
      };
    }
  }

  return undefined;
}

function resolveAudioInput(
  nodeId: string,
  handleId: string,
  resolvedData: Map<string, NodeOutput>,
  nodes: StudioNode[],
  edges: Edge[],
): { base64: string; mimeType: string } | undefined {
  const incomingEdge = edges.find((e) => e.target === nodeId && e.targetHandle === handleId);

  if (!incomingEdge) return undefined;

  const sourceNode = nodes.find((n) => n.id === incomingEdge.source);
  if (sourceNode?.type === 'audio') {
    const parsed = parseDataUrl((sourceNode.data as any).audio as string | undefined);
    if (parsed?.base64) {
      return { base64: parsed.base64, mimeType: parsed.mimeType };
    }
  }

  return undefined;
}

// Resolved document entry for the enrich/generation payload. The server reads
// these in priority order: extractedText > sourceUrl > sourceDocumentId > content.
type ResolvedDocument = {
  name: string;
  // Pre-extracted text (brand_documents with pre-parsed chunks; best path).
  extractedText?: string;
  // Signed storage URL (server fetches and reads the file).
  sourceUrl?: string;
  // brand_profiles.brand_documents row id (server loads pre-extracted chunks).
  sourceDocumentId?: string;
  // Base64 data URL (last-resort fallback for locally-uploaded files).
  content?: string;
  type: 'pdf' | 'txt';
};

function resolveDocumentInput(
  nodeId: string,
  handleId: string,
  resolvedData: Map<string, NodeOutput>,
  nodes: StudioNode[],
  edges: Edge[],
): ResolvedDocument[] | undefined {
  const incomingEdges = edges.filter((e) => e.target === nodeId && e.targetHandle === handleId);

  if (incomingEdges.length === 0) return undefined;

  const documents: ResolvedDocument[] = [];

  for (const edge of incomingEdges) {
    const sourceNode = nodes.find((n) => n.id === edge.source);
    if (sourceNode?.type !== 'document') continue;
    const docs = (sourceNode.data as any).documents || [];
    for (const doc of docs) {
      // Only include if there is at least one data source to read.
      const hasSource = doc.extractedText || doc.sourceUrl || doc.sourceDocumentId || doc.content;
      if (!hasSource) continue;
      documents.push({
        name: doc.name || 'document',
        extractedText: doc.extractedText ?? undefined,
        sourceUrl: doc.sourceUrl ?? undefined,
        sourceDocumentId: doc.sourceDocumentId ?? undefined,
        content: doc.content ?? undefined,
        type: doc.type ?? 'txt',
      });
    }
  }

  return documents.length > 0 ? documents : undefined;
}

// Enrichment inherits its grounding from the generation node the text box feeds:
// the same skills + brand-book pieces that node would generate with, so the
// enriched prompt reflects the actual output. Falls back to what an untouched
// generator would enforce (no skills) when the text box is not yet wired. Takes the
// first connected generator when several are downstream.
export function resolveInheritedGrounding(
  nodeId: string,
  allNodes: StudioNode[],
  allEdges: Edge[],
): Pick<EnrichPromptPayload, 'skillIds' | 'brandBookPieces' | 'designSystemSections'> {
  const nodeById = new Map(allNodes.map((n) => [n.id, n]));
  const targetGenNode = allEdges
    .filter((edge) => edge.source === nodeId)
    .map((edge) => nodeById.get(edge.target))
    .find(
      (candidate): candidate is StudioNode =>
        !!candidate && (candidate.type === 'nanoGen' || isVideoGeneratorNodeType(candidate.type)),
    );

  if (targetGenNode) {
    const genData = targetGenNode.data as NanoGenNodeData | VideoGenNodeData;
    return {
      skillIds: genData.skillIds && genData.skillIds.length > 0 ? genData.skillIds : undefined,
      brandBookPieces: effectiveBrandBookPieces(genData.brandBookPieces),
      // The generator's RESOLVED sections, not its raw field: the enriched prompt is
      // supposed to reflect the actual output, and the actual output is narrowed by the
      // generator's node type and by whatever `designRef` is wired into it. Reading the
      // raw field here would tele-fill against grounding the generation never uses.
      designSystemSections: resolveAmbientDesignSections(
        undefined,
        genData.designSystemSections ??
          canvasVisualSections(targetGenNode.type, genData.brandBookPieces),
        suppressedDesignSections(targetGenNode.id, allNodes, allEdges),
      ),
    };
  }

  // Unwired: the text box grounds as itself. Enrichment writes words, and `voice` is the
  // only section that shapes words — a type scale or a shadow ramp cannot.
  return {
    brandBookPieces: effectiveBrandBookPieces(undefined),
    designSystemSections: resolveAmbientDesignSections(
      'string',
      undefined,
      suppressedDesignSections(nodeId, allNodes, allEdges),
    ),
  };
}

export interface BuildEnrichPayloadOptions {
  /**
   * Enrich even a `promptMode: 'literal'` node.
   *
   * Literal mode exists to stop a whole-graph RUN spending a second model call
   * re-enriching a prompt the composer already wrote generation-ready. It was
   * never meant to disable the node's own "Enrich Prompt" button — but because
   * the button routes through the same builder, every composer-authored node
   * came out permanently un-enrichable. An explicitly targeted enrich sets this.
   */
  ignoreLiteralMode?: boolean;
}

export async function buildEnrichPayload(
  node: StudioNode,
  resolvedData: Map<string, NodeOutput>,
  allNodes: StudioNode[],
  allEdges: Edge[],
  brandId: string,
  options: BuildEnrichPayloadOptions = {},
): Promise<EnrichPromptPayload | null> {
  const data = node.data as StringNodeData;
  const prompt = data.value || '';

  if (data.promptMode === 'literal' && !options.ignoreLiteralMode) return null;

  // Resolve Images (Multiple allowed)
  const imageEdges = allEdges.filter((e) => e.target === node.id && e.targetHandle === 'image');

  const nodeById = new Map(allNodes.map((n) => [n.id, n]));
  const imagePromises = imageEdges.map((edge) =>
    resolveImageInput(edge, resolvedData, nodeById as Map<string, StudioNode>),
  );
  const images = (await Promise.all(imagePromises)).filter(Boolean);

  // Resolve Audio (Single)
  const audio = resolveAudioInput(node.id, 'audio', resolvedData, allNodes, allEdges);

  const video = resolveVideoInput(node.id, 'video', resolvedData, allNodes, allEdges);

  // Resolve Documents (Multiple)
  const documents = resolveDocumentInput(node.id, 'document', resolvedData, allNodes, allEdges);

  if (!prompt && !images.length && !audio && !documents?.length && !video) {
    if (node.type === 'string') {
      // BDD: Given a string node, when all input handles are empty, then return an empty payload to trigger fast enrichment.
    } else {
      return null;
    }
  }

  const grounding = resolveInheritedGrounding(node.id, allNodes, allEdges);

  return {
    prompt,
    brandId,
    ...grounding,
    context: {
      images:
        images.length > 0
          ? images.map((img) => ({
              type: (img!.imageUrl ? 'url' : 'base64') as 'url' | 'base64',
              data: img!.data,
              imageUrl: img!.imageUrl,
              mimeType: img!.mimeType,
              sourcePath: img!.sourcePath,
              sourceUrl: img!.sourceUrl,
            }))
          : undefined,
      audio: audio
        ? { type: 'base64' as const, data: audio.base64, mimeType: audio.mimeType }
        : undefined,
      video: video
        ? {
            type: 'base64' as const,
            data: video.data,
            mimeType: video.mimeType,
            sourcePath: video.sourcePath,
            sourceUrl: video.sourceUrl,
          }
        : undefined,
      documents: documents,
    },
  };
}

/**
 * The length the request will ACTUALLY be accepted at.
 *
 * Veo drops the short ladder the moment a render carries a reference — an image
 * reference or a first/last frame — so a node still holding 4s from before the
 * reference was wired looks configured and 400s at Run. The UI disables 4s/6s once a
 * reference is attached, but the UI is not the only writer: an agent, a loaded
 * workflow, or a reference added AFTER the duration was chosen all reach here with a
 * stale value. This is the only place that sees the duration and the references
 * together.
 */
function effectiveDurationSeconds(payload: GenerationPayload): '4' | '6' | '8' | undefined {
  if (!payload.durationSeconds) return undefined;
  const requested = String(payload.durationSeconds) as '4' | '6' | '8';
  if (!isVideoGeneratorModel(payload.model)) return requested;

  const hasReferences =
    Boolean(payload.firstFrame) ||
    Boolean(payload.lastFrame) ||
    (payload.referenceImages?.length ?? 0) > 0 ||
    (payload.imageReferences?.length ?? 0) > 0;

  const duration = coerceVideoGeneratorDuration(
    payload.model,
    payload.resolution,
    payload.durationSeconds,
    hasReferences,
  );
  return duration === undefined ? requested : (String(duration) as '4' | '6' | '8');
}

export function toBackendPayload(payload: GenerationPayload): BackendChatImageRequestPayload {
  return {
    brand_id: payload.brandId,
    model: payload.model as any,
    medium: payload.medium,
    prompt: payload.prompt,
    aspect_ratio: payload.aspectRatio || '16:9',
    resolution: payload.resolution,
    image_size: payload.imageSize,
    ...payload.nanoBanana3,
    ...(payload.maskImage
      ? { mask_image: { data: payload.maskImage.data, mime_type: payload.maskImage.mimeType } }
      : {}),
    duration_seconds: effectiveDurationSeconds(payload),
    generate_audio: payload.generateAudio,
    negative_prompt: payload.negativePrompt,
    first_frame: payload.firstFrame
      ? {
          data: payload.firstFrame.data,
          image_url: payload.firstFrame.imageUrl,
          mime_type: payload.firstFrame.mimeType,
          filename: payload.firstFrame.filename,
        }
      : undefined,
    last_frame: payload.lastFrame
      ? {
          data: payload.lastFrame.data,
          image_url: payload.lastFrame.imageUrl,
          mime_type: payload.lastFrame.mimeType,
          filename: payload.lastFrame.filename,
        }
      : undefined,
    reference_video: payload.referenceVideo
      ? {
          data: payload.referenceVideo.data,
          video_url: payload.referenceVideo.videoUrl,
          mime_type: payload.referenceVideo.mimeType,
          filename: payload.referenceVideo.filename,
        }
      : undefined,
    image_references: payload.imageReferences?.map((image) => ({
      data: image.data,
      image_url: image.imageUrl,
      mime_type: image.mimeType,
      filename: image.filename,
    })),
    reference_images: payload.referenceImages?.map((img) => ({
      data: img.data,
      image_url: img.imageUrl,
      storage_bucket: img.storageBucket,
      storage_path: img.storagePath,
      mime_type: img.mimeType,
      filename: img.filename,
      weight: img.weight,
      referenceType: img.referenceType,
    })),
    num_images: payload.numImages,
    skill_ids: payload.skillIds,
    brand_book_pieces: payload.brandBookPieces,
    brand_direction_pieces: payload.brandDirectionPieces,
    design_system_sections: payload.designSystemSections,
    reference_asset_ids: payload.referenceAssetIds,
  };
}
