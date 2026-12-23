import type {
  ActionId,
  ApiRenderInputValue,
  ApiRenderOutput,
  ApiRenderTemplateContract,
  ApiRenderVariable,
  BatchCombine,
  BatchItem,
  BatchItemKind,
  BrandBookPieceKind,
  BrandDirectionPiece,
  CanvasPublishingFormat,
  CanvasPublishingSlot,
  CanvasRenderContinuation,
  CanvasRunCost,
  CanvasTimelineRenderRequest,
  FastCutNodeData as ContractFastCutNodeData,
  HyperframesAgentNodeData as ContractHyperframesAgentNodeData,
  DesignSection,
  EditorProductionSummary,
  ElementUseIntent,
  ImageBackgroundMode,
  ImageGeneratorModel,
  ImageSize,
  ImageThinkingLevel,
  SequenceRunData,
  SequenceSoundSettings,
  ShaderStackV1,
  StudioEmittedModality,
  VideoGeneratorModel,
} from '@continuum/contracts';
import type {
  Connection,
  Edge,
  EdgeChange,
  Node,
  NodeChange,
  OnConnect,
  OnEdgesChange,
  OnNodesChange,
} from '@xyflow/react';
import type { CaptionStyle } from '@/lib/clips/clipCaptionStyle';
import type { BatchRunRecord } from '../utils/batch/matrix';
import type { BlendMode, ClipEffectSpec } from '../utils/render/effectSpec';
import type { ClipTransition } from '../utils/render/transitions';
import type { CaptionCue, CaptionWord } from '../utils/splice/captionCues';
import type { WorkflowUiFailure } from '../utils/workflowUiFailure';

export type {
  BrandBookPieceKind,
  BrandDirectionPiece,
  Connection,
  DesignSection,
  Edge,
  EdgeChange,
  ImageGeneratorModel,
  ImageSize,
  Node,
  NodeChange,
  OnConnect,
  OnEdgesChange,
  OnNodesChange,
  SequenceRunData,
};

export type DataType = 'string' | 'image' | 'video' | 'audio' | 'document' | 'trigger';

export interface ConnectorData {
  type: DataType;
  value: any;
}

export interface BaseNodeData extends Record<string, unknown> {
  label?: string;
  isExecuting?: boolean;
  // While a server run holds the node: waiting its turn, or running now (serverRunProgress).
  runPhase?: 'queued' | 'running';
  // The node's own share of the last server run's cost, once that run settled it.
  runCost?: CanvasRunCost | null;
  isComplete?: boolean;
  error?: string;
  // The Backend's classification of `error`, when it sent one. Drives the node's
  // guidance panel so the user is told what to change instead of the raw provider
  // sentence. See utils/generationErrorCopy.
  errorCode?: string;
  uiFailure?: WorkflowUiFailure;
  executionTime?: number;
  isToolbarVisible?: boolean;
  isTourSeed?: boolean;
  // Canonical signature of the generation inputs that produced the current
  // output. A run reuses a node's existing output unless this no longer matches
  // the node's current settings/wiring (the node was edited since it generated).
  generationSignature?: string;
}

export type LLMModel = 'claude-3-5-sonnet' | 'gpt-4o' | 'gemini-1.5-pro';

export interface FrameSlot {
  id: string;
  src?: string;
  type: 'image' | 'video';
}

export type ImageStylePreset =
  | 'photorealistic'
  | 'anime'
  | '3d-render'
  | 'cyberpunk'
  | 'studio-ghibli'
  | 'clay'
  | 'none';

export interface NanoGenNodeData extends BaseNodeData {
  model: ImageGeneratorModel;
  positivePrompt: string;
  // What the image must NOT contain. Fed by the `negative` handle or typed on the
  // node; the Backend folds it into the instruction (Gemini image models have no
  // negative-prompt parameter). Mirrors VideoGenNodeData.negativePrompt.
  negativePrompt?: string;
  aspectRatio: string;
  imageSize?: ImageSize;
  // Nano Banana 3 only (workflow-graph coerceNodeConfig drops them on any other model).
  background?: ImageBackgroundMode;
  thinkingLevel?: ImageThinkingLevel;
  grounding?: boolean;
  maxReferenceImages?: number;
  stylePreset?: ImageStylePreset;
  // Creative-direction skill ids applied to this generation; the Backend resolves
  // their directives and folds them into the prompt.
  skillIds?: string[];
  // Brand-book pieces enforced on this generation; the Backend renders them into
  // an authoritative forced block. Non-empty means the node is brand-enforced.
  brandBookPieces?: BrandBookPieceKind[];
  /**
   * Which v2 creative-direction pieces reach the COMPILER for this generation.
   *
   * A different switch from `brandBookPieces` above, not a rename. That one selects legacy
   * brand-book sections rendered from `brand_tokens`; this one selects which approved
   * BrandDirection rules the compiler and its gates see. The two vocabularies share no
   * member, so both are carried.
   *
   * Tri-state, matching the Backend: `undefined` = everything the plan admits, `[]` = no
   * brand direction at all, a list narrows.
   */
  brandDirectionPieces?: BrandDirectionPiece[];
  /**
   * Which sections of the brand's uploaded design system apply to this generation.
   *
   * Tri-state, matching the Backend: `undefined` = no preference, and the Backend resolves
   * it from the system's own rigor tier (`sectionsForTier`) rather than a fixed default;
   * `[]` = off; a list narrows. A third switch alongside the two above, because a design
   * system is a third source with its own vocabulary.
   */
  designSystemSections?: DesignSection[];
  seed?: number;
  steps?: number;
  guidance?: number;
  scheduler?: string;
  promptEnhancement?: boolean;
  // How many variations one run produces. 1 or IMAGE_VARIATION_LIMIT — the node
  // draws one source handle per variation, so the ceiling is the handle count.
  variationCount?: 1 | 4;
  generatedImage?: string | Blob;
  generatedImageUrl?: string;
  generatedImageStoragePath?: string;
  generatedImageBucket?: string;
  renderOutputAssetId?: string;
  renderOutputAssetVersionId?: string;
  // One entry per variation, in handle order. Carries the SAME durable fields as
  // the single-image case above; a variation that only held a data URL would skip
  // re-signing and the asset ledger the moment its signed URL expired.
  generatedImages?: GeneratedImageVariation[];
  /**
   * The result of a BATCH fan-out through this generator: one entry per pair, plus the
   * two axes the matrix view hangs them under.
   *
   * Lives on the CONSUMING node rather than the batch, because it is this node's output —
   * the batch only supplied the inputs. Deliberately holds urls and asset ids and never
   * base64: a 100-item batch of inlined images would put megabytes into `canvas_sessions`
   * on every autosave.
   */
  batchRun?: BatchRunRecord;
}

export interface GeneratedImageVariation {
  // Signed URL when durable, base64 data URL only on the emergency fallback path.
  preview: string;
  url?: string;
  storagePath?: string;
  storageBucket?: string;
  assetId?: string;
  assetVersionId?: string;
}

export interface StringNodeData extends BaseNodeData {
  value: string;
  /** Composer-authored prompts are already final; user-authored text can opt into enrichment. */
  promptMode?: 'literal' | 'enrich';
  model?: LLMModel;
  inputs?: Array<{ type: 'image' | 'video' | 'text'; src: string }>;
  isSplitting?: boolean;
}

export type ImageReferenceType = 'default' | 'product' | 'color' | 'person';

export interface ImageNodeData extends BaseNodeData {
  image?: string;
  fileName?: string;
  // media.assets id of the Library asset this node holds, when it has one (dropped
  // from the Library, uploaded on drop, or attached by an agent). Persisted so a
  // generation downstream of this node can be credited back to the asset that fed it.
  assetId?: string;
  // Exact media.asset_versions id returned by Library registration.
  assetVersionId?: string;
  sourcePath?: string;
  // Storage bucket for sourcePath, so a reference URL can be re-signed on load.
  bucket?: string;
  sourceUrl?: string;
  // Set when the node draws a Library RENDITION (a PSD's preview_image, an INDD page_1)
  // instead of the original: sourcePath/bucket point at the rendition, while
  // assetId/assetVersionId stay the source asset + version.
  renditionRole?: string | null;
  referenceType?: ImageReferenceType;
  aspectRatio?: string;
  originalImage?: string;
  markupLayer?: string;
  hasMarkup?: boolean;
  referenceStatus?: 'processing' | 'ready' | 'error';
  // Server error reason for a failed upload, surfaced on the "Failed" badge hover.
  referenceError?: string;
  // Credit owed to whoever made this picture. Present on stock photos (Unsplash),
  // whose licence requires the photographer to be named and linked EVERY time the
  // image is displayed — so it is persisted on the node rather than held in the
  // picker that fetched it, and ImageNode renders it.
  attribution?: MediaAttribution;
}

export interface MediaAttribution {
  provider: 'unsplash';
  photographerName: string;
  photographerUrl: string;
  sourceUrl: string;
}

export interface VideoNodeData extends BaseNodeData {
  video?: string;
  fileName?: string;
  // media.assets id of the Library asset this node holds — see ImageNodeData.assetId.
  assetId?: string;
  assetVersionId?: string;
  sourcePath?: string;
  bucket?: string;
  sourceUrl?: string;
  // The Library proxy the node plays for an MKV/AVI/MXF original — see ImageNodeData.
  renditionRole?: string | null;
  aspectRatio?: string;
  referenceStatus?: 'processing' | 'ready' | 'error';
  referenceError?: string;
  // In/out trim set on the node; absent means the whole clip.
  trimStartMs?: number;
  trimEndMs?: number;
}

export interface AudioNodeData extends BaseNodeData {
  audio?: string;
  fileName?: string;
  assetId?: string;
  assetVersionId?: string;
  sourcePath?: string;
  bucket?: string;
  sourceUrl?: string;
  // The Library audio_proxy the node plays for an AIFF/WMA original — see ImageNodeData.
  renditionRole?: string | null;
  referenceStatus?: 'processing' | 'ready' | 'error';
  referenceError?: string;
  trimStartMs?: number;
  trimEndMs?: number;
}

export interface CanvasDocument {
  name: string;
  // Pre-extracted text (preferred for brand_documents). When present, content
  // and sourceUrl are not needed for enrichment.
  extractedText?: string;
  // Storage-first: signed URL is the source of truth. base64 is fallback only.
  sourceUrl?: string;
  storagePath?: string;
  bucket?: string;
  // The Library asset + exact version this document came from (dropped from the
  // Library, attached by an agent, or seeded by Open in Canvas).
  assetId?: string;
  assetVersionId?: string;
  // brand_profiles.brand_documents row id — enables chunk lookup on the server.
  sourceDocumentId?: string;
  type: 'pdf' | 'txt';
  // Raw base64 data URL (last-resort fallback; not stored after a successful upload).
  content?: string;
}

export interface DocumentNodeData extends BaseNodeData {
  documents?: CanvasDocument[];
}

export interface VideoGenNodeData extends BaseNodeData {
  /** See `NanoGenNodeData.batchRun` — the fan-out branch runs for video generators too. */
  batchRun?: BatchRunRecord;
  model: VideoGeneratorModel;
  prompt: string;
  negativePrompt?: string;
  enhancePrompt: boolean;
  // Creative-direction skill ids applied to this generation; the Backend resolves
  // their directives and folds them into the prompt.
  skillIds?: string[];
  // Brand-book pieces enforced on this generation; the Backend renders them into
  // an authoritative forced block. Non-empty means the node is brand-enforced.
  brandBookPieces?: BrandBookPieceKind[];
  /**
   * Which v2 creative-direction pieces reach the COMPILER for this generation.
   *
   * A different switch from `brandBookPieces` above, not a rename. That one selects legacy
   * brand-book sections rendered from `brand_tokens`; this one selects which approved
   * BrandDirection rules the compiler and its gates see. The two vocabularies share no
   * member, so both are carried.
   *
   * Tri-state, matching the Backend: `undefined` = everything the plan admits, `[]` = no
   * brand direction at all, a list narrows.
   */
  brandDirectionPieces?: BrandDirectionPiece[];
  /**
   * Which sections of the brand's uploaded design system apply to this generation.
   *
   * Tri-state, matching the Backend: `undefined` = no preference, and the Backend resolves
   * it from the system's own rigor tier (`sectionsForTier`) rather than a fixed default;
   * `[]` = off; a list narrows. A third switch alongside the two above, because a design
   * system is a third source with its own vocabulary.
   */
  designSystemSections?: DesignSection[];
  aspectRatio?: '16:9' | '9:16';
  resolution?: '720p' | '1080p' | '2K' | '4K' | '4k';
  durationSeconds?: 4 | 6 | 8;
  /** Veo's sound switch. Only `false` is stored; absent renders with sound, as Veo always has. */
  generateAudio?: false;
  referenceMode?: 'images' | 'frames' | 'omni';
  frameList?: FrameSlot[];
  generatedVideo?: string | Blob;
  generatedVideoUrl?: string;
  generatedVideoStoragePath?: string;
  generatedVideoBucket?: string;
}

export interface ExtendVideoNodeData extends BaseNodeData {
  prompt?: string;
  generatedVideo?: string | Blob;
  generatedVideoUrl?: string;
  generatedVideoStoragePath?: string;
  generatedVideoBucket?: string;
}

export interface LipSyncNodeData extends BaseNodeData {
  model?: 'creatify-aurora-2' | 'creatify-aurora';
  resolution?: '480p' | '720p' | '1080p';
  /** Face index (0 = A) for each line, in wiring order; a missing entry alternates. */
  turnSpeakers?: number[];
  lipSyncPendingJobId?: string;
  lipSyncPendingInputHash?: string;
  lipSyncProgress?: { completed: number; total: number };
  generatedVideo?: string | Blob;
  generatedVideoUrl?: string;
  generatedVideoStoragePath?: string;
  generatedVideoBucket?: string;
}

export interface VideoDecodeNodeData extends BaseNodeData {
  value: string;
}

export interface FrameExtractNodeData extends BaseNodeData {
  selector: 'first' | 'last' | 'timestamp';
  timestampSec?: number | null;
  outputWidth?: number;
  quality?: number;
  generatedImage?: string;
  generatedImageUrl?: string;
  sourceTimestampMs?: number;
  sourceAssetId?: string;
  sourceVersionId?: string;
  sourceAssetVersionId?: string;
}

export type HyperframesAgentNodeData = BaseNodeData & ContractHyperframesAgentNodeData;

// One placement on the Video Editor (timelineEditor) timeline. `sourceNodeId`
// references a member of the input pool (an image/video node wired into the
// node's `media-in` handle); a `video` placement trims that clip, an `image`
// placement holds it for `durationSec` as a still. Reorder/split are pure data:
// split duplicates the placement into two complementary trim ranges over the
// same source.
export interface TimelineItem {
  id: string;
  order: number;
  sourceNodeId: string;
  kind?: 'video' | 'image' | 'audio';
  trimStartSec?: number;
  trimEndSec?: number;
  // For image stills: how long the frame holds in the output (seconds).
  durationSec?: number;
  muteAudio?: boolean;
  // Per-clip audio gain (1 = unchanged, 0 = silent) and manual fade in/out
  // (seconds), applied in the render mixdown on top of any transition crossfade.
  volume?: number;
  audioFadeInSec?: number;
  audioFadeOutSec?: number;
  // Per-clip visual/audio effects (color, opacity, transform, Ken Burns, speed,
  // text). Applied identically in the CSS preview and the canvas export.
  effects?: ClipEffectSpec;
  // Transition INTO this clip from the previous one (the boundary before it).
  transition?: ClipTransition;
  // Absolute output start (seconds) for OVERLAY-track items, which float on top
  // of the base track at a fixed time. Ignored for base-track items (sequential).
  startSec?: number;
}

export type TimelineTrackKind = 'base' | 'overlay' | 'audio';

// A layer in the Video Editor. The base track is the main sequence; overlay
// tracks composite on top (picture-in-picture, logos, image/text overlays),
// each item placed at an absolute `startSec` and positioned via its transform.
export interface TimelineTrack {
  id: string;
  kind: TimelineTrackKind;
  items: TimelineItem[];
}

// A placeable member of the Video Editor input pool. Drives the editor's media
// bin. On the canvas each entry is a connected upstream image/video source node
// (hence `nodeId`); other hosts key it by their own source id.
export interface TimelineInputSource {
  nodeId: string;
  kind: 'video' | 'image' | 'audio';
  label: string;
  // Durable media.assets id when the source is Library-backed. Canvas node ids
  // are not asset ids; keeping both lets captioning and analysis use scoped
  // storage APIs without guessing from a React Flow id.
  sourceAssetId?: string;
  sourceVersionId?: string;
  previewUrl?: string;
  /** Deferred effects carried by a connected shader action's source media. */
  shaderStack?: ShaderStackV1;
  // Known source duration (seconds), when the host already has it. Absent on the
  // canvas, where the editor probes the preview URL for it instead.
  durationSec?: number;
}

/**
 * Fast Cut: its settings are contracts' `fastCutNodeDataSchema` (a node saved before a key
 * existed may lack it); the rest is what a server render filed onto the node.
 */
export type FastCutNodeData = BaseNodeData &
  Partial<ContractFastCutNodeData> & {
    generatedVideo?: string;
    generatedVideoUrl?: string;
    generatedVideoStoragePath?: string;
    generatedVideoBucket?: string;
    assetId?: string;
    assetVersionId?: string;
    renderOutputAssetId?: string;
    renderOutputAssetVersionId?: string;
    masterAssetId?: string | null;
    fastCutFps?: 30 | 60;
    fastCutCuts?: number;
    fastCutBpm?: number;
  };

export interface TimelineEditorNodeData extends BaseNodeData {
  /** Durable brand-shared production project bound to this Canvas node. */
  videoProjectId?: string;
  videoProductionSummary?: EditorProductionSummary;
  productionSeed?: {
    recipe: 'ugc_talking_head' | 'storyboard';
    objective: string;
    sourceScript?: string;
    aspectRatio: '9:16' | '16:9' | '1:1';
    references: Array<{
      nodeId: string;
      role: 'style' | 'character' | 'location' | 'product' | 'score' | 'ambience';
    }>;
    shots: Array<{
      id: string;
      order: number;
      title: string;
      brief: string;
      spokenLine?: string;
      subjectAction: string;
      cameraMove: string;
      inSceneEvent: string;
      continuity?: string;
      referenceIds?: string[];
      targetDurationSec: 4 | 6 | 8;
    }>;
  };
  videoProductionSeeded?: boolean;
  plannerCompositionId?: string;
  items: TimelineItem[];
  // Overlay layers composited over the base `items` track. Optional/additive so
  // existing single-track timelines keep working unchanged.
  overlayTracks?: TimelineTrack[];
  // Absolute-time music/voiceover lanes. Audio placements never enter the
  // visual base/overlay tracks; they join the renderer's single master mix.
  audioTracks?: TimelineTrack[];
  outputFormat?: 'mp4';
  videoCodec?: 'avc';
  audioCodec?: 'aac';
  // Export-preset id (utils/render/exportPresets) — resolution/aspect/bitrate for
  // the render. Absent = 'source' (keep the first clip's dimensions).
  exportPresetId?: string;
  // Reference marks (output seconds) on the ruler, for aligning cuts/overlays.
  markers?: number[];
  // Auto-captions (Gemini-transcribed, output-time words). When captionsEnabled,
  // the render burns them in and the preview shows them at the playhead.
  captionsEnabled?: boolean;
  captionCues?: CaptionCue[];
  captionWords?: CaptionWord[];
  captionStyle?: CaptionStyle;
  progress?: number;
  // Break-point gate: the workflow halts at this node until the human renders.
  // `committed` flips true once a render has been persisted this session, which
  // lets the scheduler resume downstream without re-rendering.
  committed?: boolean;
  generatedVideo?: string;
  generatedVideoUrl?: string;
  generatedVideoStoragePath?: string;
  generatedVideoBucket?: string;
  renderOutputAssetId?: string;
  /** The exact Library version the committed render registered; never the asset's head. */
  renderOutputAssetVersionId?: string;
  /**
   * A render that finished after the timeline changed (or the node left): safe in the Library,
   * named here, never promoted to `renderOutputAsset*`.
   */
  unappliedRenderAssetId?: string;
  /** Durable handoff from the Canvas agent to the browser-only renderer. */
  agentRenderRequest?: CanvasTimelineRenderRequest;
  unsupportedReason?: string;
}

/**
 * The organic Planner draft a canvas branch is bound to — found or created here.
 *
 * `targetUpdatedAt` is the optimistic-concurrency token every write carries: it is the
 * `updated_at` this node last saw, and the planner refuses a write against a stale one.
 * Platform and account are only settable while creating, because the canonical planner
 * field-edit funnel cannot move them once the row exists.
 */
export interface PlannerDraftNodeData extends BaseNodeData {
  mode?: 'find' | 'create';
  format: CanvasPublishingFormat;
  assetSlots?: CanvasPublishingSlot[];
  targetDraftId?: string;
  targetUpdatedAt?: string;
  targetTitle?: string;
  targetStatus?: string;
  targetFormat?: CanvasPublishingFormat;
  caption?: string;
  dayId?: string;
  timeOfDay?: string;
  platform?: string;
  platformAccountId?: string;
  /** Set once a save lands, so a downstream publish knows the row is real. */
  savedAt?: string;
  error?: string;
}

/** Post the upstream draft — now, or on the schedule the draft already carries. */
export interface OrganicPublishNodeData extends BaseNodeData {
  schedule?: 'now' | 'scheduled';
  publishedAt?: string;
  platformPostId?: string;
  error?: string;
}

export interface PublisherNodeData extends BaseNodeData {
  format: CanvasPublishingFormat;
  assetSlots?: CanvasPublishingSlot[];
  targetDraftId?: string;
  targetUpdatedAt?: string;
  targetTitle?: string;
  adAccountId?: string;
  campaignId?: string;
  campaignName?: string;
  adsetId?: string;
  adsetName?: string;
  targetAdId?: string;
  targetAdName?: string;
  expectedCreativeId?: string;
  confirmToken?: string;
  confirmationExpiresAt?: string;
  appliedCreativeId?: string;
  previousCreativeId?: string;
  replacementId?: string;
  paidReceipt?:
    | { operationId: string; status: 'PAUSED'; adId: string; creativeId: string; appliedAt: string }
    | { operationId: string; status: 'indeterminate' };
  publishedAt?: string;
}

export interface ApiRenderNodeData extends BaseNodeData {
  templateKey?: string | null;
  templateName?: string | null;
  contractHash?: string | null;
  variableDefinitions?: ApiRenderVariable[];
  /**
   * What the node itself holds for each variable — the typed field for a scalar, and for
   * a media slot the Library asset picked directly into it.
   *
   * Media slots can be filled two ways, wire OR pick, so this carries pins as well as
   * scalars. `ApiRenderInputValue` is the wire type verbatim rather than a narrower local
   * one: a value that cannot be sent is a value that should never have been stored.
   */
  variables: Record<string, ApiRenderInputValue>;
  /**
   * Pixel size of the artwork picked into each media slot, keyed by variable.
   *
   * Kept on the node so the placement check can run the instant someone chooses a photo,
   * rather than after a round trip. It is a CACHE of what the Library already knows — the
   * server looks the same numbers up by asset id at preflight and its answer is the one that
   * gets frozen — so a stale or missing entry costs a preview, never a wrong render.
   *
   * Absent for a wired slot: the edge carries an asset id, not a size, and inventing one
   * would draw a box at the wrong scale. Those read "measured at Prepare" until the server
   * answers, and if the server cannot either, the frame goes to the judge.
   */
  assetDims?: Record<string, { w: number; h: number }>;
  /** The workspace this node renders into. Absent means the brand's default binding. */
  bindingId?: string | null;
  /**
   * The rest of the template's contract, as fetched.
   *
   * Stored alongside `variableDefinitions` rather than refetched by every consumer: the node
   * draws the layout, the inspector lists the fonts, and both survive a reload this way. All
   * absent on the legacy-reflection arm, which knows none of it.
   */
  templateLayout?: ApiRenderTemplateContract['layout'];
  templateFonts?: ApiRenderTemplateContract['fonts'];
  templateRatios?: string[];
  contractSource?: 'template_forge' | 'legacy_reflection' | null;
  /** The Library asset this template was promoted from, for the fonts push. */
  templateSourceAssetId?: string | null;
  delivery?: {
    action: 'create';
    adAccountId?: string;
    campaignId?: string;
    campaignName?: string;
    adsetId?: string;
    adsetName?: string;
    adStatus: 'PAUSED';
  } | null;
  status: 'idle' | 'prepared' | 'submitting' | 'queued' | 'rendering' | 'finished' | 'failed';
  latestJobId?: string;
  /**
   * Meta delivery is OPT-IN. A render that lands in the brand's library and nowhere
   * else is the common case, and the backend has always allowed it (`delivery` is
   * optional at preflight). Absent means off, so no saved node needs a migration.
   */
  deliveryEnabled?: boolean;
  /** The saved input set currently driving this node, if any. */
  inputSetId?: string | null;
  /** The sets selected for a multi-set batch. */
  batchInputSetIds?: string[];
  /**
   * Every job this node has launched. The ONLY durable handle a batch will ever get:
   * `media.ad_render_jobs` has no batch column and `POST /batches` returns its job
   * list exactly once, so a remount without this loses the batch entirely.
   */
  jobIds?: string[];
  /**
   * The latest job's finished outputs, kept on the node so a render survives a
   * remount before the job fetch lands.
   *
   * The URL is deliberately NOT persisted. Both the fleet URL and the library-signed
   * one the backend now prefers expire, so a saved copy renders a broken preview on
   * every later open. Only the durable descriptor is kept; the displayable URL always
   * comes from the live job DTO.
   */
  latestOutputs?: Array<
    Pick<ApiRenderOutput, 'id' | 'kind' | 'fileName' | 'assetId' | 'versionId'>
  >;
}

// One clip in an Omni node's variation micro-library. The first is the
// 'Original' generate; each subsequent one is an edit branched from the then-
// active variation (its interactionId threads the next edit's
// previous_interaction_id). Durable coords let the whole library re-sign on load.
export interface OmniVariation {
  id: string;
  label: string;
  instruction?: string;
  videoUrl?: string;
  storagePath?: string;
  bucket?: string;
  interactionId?: string;
  parentInteractionId?: string;
  status: 'pending' | 'done' | 'error';
  error?: string;
  createdAt: number;
}

// Gemini Omni Flash node: generate a clip, then conversationally edit it into
// variations. Unlike VideoGen (handle-wired, single output), the editing is
// in-node and the output is a selectable micro-library. The durable generated*
// fields MIRROR the active variation so setNodeOutput / rehydrateWorkflowMedia /
// downstream video consumers work unchanged.
export interface OmniGenNodeData extends BaseNodeData {
  model: 'gemini-omni-flash';
  prompt: string;
  aspectRatio?: '16:9' | '9:16';
  skillIds?: string[];
  brandBookPieces?: BrandBookPieceKind[];
  /**
   * Which v2 creative-direction pieces reach the COMPILER for this generation.
   *
   * A different switch from `brandBookPieces` above, not a rename. That one selects legacy
   * brand-book sections rendered from `brand_tokens`; this one selects which approved
   * BrandDirection rules the compiler and its gates see. The two vocabularies share no
   * member, so both are carried.
   *
   * Tri-state, matching the Backend: `undefined` = everything the plan admits, `[]` = no
   * brand direction at all, a list narrows.
   */
  brandDirectionPieces?: BrandDirectionPiece[];
  /**
   * Which sections of the brand's uploaded design system apply to this generation.
   *
   * Tri-state, matching the Backend: `undefined` = no preference, and the Backend resolves
   * it from the system's own rigor tier (`sectionsForTier`) rather than a fixed default;
   * `[]` = off; a list narrows. A third switch alongside the two above, because a design
   * system is a third source with its own vocabulary.
   */
  designSystemSections?: DesignSection[];
  /**
   * Output resolution for the turn. 360p is the draft tier — markedly faster and
   * cheaper — and 4k is the delivery master; the service enforces the set.
   */
  resolution?: '360p' | '720p' | '1080p' | '4k';
  /**
   * What a turn does with a clip wired into `ref-video`: change it in place, or
   * continue it. Meaningless with nothing wired in, which is why it is optional
   * rather than defaulted into every node.
   */
  videoTask?: 'edit' | 'extend';
  variations?: OmniVariation[];
  activeVariationId?: string;
  previousInteractionId?: string;
  generatedVideo?: string | Blob;
  generatedVideoUrl?: string;
  generatedVideoStoragePath?: string;
  generatedVideoBucket?: string;
}

// ---------------------------------------------------------------------------
// Canvas V3 node payloads
// ---------------------------------------------------------------------------

/**
 * One deterministic operation from the contracts action catalog.
 *
 * ONE data shape for all 32 ops, and one output bag rather than a per-modality field:
 * the emitted modality belongs to the OP (`ACTION_DEFS[actionId].output`), not to the
 * node type. The node type's `producesMedia` flag says `true` because most ops emit
 * media — keying anything off it would make a `text.findReplace` node a media producer.
 *
 * `actionId: null` is a deliberately inert node: contracts gives it no handles and
 * refuses every connection until an op is chosen.
 */
export interface ActionNodeData extends BaseNodeData {
  actionId: ActionId | null;
  /** Validated against `ACTION_DEFS[actionId].config` at run time, never at write time. */
  config: Record<string, unknown>;
  /**
   * File this node's durable output into the Library (Canvas partition).
   * Off by default: bytes still persist so the graph can wire after reload.
   */
  keep?: boolean;
  generatedImage?: string;
  generatedImageUrl?: string;
  generatedImageStoragePath?: string;
  generatedImageBucket?: string;
  generatedVideo?: string | Blob;
  generatedVideoUrl?: string;
  generatedVideoStoragePath?: string;
  generatedVideoBucket?: string;
  renderOutputAssetId?: string;
  renderOutputAssetVersionId?: string;
  /** Persisted when a shader action defers baking so manual editors can consume it. */
  shaderStack?: ShaderStackV1;
  /** A text op's output. Same field a `string` node uses, so consumers need no new case. */
  value?: string;
  /** How many items the last `collection` output carried. */
  collectionCount?: number;
  collectionItemType?: 'text' | 'image' | 'video';
  /** Every item of that collection as a renderable src — see `collectionPreviewSrcs`. */
  collectionItems?: string[];
  /** Durable ordered pointers for re-signing a saved media collection. */
  collectionAssets?: Array<{
    type: 'image' | 'video';
    mimeType: string;
    storagePath: string;
    storageBucket: string;
    assetId: string;
    assetVersionId: string;
  }>;
}

/** A list of inputs the nodes downstream of it run once per item. Capped at 100. */
export interface BatchNodeData extends BaseNodeData {
  items: BatchItem[];
  /** One kind per batch — mixing images and videos makes "run per item" ambiguous. */
  itemType: BatchItemKind | null;
  combine: BatchCombine;
  /** How a wired string source is cut into items. Persisted, so the node reloads the
   *  way it was left; both fields were read off `data` and never declared, which meant
   *  they type-checked only because `BaseNodeData` widens to `Record<string, unknown>`. */
  splitMode?: 'newline' | 'comma' | 'custom';
  splitSeparator?: string;
}

/** The cut as editable JSON: an ordered list of shots, each with its exact duration (plan 079).
 *  `sequence` is whatever was stored; the node validates it with the contracts schema. */
export interface DirectionNodeData extends BaseNodeData {
  sequence: unknown;
}

/** Splices the clips of its wired direction, in direction order. The run writes
 *  `resolvedShots` (storage coordinates) and `musicAssetId`; the re-sign pass fills
 *  `resolvedShotUrls`. The sound settings are the node's own; absent reads as the defaults. */
export interface SequenceNodeData
  extends BaseNodeData,
    Partial<SequenceRunData>,
    Partial<SequenceSoundSettings> {
  /** Signed clip URL per shot id. Runtime only: expires, stripped on save. */
  resolvedShotUrls?: Record<string, string>;
  generatedVideo?: string | Blob;
  generatedVideoUrl?: string;
  generatedVideoStoragePath?: string;
  generatedVideoBucket?: string;
}

/** Identity pass-through. The fan-out is many edges off one output, not many handles. */
export interface RouterNodeData extends BaseNodeData {
  /** Stamped from contracts' `routerLockedType` on first connect; pins the modality. */
  lockedType: StudioEmittedModality | null;
  generatedImage?: string;
  generatedImageUrl?: string;
  generatedImageStoragePath?: string;
  generatedImageBucket?: string;
  generatedVideo?: string | Blob;
  generatedVideoUrl?: string;
  generatedVideoStoragePath?: string;
  generatedVideoBucket?: string;
  renderOutputAssetId?: string;
  renderOutputAssetVersionId?: string;
  value?: string;
  collectionCount?: number;
  collectionItemType?: 'text' | 'image' | 'video';
  collectionItems?: string[];
  collectionAssets?: ActionNodeData['collectionAssets'];
}

/** Terminal writer. The runtime lands in Wave 3; the shape is declared here. */
export interface ExportNodeData extends BaseNodeData {
  /** Null until there is an input — the legal formats for a still and a clip differ. */
  format: string | null;
}

/** A saved brand Element, as a reusable reference. Runtime lands with the elements shell. */
export interface ElementNodeData extends BaseNodeData {
  elementId: string | null;
  elementName?: string;
  elementCategory?: string;
  useIntent?: ElementUseIntent;
  previewUrl?: string;
  motionUrl?: string;
  assetId?: string;
  referenceType?: ImageReferenceType;
  /** The Element's `/slug` style defaults, refreshed with its sources before every run. */
  styleSlugs?: string[];
}

/** One section of the brand design system, emitted as a reference. */
export interface DesignRefNodeData extends BaseNodeData {
  section: DesignSection | null;
  mode: 'image' | 'text' | 'both';
}

/**
 * Reversible tone for one photo layer, applied to its source pixels before shader effects.
 *
 * Its own field, not `ClipEffectSpec.adjustments`: those are CSS filter values for clips,
 * with no highlights or shadows. A value at 0 is left out, and a layer with every value at 0
 * has no `tone` at all. The curve is defined in `utils/layers/layerTone.ts`.
 */
export interface LayerTone {
  version: 1;
  /** Stops of light, -2..2. */
  exposure?: number;
  /** -1..1, around mid grey. */
  contrast?: number;
  /** -1..1. Negative darkens the bright end. */
  highlights?: number;
  /** -1..1. Positive lifts the dark end. */
  shadows?: number;
}

/**
 * One placed still in the Layer Editor document.
 *
 * This schema is the BINDING amendment from `docs/research/aep-interop.md` §4.3 and
 * deliberately does NOT reuse `ClipTransform`. `ClipTransform` pivots about the frame
 * centre with fraction-of-frame offsets and a scalar scale — fine for a single clip
 * filling the frame, a real bug for N independently placed layers, and an
 * unrecoverable migration once documents are stored. Every field below is chosen so a
 * future AEP importer is a pure function with no schema change.
 */
export interface LayerEditorLayer {
  /** Stable and opaque. Never derived from `name`: AE does not enforce unique names. */
  id: string;
  /**
   * Human label, defaulted from the source file name and preserved VERBATIM through
   * import/export — it is the join key an AE-side template binds by. Collisions are a
   * UI warning, never a data correction.
   */
  name: string;
  /**
   * Upstream canvas node feeding this layer's pixels.
   *
   * OPTIONAL since layers can also come from a dropped, pasted or picked file, which has
   * no node behind it — those carry `sourceBucket`/`sourceStoragePath` instead. A layer
   * with both prefers the node: its ref is a live generator output that must follow a
   * regenerate, while the stored asset is a fixed snapshot.
   */
  sourceNodeId?: string;
  sourceAssetId?: string;
  sourceVersionId?: string;
  /** Durable, re-signable coordinates for a file-sourced layer. Never a data: URL — the
   * layer document lives inside the canvas JSON blob, which strips base64 on save. */
  sourceBucket?: string;
  sourceStoragePath?: string;
  /** Intrinsic pixel size of the source, as measured. Needed to resolve `anchor`. */
  sourceWidth: number;
  sourceHeight: number;
  /**
   * Pivot for rotation and scale, in this layer's OWN source pixels, origin at the
   * source's top-left. Defaults to the source centre. AE calls it the Anchor Point.
   */
  anchor: { x: number; y: number };
  /**
   * Where `anchor` lands, in COMPOSITION pixels: origin at the frame's top-left, +x
   * right, +y DOWN. Not a fraction — resizing the frame must not move a layer.
   */
  position: { x: number; y: number };
  /** Multiplier, 1 = 100%. Negative flips that axis; there is no separate flip field. */
  scale: { x: number; y: number };
  /** Degrees clockwise, about `anchor`. */
  rotation: number;
  /** 0..1, matching `globalAlpha` and `ClipEffectSpec.opacity`. AE stores 0..100. */
  opacity: number;
  /** Optional composition duration for Motion mode. */
  durationSec?: number;
  /** Clip-local keys sampled by `sampledLayer`. */
  keyframes?: Array<{
    id: string;
    property: 'position.x' | 'position.y' | 'scale.x' | 'scale.y' | 'rotation' | 'opacity';
    timeSec: number;
    value: number;
    interpolation?: 'hold' | 'linear' | 'bezier' | 'spring';
    easing?: { x1: number; y1: number; x2: number; y2: number };
    spring?: { bounce: number };
  }>;
  /** The existing seven-value union. Do NOT widen to AE's ~38 — see aep-interop §4.4. */
  blendMode: BlendMode;
  /** Curated per-layer effects, rendered by the shared vgpu preview/export path. */
  effects?: ClipEffectSpec;
  /** Absent means the photo is untouched. Never moves `anchor` or the source size. */
  tone?: LayerTone;
  details?: import('@continuum/contracts').LayerDetails;
  visible: boolean;
  locked: boolean;
}

/** Runtime lands in Wave 4; the stored model is declared now so it never migrates. */
export interface LayerEditorNodeData extends BaseNodeData {
  /** Composition pixels. Default 2048x2048, max 4096x4096. */
  frame: { width: number; height: number };
  /** Paint order, BOTTOM-FIRST. The layers panel renders it reversed. No zIndex field. */
  layers: LayerEditorLayer[];
  /** `#rrggbb` behind every layer. Absent is TRANSPARENT, which remains the default. */
  background?: string;
  generatedImage?: string;
  generatedImageUrl?: string;
  // Durable coordinates persistLayerComposite writes — declared so the executor's
  // output projection reads typed strings, not index-signature unknowns.
  generatedImageStoragePath?: string;
  generatedImageBucket?: string;
  renderOutputAssetId?: string;
  renderOutputAssetVersionId?: string;
}

export type StudioNodeData =
  | StringNodeData
  | ActionNodeData
  | BatchNodeData
  | DirectionNodeData
  | SequenceNodeData
  | RouterNodeData
  | ExportNodeData
  | ElementNodeData
  | DesignRefNodeData
  | LayerEditorNodeData
  | NanoGenNodeData
  | VideoGenNodeData
  | OmniGenNodeData
  | ExtendVideoNodeData
  | LipSyncNodeData
  | TimelineEditorNodeData
  | FastCutNodeData
  | PlannerDraftNodeData
  | OrganicPublishNodeData
  | PublisherNodeData
  | ApiRenderNodeData
  | ImageNodeData
  | VideoNodeData
  | AudioNodeData
  | DocumentNodeData
  | VideoDecodeNodeData
  | FrameExtractNodeData
  | HyperframesAgentNodeData;
export type StudioNode = Node & { data: StudioNodeData };

export type ExecutionStatus = 'idle' | 'running' | 'awaiting' | 'completed' | 'failed';
export interface NodeExecutionState {
  status: ExecutionStatus;
  output?: any;
  error?: string;
}
