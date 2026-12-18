// Shared types for chat-based image/video generation in AI Studio.
// SupportedModel is kept in sync with MODEL_CATALOG in @continuum/contracts.

import type {
  BrandBookPieceKind,
  BrandDirectionPiece,
  DesignSection,
  ExternalImageOptions,
  ImageSize,
  NanoBanana3Options,
} from '@continuum/contracts';

export type SupportedModel =
  | 'nano-banana'
  | 'gemini-nano-banana-3'
  | 'gemini-3-pro-image'
  | 'veo-3-1'
  | 'veo-3-1-fast'
  | 'veo-3-1-lite'
  | 'kling-omni'
  | 'sora-2';

// Models accepted by the backend generation services (may include provider-specific aliases).
export type SupportedBackendModel =
  | SupportedModel
  | 'veo-3.1-generate-preview'
  | 'veo-3.1-fast-generate-preview'
  | 'veo-3.1-lite-generate-preview'
  | 'kling-omni'
  | 'gemini-2.5-flash-image';

/** The chat image models that take a size and keep an edit chain: Nano Banana 3, and Pro (legacy). */
export const isSizedChatImageModel = (model: string | undefined): boolean =>
  model === 'gemini-nano-banana-3' || model === 'gemini-3-pro-image';

/** The canvas id whose size ladder a sized chat model offers. */
export const chatImageCanvasModel = (model: string | undefined) =>
  model === 'gemini-nano-banana-3' ? ('nano-banana-3' as const) : ('nano-banana-pro' as const);

export const modelMediumMap: Record<SupportedModel, 'image' | 'video'> = {
  'nano-banana': 'image',
  'gemini-nano-banana-3': 'image',
  'gemini-3-pro-image': 'image',
  'veo-3-1': 'video',
  'veo-3-1-fast': 'video',
  'veo-3-1-lite': 'video',
  'kling-omni': 'video',
  'sora-2': 'video',
};

export type RefImage = {
  id: string;
  name?: string;
  path: string;
  mime: string;
  base64: string;
  originalBase64?: string;
  originalMime?: string;
  markupLayer?: string;
  weight?: number;
  referenceType?: 'asset' | 'style'; // Veo reference_images
};

export type RefVideo = {
  id: string;
  name?: string;
  mime: string;
  base64: string;
  filename?: string;
};

export type ChatImageRequestPayload = {
  brandProfileId: string;
  model: SupportedModel;
  medium: 'image' | 'video';
  prompt: string;
  negativePrompt?: string;
  aspectRatio: string;
  resolution?: string;
  imageSize?: ImageSize;
  referenceVideo?: RefVideo;
  durationSeconds?: 4 | 6 | 8;
  seed?: number;
  cfgScale?: number;
  steps?: number;
  refs?: RefImage[];
  firstFrame?: RefImage;
  lastFrame?: RefImage;
};

export type ChatImageHistoryItem = {
  id: string;
  model: SupportedModel;
  medium: 'image' | 'video';
  prompt: string;
  aspectRatio: string;
  createdAt: string;
  thumbBase64: string;
  fullBase64?: string;
  videoUrl?: string;
  posterBase64?: string;
  meta?: Record<string, unknown>;
};

export type StreamEvent =
  | { type: 'status'; status: 'queued' | 'processing' | 'completed' | 'failed' }
  | { type: 'progress'; pct: number; etaMs?: number }
  | { type: 'chunk'; base64: string }
  | { type: 'thumbnail'; base64: string }
  | {
      type: 'done';
      base64?: string;
      videoUrl?: string;
      posterBase64?: string;
      meta?: Record<string, unknown>;
    }
  | { type: 'error'; message: string };

export type StreamState = {
  status: 'idle' | 'starting' | 'streaming' | 'done' | 'error';
  progressPct?: number;
  etaMs?: number;
  currentBase64?: string;
  posterBase64?: string;
  thumbBase64?: string;
  videoUrl?: string;
  error?: string;
  lastEvent?: StreamEvent;
};

export type ChatConversationTurn = {
  role: 'user' | 'assistant';
  content: string;
};

export type BackendGeminiContent = {
  role: 'user' | 'model';
  parts: Array<{ text: string }>;
};

// Payload we send to the backend generation endpoints (snake_case; model may use provider-specific aliases).
export type BackendChatImageRequestPayload = {
  brand_id: string;
  model: SupportedBackendModel;
  medium: 'image' | 'video';
  prompt: string;
  aspect_ratio: string;
  resolution?: string;
  duration_seconds?: '4' | '6' | '8';
  generate_audio?: boolean;
  image_size?: ImageSize;
  image_options?: ExternalImageOptions;
  reference_images?: {
    data?: string;
    image_url?: string;
    storage_bucket?: string;
    storage_path?: string;
    mime_type: string;
    filename?: string;
    weight?: number;
    referenceType?: 'asset' | 'style';
  }[];
  first_frame?: { data?: string; image_url?: string; mime_type: string; filename?: string };
  last_frame?: { data?: string; image_url?: string; mime_type: string; filename?: string };
  reference_video?: {
    data?: string;
    video_url?: string;
    mime_type: string;
    filename?: string;
  };
  image_references?: { data?: string; image_url?: string; mime_type: string; filename?: string }[];
  negative_prompt?: string;
  num_images?: number;
  // Creative-direction skill ids; the Backend folds their directives into the prompt.
  skill_ids?: string[];
  // Brand-book pieces tagged on the node; the Backend renders them into an
  // authoritative forced block.
  brand_book_pieces?: BrandBookPieceKind[];
  // v2 creative-direction pieces reaching the COMPILER and its gates. A different switch
  // from `brand_book_pieces` above — the two vocabularies share no member. Tri-state:
  // absent = everything the plan admits, [] = no brand direction, a list narrows.
  brand_direction_pieces?: BrandDirectionPiece[];
  // Sections of the brand's uploaded design system. A third switch again, with its own
  // vocabulary. Tri-state: absent = the Backend resolves it from the system's rigor tier,
  // [] = off, a list narrows.
  design_system_sections?: DesignSection[];
  // Library ids of the reference creatives; the Backend folds what they earned into
  // the prompt as <asset_performance>.
  reference_asset_ids?: string[];
  seed?: number;
  cfg_scale?: number;
  steps?: number;
  continue_from?: { data: string; mime_type: string }[];
  history?: { role: 'user' | 'assistant'; content: string }[];
  reset?: boolean;
  mask_image?: {
    data?: string;
    image_url?: string;
    storage_bucket?: string;
    storage_path?: string;
    mime_type: string;
  };
} & NanoBanana3Options;

/**
 * The body `/ai-studio/extend-video` actually parses.
 *
 * The clip rides on `reference_video`, as BYTES. This used to say `video`, and to allow
 * a `{ uri }` alternative the endpoint has no field for — so every extension of a clip
 * wired from the Library 400'd with `path:["reference_video"] … received undefined`
 * while the canvas showed the clip plainly connected (#291).
 */
export type BackendExtendVideoRequestPayload = {
  service: string;
  model: SupportedBackendModel | string;
  prompt: string;
  brand_id: string;
  aspect_ratio?: string;
  resolution?: string;
  reference_video: { data: string; mime_type: string; filename?: string };
};
