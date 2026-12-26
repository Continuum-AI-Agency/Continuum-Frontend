import { isStudioNodeType, type StudioNodeType } from '@continuum/contracts';
import { Edge as AiElementsEdge } from '@/components/ai-elements/edge';
import { ApiRenderBlock } from '../nodes/ApiRenderBlock';
import { AudioNode } from '../nodes/AudioNode';
import { ActionNode } from '../nodes/action/ActionNode';
import { BatchNode } from '../nodes/batch/BatchNode';
import { DesignRefNode } from '../nodes/DesignRefNode';
import { DocumentNode } from '../nodes/DocumentNode';
import { DirectionCard, DirectionNode } from '../nodes/direction/DirectionNode';
import { SequenceNode } from '../nodes/direction/SequenceNode';
import { ElementNode } from '../nodes/ElementNode';
import { ExtendVideoBlock } from '../nodes/ExtendVideoBlock';
import { ExportNode } from '../nodes/export/ExportNode';
import { FastCutNode } from '../nodes/FastCutNode';
import { FrameExtractBlock } from '../nodes/FrameExtractBlock';
import { HyperframesAgentBlock } from '../nodes/HyperframesAgentBlock';
import { ImageGenBlock } from '../nodes/ImageGenBlock';
import { ImageNode } from '../nodes/ImageNode';
import { LipSyncBlock } from '../nodes/LipSyncBlock';
import { LayerEditorBlock } from '../nodes/layerEditor/LayerEditorBlock';
import { NoteNode } from '../nodes/NoteNode';
import { OmniGenBlock } from '../nodes/OmniGenBlock';
import { OrganicPublishBlock } from '../nodes/OrganicPublishBlock';
import { PlannerDraftBlock } from '../nodes/PlannerDraftBlock';
import { PaidPublisherBlock } from '../nodes/PublishingBlock';
import { PipelineNode } from '../nodes/pipeline/PipelineNode';
import { RouterNode } from '../nodes/RouterNode';
import { StringNode } from '../nodes/StringNode';
import { InstagramPullNode } from '../nodes/source/InstagramPullNode';
import { UnsplashSearchNode } from '../nodes/source/UnsplashSearchNode';
import { TimelineEditorBlock } from '../nodes/TimelineEditorBlock';
import { VideoDecoderBlock } from '../nodes/VideoDecoderBlock';
import { VideoGenBlock } from '../nodes/VideoGenBlock';
import { VideoReferenceNode } from '../nodes/VideoReferenceNode';
import { withNodeShell } from './NodeShell';

// Typed on the contracts registry's `StudioNodeType`, NOT on the palette catalog's own
// hand-rolled union: the registry is what decides which node types exist, and taking the
// union from the catalog made adding a type here depend on editing a file the palette
// owns. Everything the catalog can name is a member of this union, so existing callers
// narrow to it unchanged.
//
// This set is the IMPLEMENTED subset — a type joins only once it has a component:
// registering a type with no implementation is worse than leaving it out, because React
// Flow renders nothing and the node looks broken rather than absent.
export const NODE_TYPES = new Set<StudioNodeType>([
  'nanoGen',
  'videoGen',
  'veoDirector',
  'veoFast',
  'omniGen',
  'lipSync',
  'extendVideo',
  'hyperframesAgent',
  'timelineEditor',
  'fastCut',
  'plannerDraft',
  'organicPublish',
  'paidPublisher',
  'apiRender',
  'string',
  'note',
  'image',
  'audio',
  'document',
  'video',
  'videoDecode',
  'frameExtract',
  'action',
  'router',
  // Wave 4: the fan-out collector. `nodeTypes` below mounts it.
  'batch',
  'layerEditor',
  // Wave 3: terminal writer. `nodeTypes` below mounts it; the palette line in
  // addNodeCatalog.ts graduates it.
  'export',
  // Registered by the elements and design-reference shells in this same wave — their
  // components exist, so the declaration has to follow or the drift guard (rightly)
  // fails: a component in `nodeTypes` with no entry here is the exact half-landing
  // this file exists to catch.
  'element',
  'designRef',
  // Re-runnable sources and the published-pipeline box: each run fills them on the server.
  'unsplashSearch',
  'instagramPull',
  'pipeline',
  // Plan 079: the cut as JSON, and the node that makes it.
  'direction',
  'sequence',
]);

export const isStudioCanvasNodeType = (value: string): value is StudioNodeType =>
  isStudioNodeType(value) && NODE_TYPES.has(value);

// Every node type is framed by the one NodeShell (status rail, run cost, output versions,
// typed handles, the zoomed-out card). `library` adds the Library strip (status, version,
// comments, drift, revision) under nodes that can hold Library media. The shell memoizes:
// on a large canvas a node must re-render for its own changes only, never because React
// Flow re-rendered its wrapper.
export const nodeTypes = {
  nanoGen: withNodeShell(ImageGenBlock, { library: true }),
  videoGen: withNodeShell(VideoGenBlock, { library: true }),
  veoDirector: withNodeShell(VideoGenBlock, { library: true }),
  veoFast: withNodeShell(VideoGenBlock, { library: true }),
  lipSync: withNodeShell(LipSyncBlock, { library: true }),
  omniGen: withNodeShell(OmniGenBlock, { library: true }),
  extendVideo: withNodeShell(ExtendVideoBlock, { library: true }),
  hyperframesAgent: withNodeShell(HyperframesAgentBlock, { library: true }),
  timelineEditor: withNodeShell(TimelineEditorBlock),
  fastCut: withNodeShell(FastCutNode, { library: true }),
  plannerDraft: withNodeShell(PlannerDraftBlock),
  organicPublish: withNodeShell(OrganicPublishBlock),
  paidPublisher: withNodeShell(PaidPublisherBlock),
  apiRender: withNodeShell(ApiRenderBlock),
  string: withNodeShell(StringNode),
  note: withNodeShell(NoteNode),
  image: withNodeShell(ImageNode, { library: true }),
  audio: withNodeShell(AudioNode, { library: true }),
  document: withNodeShell(DocumentNode, { library: true }),
  video: withNodeShell(VideoReferenceNode, { library: true }),
  videoDecode: withNodeShell(VideoDecoderBlock),
  frameExtract: withNodeShell(FrameExtractBlock),
  action: withNodeShell(ActionNode, { library: true }),
  designRef: withNodeShell(DesignRefNode),
  element: withNodeShell(ElementNode),
  export: withNodeShell(ExportNode),
  router: withNodeShell(RouterNode),
  batch: withNodeShell(BatchNode),
  layerEditor: withNodeShell(LayerEditorBlock, { library: true }),
  unsplashSearch: withNodeShell(UnsplashSearchNode, { library: true }),
  instagramPull: withNodeShell(InstagramPullNode, { library: true }),
  pipeline: withNodeShell(PipelineNode),
  direction: withNodeShell(DirectionNode, { card: DirectionCard }),
  sequence: withNodeShell(SequenceNode, { library: true }),
};

export const edgeTypes = {
  button: AiElementsEdge.DataType,
  dataType: AiElementsEdge.DataType,
};
