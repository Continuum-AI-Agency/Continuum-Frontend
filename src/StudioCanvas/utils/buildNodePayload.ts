import {
  coerceImageSize,
  coerceVideoGeneratorDuration,
  DESIGN_REF_IMAGE_OUTPUT_HANDLE,
  DESIGN_REF_TEXT_OUTPUT_HANDLE,
  type DesignRefNodeData,
  designRefEmission,
  externalImageOptionIssues,
  externalImageOptionsSchema,
  imageCanvasReferenceLimit,
  imageResolutionFor,
  isFluxImageModel,
  isImageGeneratorModel,
  isVideoGeneratorModel,
  NANO_BANANA_3_CANVAS_MODEL,
  NANO_BANANA_3_MASK_INPUT,
  NANO_BANANA_3_WIRE_MODEL,
  nanoBanana3ActionOutputIndex,
  nanoBanana3GeneratorIssues,
  parseNanoBanana3NodeOptions,
  resolveAmbientDesignSections,
  suppressedDesignSections,
  VIDEO_GENERATOR_MODELS,
  variationIndexFromHandle,
  veoVideoSeedSchema,
  videoGeneratorSupportsSeed,
} from '@continuum/contracts';
import type { Edge } from '@xyflow/react';
import type {
  BackendChatImageRequestPayload,
  BackendExtendVideoRequestPayload,
} from '@/lib/types/chatImage';
import type {
  ExtendVideoNodeData,
  ImageNodeData,
  NanoGenNodeData,
  StringNodeData,
  StudioNode,
  VideoGenNodeData,
} from '../types';
import type {
  EnrichPromptPayload,
  ExtendVideoInput,
  ExtendVideoPayload,
  GenerationPayload,
  NodeOutput,
} from '../types/execution';
import { effectiveBrandBookPieces } from './brandEnforcement';
import { compositeImages } from './compositeImages';
import { parseDataUrl } from './dataUrl';
import {
  getVideoGeneratorBackendModel,
  isVideoGeneratorNodeType,
  resolveVideoGeneratorModel,
  resolveVideoGeneratorReferenceMode,
  supportsVideoGeneratorFrameInputs,
  supportsVideoGeneratorReferenceVideo,
} from './videoModel';

// A reference image for a generation/enrich payload. A signed `imageUrl` is the
// source of truth; base64 `data` is the emergency fallback (un-uploaded media).
// `storageBucket`/`storagePath` accompany a generated canvas image so the Backend
// can download the bytes via the service-role client instead of fetching a signed
// URL that may have expired or is not publicly reachable.
type ImageRef = {
  data?: string;
  imageUrl?: string;
  mimeType: string;
  storageBucket?: string;
  storagePath?: string;
};

const isHttpUrl = (value?: string | null): value is string =>
  typeof value === 'string' && /^https?:\/\//i.test(value.trim());

// The one place an upstream image output becomes a reference, for both the
// single-image and multi-variation shapes. A variation is chosen by the edge's
// source handle and then resolved identically — routing lives here rather than
// being re-derived at each of the four call sites.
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
    return {
      imageUrl: item.url.trim(),
      mimeType: item.mimeType,
      storageBucket: item.storageBucket,
      storagePath: item.storagePath,
    };
  }
  return undefined;
};

// The Library asset ids behind a node's reference images. Reference nodes carry
// `assetId` once they come from the Library (dragged in, uploaded, or seeded by
// "Open in Canvas"); a node with no assetId is a loose file with no performance
// history, and is simply omitted rather than guessed at.
export const collectReferenceAssetIds = (
  edges: Edge[],
  allNodes: { id: string; data?: unknown }[],
): string[] => {
  const ids = edges
    .map((edge) => allNodes.find((n) => n.id === edge.source))
    .map((node) => (node?.data as ImageNodeData | undefined)?.assetId)
    .filter((id): id is string => typeof id === 'string' && id.length > 0);
  return [...new Set(ids)];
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
// WHICH port the edge left decides what comes out — the section specimen on `image`,
// the section's token summary on `text`. Asking the wrong port yields NOTHING rather
// than the other one, which is what stops a token summary from being handed to a
// reference-image port as though it were a picture.
const designRefImageRef = (node: StudioNode): ImageRef | undefined => {
  const data = node.data as unknown as DesignRefNodeData;
  if (!designRefEmission(data)?.emitsImage) return undefined;
  return imageRefFromValue(data.specimenUrl, data.specimenMimeType || 'image/png');
};

const designRefText = (node: StudioNode): string | undefined => {
  const data = node.data as unknown as DesignRefNodeData;
  if (!designRefEmission(data)?.emitsText) return undefined;
  return data.tokenSummary?.trim() || undefined;
};

// One edge → one reference image, for the two generator arms that resolve references
// SYNCHRONOUSLY (`buildNanoGenPayload` and `buildVeoPayload`).
//
// Both arms used to read `resolvedData` and stop there. That is enough for every source
// the executor seeds — an `image` node is written into the output map before the run
// walks the graph — but a `designRef` is never seeded, because it never runs. Falling
// back to the SOURCE NODE is the same two-step `resolveImageInput` takes one function
// over; it just cannot do the async markup compositing these arms have no await for.
//
// Behaviour for every non-designRef source is byte-identical to before.
const referenceImageForEdge = (
  edge: Edge,
  resolvedData: Map<string, NodeOutput>,
  sourceNode: StudioNode | undefined,
  exactVariation = false,
): ImageRef | undefined => {
  const resolved = resolvedData.get(edge.source);
  const actionIndex = nanoBanana3ActionOutputIndex(edge.sourceHandle);
  const output =
    actionIndex === undefined
      ? resolved
      : resolved?.type === 'collection'
        ? resolved.items[actionIndex]
        : undefined;
  if (actionIndex !== undefined && !output) return undefined;
  const variation = variationIndexFromHandle(edge.sourceHandle);
  if (exactVariation && variation && (output?.type !== 'images' || !output.items[variation]))
    return undefined;
  const fromOutput = imageRefFromOutput(output, edge.sourceHandle);
  if (fromOutput) return fromOutput;
  if (sourceNode?.type === 'designRef') {
    return edge.sourceHandle === DESIGN_REF_IMAGE_OUTPUT_HANDLE
      ? designRefImageRef(sourceNode)
      : undefined;
  }
  return undefined;
};

function resolveInputValue(
  nodeId: string,
  handleId: string,
  resolvedData: Map<string, NodeOutput>,
  nodes: StudioNode[],
  edges: Edge[],
): { text?: string; image?: string; imageUrl?: string; fileName?: string } | undefined {
  const incomingEdge = edges.find((e) => e.target === nodeId && e.targetHandle === handleId);

  if (!incomingEdge) return undefined;

  const sourceOutput = resolvedData.get(incomingEdge.source);
  if (sourceOutput) {
    if (sourceOutput.type === 'text') {
      return { text: sourceOutput.value };
    }
    if (sourceOutput.type === 'image' || sourceOutput.type === 'images') {
      const ref = imageRefFromOutput(sourceOutput, incomingEdge.sourceHandle);
      return ref ? { image: ref.data, imageUrl: ref.imageUrl } : undefined;
    }
    return undefined;
  }

  const sourceNode = nodes.find((n) => n.id === incomingEdge.source);
  if (sourceNode) {
    if (sourceNode.type === 'string' && sourceNode.data.value) {
      return { text: sourceNode.data.value as string };
    }
    if (sourceNode.type === 'image') {
      const ref = imageRefFromValue((sourceNode.data as any).image as string | undefined);
      if (ref) {
        return {
          image: ref.data,
          imageUrl: ref.imageUrl,
          fileName: (sourceNode.data as any).fileName,
        };
      }
    }
    if (sourceNode.type === 'designRef') {
      if (incomingEdge.sourceHandle === DESIGN_REF_TEXT_OUTPUT_HANDLE) {
        const text = designRefText(sourceNode);
        return text ? { text } : undefined;
      }
      if (incomingEdge.sourceHandle === DESIGN_REF_IMAGE_OUTPUT_HANDLE) {
        const ref = designRefImageRef(sourceNode);
        return ref ? { image: ref.data, imageUrl: ref.imageUrl } : undefined;
      }
      return undefined;
    }
  }

  return undefined;
}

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

function resolveExtendVideoInput(
  nodeId: string,
  handleId: string,
  resolvedData: Map<string, NodeOutput>,
  nodes: StudioNode[],
  edges: Edge[],
): ExtendVideoInput | undefined {
  const incomingEdge = edges.find((e) => e.target === nodeId && e.targetHandle === handleId);

  if (!incomingEdge) return undefined;

  const sourceOutput = resolvedData.get(incomingEdge.source);
  if (sourceOutput?.type === 'video') {
    const parsed = parseDataUrl(sourceOutput.url);
    if (parsed?.base64) {
      return { data: parsed.base64, mimeType: parsed.mimeType };
    }
    if (typeof sourceOutput.url === 'string' && sourceOutput.url.trim()) {
      return { uri: sourceOutput.url.trim() };
    }
    return undefined;
  }

  const sourceNode = nodes.find((n) => n.id === incomingEdge.source);
  if (sourceNode?.type === 'video') {
    const rawVideo = (sourceNode.data as any).video as string | undefined;
    const parsed = parseDataUrl(rawVideo);
    if (parsed?.base64) {
      return {
        data: parsed.base64,
        mimeType: parsed.mimeType,
        filename: (sourceNode.data as any).fileName,
      };
    }
    if (typeof rawVideo === 'string' && rawVideo.trim()) {
      return { uri: rawVideo.trim() };
    }
    return undefined;
  }

  if (isVideoGeneratorNodeType(sourceNode?.type) || sourceNode?.type === 'extendVideo') {
    const generatedVideo = (sourceNode.data as any).generatedVideo as string | undefined;
    const generatedVideoUrl = (sourceNode.data as any).generatedVideoUrl as string | undefined;
    const parsed = parseDataUrl(generatedVideo);
    if (parsed?.base64) {
      return { data: parsed.base64, mimeType: parsed.mimeType };
    }
    const fallbackUri =
      (typeof generatedVideo === 'string' && generatedVideo.trim()) ||
      (typeof generatedVideoUrl === 'string' && generatedVideoUrl.trim());
    if (fallbackUri) {
      return { uri: fallbackUri };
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

const normalizeVeoResolution = (model: VideoGenNodeData['model'], resolution?: string): string => {
  if (
    (model === 'veo-3.1' || model === 'veo-3.1-fast' || model === 'veo-3.1-lite') &&
    resolution === '4K'
  ) {
    return '4k';
  }
  return resolution || '720p';
};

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
        targetGenNode.type,
        genData.designSystemSections,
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

export function buildNanoGenPayload(
  node: StudioNode,
  resolvedData: Map<string, NodeOutput>,
  allNodes: StudioNode[],
  allEdges: Edge[],
  brandId: string,
): GenerationPayload | null {
  const data = node.data as NanoGenNodeData;
  const maskEdges = allEdges.filter(
    (edge) => edge.target === node.id && edge.targetHandle === NANO_BANANA_3_MASK_INPUT,
  );
  const isNanoBanana3 = data.model === NANO_BANANA_3_CANVAS_MODEL;
  const options = parseNanoBanana3NodeOptions(data);
  if (
    !isNanoBanana3 &&
    (data.task !== undefined || data.perception !== undefined || maskEdges.length)
  ) {
    throw new Error('Canvas image tasks and mask inputs require Nano Banana 3');
  }
  if (isNanoBanana3 && !options.success) {
    throw new Error(options.error.issues.map(({ message }) => message).join('; '));
  }
  const nanoBanana3 = isNanoBanana3 && options.success ? options.data : undefined;
  const task = nanoBanana3?.task ?? 'generate';

  let prompt = data.positivePrompt || '';
  const promptInput = resolveInputValue(node.id, 'prompt', resolvedData, allNodes, allEdges);
  if (promptInput?.text) {
    prompt = promptInput.text;
  }

  if (task === 'upscale') prompt = 'Upscale the supplied image.';
  else if (!prompt.trim()) {
    if (task === 'perception') prompt = 'Generate the requested perception map.';
    else if (task === 'generate') return null;
  }

  const refImageEdges = allEdges.filter(
    (e) =>
      e.target === node.id && (e.targetHandle === 'ref-image' || e.targetHandle === 'ref-images'),
  );

  const injectionParts: string[] = [];

  const referenceImages = refImageEdges
    .map((edge, index) => {
      const sourceNode = allNodes.find((n) => n.id === edge.source);
      const refType = (sourceNode?.data as ImageNodeData)?.referenceType || 'default';

      if (refType !== 'default') {
        const refNumber = index + 1;
        if (refType === 'product') {
          injectionParts.push(`Ref. Image #${refNumber} is the primary Product to feature.`);
        } else if (refType === 'color') {
          injectionParts.push(
            `Ref. Image #${refNumber} provides the Color/Theme to generate in compliance with.`,
          );
        } else if (refType === 'person') {
          injectionParts.push(
            `Ref. Image #${refNumber} is a Person/Character that must appear in the generation.`,
          );
        }
      }

      const ref = referenceImageForEdge(edge, resolvedData, sourceNode, task !== 'generate');
      if (ref) {
        return {
          data: ref.data,
          imageUrl: ref.imageUrl,
          mimeType: ref.mimeType,
          storageBucket: ref.storageBucket,
          storagePath: ref.storagePath,
          weight: 1,
          referenceType: 'asset' as const,
        };
      }
      return null;
    })
    .filter(Boolean) as GenerationPayload['referenceImages'];

  const imageModel = isImageGeneratorModel(data.model) ? data.model : NANO_BANANA_3_CANVAS_MODEL;
  const limit = imageCanvasReferenceLimit(imageModel);
  if (refImageEdges.length > limit) {
    throw new Error(`${imageModel} accepts at most ${limit} Canvas reference images`);
  }
  if (isFluxImageModel(imageModel) && refImageEdges.length !== (referenceImages?.length ?? 0)) {
    throw new Error('A wired FLUX.2 reference image could not be resolved');
  }
  const imageOptions = data.imageOptions
    ? externalImageOptionsSchema.parse(data.imageOptions)
    : undefined;
  if (imageOptions) {
    const issues = externalImageOptionIssues(imageModel, imageOptions);
    if (issues.length) throw new Error(issues.join('; '));
  }
  if (nanoBanana3) {
    const issues = nanoBanana3GeneratorIssues(nanoBanana3, {
      references: refImageEdges.length,
      masks: maskEdges.length,
      imageSize: data.imageSize,
      variations: data.variationCount,
    });
    if (issues.length) throw new Error(issues.join('; '));
    if (task !== 'generate' && (referenceImages?.length ?? 0) !== refImageEdges.length)
      throw new Error('A wired image for this Nano Banana 3 task could not be resolved');
    if (task === 'mask_edit' && !prompt.trim())
      throw new Error('Mask editing needs an edit prompt');
  }
  const maskEdge = maskEdges[0];
  const maskImage = maskEdge
    ? referenceImageForEdge(
        maskEdge,
        resolvedData,
        allNodes.find((n) => n.id === maskEdge.source),
        true,
      )
    : undefined;
  if (maskEdge && !maskImage) throw new Error('The wired Nano Banana 3 mask could not be resolved');
  if (maskImage && maskImage.mimeType !== 'image/png')
    throw new Error('Nano Banana 3 mask editing requires a PNG mask.');

  if (task !== 'upscale' && injectionParts.length > 0) {
    prompt += `\n\n[System Context Injection]\n${injectionParts.join('\n')}`;
  }

  // The Library ids of the creatives feeding this generation. The Backend looks up
  // what they actually EARNED and folds it into the prompt (<asset_performance>),
  // so a variant is made knowing how the original performed instead of blind.
  const referenceAssetIds = collectReferenceAssetIds(refImageEdges, allNodes);

  const backendModel =
    data.model === NANO_BANANA_3_CANVAS_MODEL
      ? NANO_BANANA_3_WIRE_MODEL
      : data.model === 'nano-banana'
        ? 'gemini-2.5-flash-image'
        : data.model === 'nano-banana-pro'
          ? 'gemini-3-pro-image'
          : data.model === 'nano-banana-2'
            ? 'gemini-3.1-flash-image'
            : data.model === 'nano-banana-2-lite'
              ? 'gemini-3.1-flash-lite-image'
              : data.model === 'gpt-image-2'
                ? 'gpt-image-2'
                : data.model === 'flux-2-pro'
                  ? 'fal-ai/flux-2-pro/edit'
                  : data.model === 'flux-2-max'
                    ? 'fal-ai/flux-2-max/edit'
                    : data.model;
  // The size the model will actually be sent. Every value that is not legal FOR THIS
  // MODEL — an agent-written "1024px", a 512px left behind by a switch to Pro — is
  // corrected here rather than travelling on to a 400. `undefined` means the model
  // takes no size at all (gemini-2.5-flash-image always renders 1024px).
  const imageSize = coerceImageSize(data.model, data.imageSize);
  const resolution = imageResolutionFor(data.model, imageSize, data.aspectRatio);

  let negativePrompt = typeof data.negativePrompt === 'string' ? data.negativePrompt : '';
  const negativeInput = resolveInputValue(node.id, 'negative', resolvedData, allNodes, allEdges);
  if (negativeInput?.text) {
    negativePrompt = negativeInput.text;
  }

  return {
    brandId,
    model: backendModel,
    medium: 'image',
    prompt,
    negativePrompt: task !== 'upscale' && negativePrompt.trim() ? negativePrompt : undefined,
    aspectRatio: data.aspectRatio || '16:9',
    resolution,
    imageSize,
    ...(nanoBanana3 ? { nanoBanana3 } : {}),
    ...(imageOptions ? { imageOptions } : {}),
    ...(maskImage ? { maskImage } : {}),
    numImages: data.variationCount && data.variationCount > 1 ? data.variationCount : undefined,
    referenceImages: referenceImages && referenceImages.length > 0 ? referenceImages : undefined,
    referenceAssetIds: referenceAssetIds.length > 0 ? referenceAssetIds : undefined,
    skillIds: data.skillIds && data.skillIds.length > 0 ? data.skillIds : undefined,
    brandBookPieces: effectiveBrandBookPieces(data.brandBookPieces),
    /*
     * The v2 creative-direction selection, passed through UNTOUCHED.
     *
     * Every other link in this chain already existed — the node stores it, the popover
     * renders it, `toBackendPayload` maps it to `brand_direction_pieces`, the wire schema
     * declares it and the Backend reads it on both compiler arms — and it was dropped here,
     * so `request.brandPieces` was `undefined` on every production generation and the
     * Creative direction toggle changed nothing at all.
     *
     * NOT run through a `??` or an `effective…` helper: this is a TRI-STATE. `undefined`
     * means "no preference" and lets the plan admit everything; `[]` means the user
     * switched every piece off. Coercing the empty array to `undefined` would turn "off"
     * into "all", which is the one mistake this field cannot survive.
     */
    brandDirectionPieces: data.brandDirectionPieces,
    /*
     * The CONTEXTUAL design-system selection.
     *
     * Same tri-state discipline as the line above — `[]` is the user switching the design
     * system off for this node, `undefined` is the Backend resolving it from the rigor
     * tier, and collapsing one into the other silently swaps "off" for "apply everything".
     * `resolveAmbientDesignSections` is written to preserve both ends exactly.
     *
     * What it adds is the middle: an unselected node now grounds on its node type's row
     * of `SECTION_AUTO_APPLY` (an image generator gets palette/imagery/logo, not the
     * brand's motion easing), and any section arriving through a wired `designRef` is
     * removed because that node supplies it explicitly. Explicit beats blanket.
     */
    designSystemSections: resolveAmbientDesignSections(
      node.type,
      data.designSystemSections,
      suppressedDesignSections(node.id, allNodes, allEdges),
    ),
  };
}

export function buildVeoPayload(
  node: StudioNode,
  resolvedData: Map<string, NodeOutput>,
  allNodes: StudioNode[],
  allEdges: Edge[],
  brandId: string,
): GenerationPayload | null {
  const data = node.data as VideoGenNodeData;
  const model = resolveVideoGeneratorModel(node);
  const referenceMode = resolveVideoGeneratorReferenceMode(node);

  let prompt = data.prompt || '';
  const promptInput =
    resolveInputValue(node.id, 'prompt', resolvedData, allNodes, allEdges) ||
    resolveInputValue(node.id, 'prompt-in', resolvedData, allNodes, allEdges);
  if (promptInput?.text) {
    prompt = promptInput.text;
  }

  let negativePrompt = data.negativePrompt || '';
  const negativeInput = resolveInputValue(node.id, 'negative', resolvedData, allNodes, allEdges);
  if (negativeInput?.text) {
    negativePrompt = negativeInput.text;
  }

  if (!prompt.trim()) {
    return null;
  }

  let firstFrame: GenerationPayload['firstFrame'];
  let lastFrame: GenerationPayload['lastFrame'];
  let referenceVideo: GenerationPayload['referenceVideo'];
  let imageReferences: GenerationPayload['imageReferences'];

  const frameFromInput = (
    input: { image?: string; imageUrl?: string; fileName?: string } | undefined,
    filename: string,
  ): GenerationPayload['firstFrame'] | undefined => {
    if (input?.image)
      return { data: input.image, mimeType: 'image/png', filename: input.fileName || filename };
    if (input?.imageUrl)
      return {
        imageUrl: input.imageUrl,
        mimeType: 'image/png',
        filename: input.fileName || filename,
      };
    return undefined;
  };

  if (supportsVideoGeneratorFrameInputs(model, referenceMode)) {
    firstFrame = frameFromInput(
      resolveInputValue(node.id, 'first-frame', resolvedData, allNodes, allEdges),
      'first-frame.png',
    );
    lastFrame = frameFromInput(
      resolveInputValue(node.id, 'last-frame', resolvedData, allNodes, allEdges),
      'last-frame.png',
    );
  }

  if (supportsVideoGeneratorReferenceVideo(model)) {
    const refVideoInput = resolveVideoInput(node.id, 'ref-video', resolvedData, allNodes, allEdges);
    if (refVideoInput?.data || refVideoInput?.sourceUrl) {
      referenceVideo = {
        data: refVideoInput.data,
        videoUrl: refVideoInput.sourceUrl,
        mimeType: refVideoInput.mimeType,
        filename: refVideoInput.filename || 'reference-video.mp4',
      };
    }
  }

  const referenceImages =
    referenceMode === 'images' || model === 'kling-omni'
      ? (() => {
          const edges = allEdges.filter(
            (e) =>
              e.target === node.id &&
              (e.targetHandle === 'ref-image' || e.targetHandle === 'ref-images'),
          );
          const injectionParts: string[] = [];

          const refs = edges
            .map((edge, index) => {
              const sourceNode = allNodes.find((n) => n.id === edge.source);
              const refType = (sourceNode?.data as ImageNodeData)?.referenceType || 'default';

              if (refType !== 'default') {
                const refNumber = index + 1;
                if (refType === 'product') {
                  injectionParts.push(
                    `Ref. Image #${refNumber} is the primary Product to feature.`,
                  );
                } else if (refType === 'color') {
                  injectionParts.push(
                    `Ref. Image #${refNumber} provides the Color/Theme to generate in compliance with.`,
                  );
                } else if (refType === 'person') {
                  injectionParts.push(
                    `Ref. Image #${refNumber} is a Person/Character that must appear in the generation.`,
                  );
                }
              }

              const ref = referenceImageForEdge(edge, resolvedData, sourceNode);
              if (ref) {
                return {
                  data: ref.data,
                  imageUrl: ref.imageUrl,
                  mimeType: ref.mimeType,
                  weight: 1,
                  referenceType: 'asset' as const,
                };
              }
              return null;
            })
            .filter(Boolean) as GenerationPayload['referenceImages'];

          if (injectionParts.length > 0) {
            prompt += `\n\n[System Context Injection]\n${injectionParts.join('\n')}`;
          }
          return refs;
        })()
      : undefined;

  if (model === 'seedance-2.0') {
    const mappedImageReferences = referenceImages?.map((image, index) => ({
      data: image.data,
      imageUrl: image.imageUrl,
      mimeType: image.mimeType,
      filename: image.filename ?? `seedance-ref-${index + 1}.png`,
    }));

    imageReferences =
      mappedImageReferences && mappedImageReferences.length > 0 ? mappedImageReferences : undefined;
  }

  const backendModel = getVideoGeneratorBackendModel(model);

  // Veo refuses both families in one request and the Backend now 400s on it. The
  // reference mode is supposed to make that unreachable, so arriving here means the
  // builder disagreed with the handle table — fail loudly rather than ship a request
  // whose references would be discarded.
  const isVeoModel = model.startsWith('veo-');
  if (
    data.seed !== undefined &&
    (!videoGeneratorSupportsSeed(model) || !veoVideoSeedSchema.safeParse(data.seed).success)
  )
    throw new Error('A seed must be a Veo 3.1 or Fast integer from 1 to 4294967295.');
  if (
    data.generateAudio !== undefined &&
    (typeof data.generateAudio !== 'boolean' || (!isVeoModel && data.generateAudio === false))
  )
    throw new Error('This audio setting is unavailable for the selected video model.');
  if (isVeoModel && (firstFrame || lastFrame) && referenceImages && referenceImages.length > 0) {
    throw new Error(
      `video node ${node.id}: resolved both frames and reference images for ${model} — Veo accepts only one reference mode per request`,
    );
  }

  return {
    brandId,
    model: backendModel,
    medium: 'video',
    ...(data.seed !== undefined ? { seed: data.seed } : {}),
    ...(isVeoModel && data.generateAudio !== undefined
      ? { generateAudio: data.generateAudio }
      : {}),
    prompt,
    negativePrompt: negativePrompt || undefined,
    aspectRatio: data.aspectRatio || '16:9',
    resolution: normalizeVeoResolution(model, data.resolution),
    durationSeconds: data.durationSeconds ? Number(data.durationSeconds) : 8,
    firstFrame,
    lastFrame,
    referenceVideo,
    imageReferences,
    // seedance-2.0 uses imageReferences (data/mimeType/filename); original referenceImages intentionally omitted to avoid duplicate payload
    referenceImages:
      model !== 'seedance-2.0' && referenceImages && referenceImages.length > 0
        ? referenceImages
        : undefined,
    skillIds: data.skillIds && data.skillIds.length > 0 ? data.skillIds : undefined,
    brandBookPieces: effectiveBrandBookPieces(data.brandBookPieces),
    // Contextual, exactly as on the image arm above. The video row is palette/motion/
    // imagery: `motion` is meaningless to a still and load-bearing here, and the brand's
    // type scale is neither — a diffusion model cannot set type.
    designSystemSections: resolveAmbientDesignSections(
      node.type,
      data.designSystemSections,
      suppressedDesignSections(node.id, allNodes, allEdges),
    ),
  };
}

export function buildExtendVideoPayload(
  node: StudioNode,
  resolvedData: Map<string, NodeOutput>,
  allNodes: StudioNode[],
  allEdges: Edge[],
  brandId: string,
): ExtendVideoPayload | null {
  const data = node.data as ExtendVideoNodeData;

  const promptInput = resolveInputValue(node.id, 'prompt', resolvedData, allNodes, allEdges);
  const prompt = (promptInput?.text ?? data.prompt ?? '').trim();

  const videoInput = resolveExtendVideoInput(node.id, 'video', resolvedData, allNodes, allEdges);
  if (!videoInput) {
    return null;
  }

  return {
    brandId,
    service: 'veo-3.1',
    model: 'veo-3.1-generate-preview',
    prompt,
    aspectRatio: '16:9',
    resolution: '720p',
    video: videoInput,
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
 * stale value. This is the one funnel every canvas run passes through, and it is the
 * only place that sees the duration and the references together.
 */
function effectiveDurationSeconds(payload: GenerationPayload): '4' | '6' | '8' | undefined {
  if (!payload.durationSeconds) return undefined;
  const requested = String(payload.durationSeconds) as '4' | '6' | '8';
  const model = isVideoGeneratorModel(payload.model)
    ? payload.model
    : VIDEO_GENERATOR_MODELS.find((id) => getVideoGeneratorBackendModel(id) === payload.model);
  if (!model) return requested;

  const hasReferences =
    Boolean(payload.firstFrame) ||
    Boolean(payload.lastFrame) ||
    (payload.referenceImages?.length ?? 0) > 0 ||
    (payload.imageReferences?.length ?? 0) > 0;

  const duration = coerceVideoGeneratorDuration(
    model,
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
    ...(payload.imageOptions ? { image_options: payload.imageOptions } : {}),
    ...(payload.maskImage
      ? {
          mask_image: {
            data: payload.maskImage.data,
            image_url: payload.maskImage.imageUrl,
            storage_bucket: payload.maskImage.storageBucket,
            storage_path: payload.maskImage.storagePath,
            mime_type: payload.maskImage.mimeType,
          },
        }
      : {}),
    duration_seconds: effectiveDurationSeconds(payload),
    ...(payload.medium === 'video' && payload.seed !== undefined ? { seed: payload.seed } : {}),
    ...(payload.medium === 'video' && payload.generateAudio !== undefined
      ? { generate_audio: payload.generateAudio }
      : {}),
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

/**
 * The extension request as the endpoint reads it.
 *
 * Takes the clip's BYTES, because `videoExtensionRequestSchema` declares
 * `reference_video.data` as required base64 and has no URL field. The caller resolves a
 * signed URL to bytes before getting here; a payload that still carries only a URI is a
 * caller bug and is refused by name rather than sent to be 400'd (#291).
 */
export function toBackendExtendVideoPayload(
  payload: ExtendVideoPayload,
): BackendExtendVideoRequestPayload {
  if (!('data' in payload.video)) {
    throw new Error('The clip wired to this node was never read into bytes');
  }

  return {
    service: payload.service,
    model: payload.model,
    prompt: payload.prompt,
    brand_id: payload.brandId,
    aspect_ratio: payload.aspectRatio,
    resolution: payload.resolution,
    reference_video: {
      data: payload.video.data,
      mime_type: payload.video.mimeType,
      filename: payload.video.filename,
    },
  };
}
