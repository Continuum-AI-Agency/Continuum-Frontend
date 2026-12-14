import { z } from 'zod';
import {
  type LibraryAspectRatioBin,
  libraryAspectRatioBin,
  libraryAspectRatioBinSchema,
} from './aspect-ratio';
import type {
  DetectedObject,
  MediaAsset,
  MediaKind,
  MediaReviewStatus,
  MediaSource,
  MediaStatus,
  VideoCreativeInsights,
} from './asset';
import {
  type AssetPreview,
  type AssetPreviewState,
  type AssetRenditionRole,
  MASTER_RENDITION_ROLE_PATTERN,
} from './asset-renditions';
import type { AssetIntegrityState } from './creative-operations';
import type { LibraryMaster } from './library-playback';
import { displayDerivativeKey, type SignablePath } from './library-signing';
import {
  type DynamicRange,
  MEDIA_ASSET_TECHNICAL_COLUMNS,
  type MediaAssetTechnicalFields,
} from './media-info';

/**
 * A media.assets row as the Library reads it, and the one mapper from it to the MediaAsset the
 * grid, the detail view and the share page draw. The Backend's Library routes and the Frontend's
 * server pages both map through here, so a card is the same object whichever side built it.
 * (metadataSearch.ts keeps the narrower agent-search row: it reads the transcript columns this
 * row leaves out, and normalizes tags and boxes for a model rather than a person.)
 */
export type LibraryAssetRow = {
  id: string;
  brand_id: string;
  created_by: string | null;
  kind: MediaKind;
  bucket: string;
  storage_path: string;
  file_name: string;
  mime_type: string;
  size_bytes: number | null;
  width: number | null;
  height: number | null;
  aspect_ratio?: LibraryAspectRatioBin | null;
  duration_ms: number | null;
  source: MediaSource;
  origin_ref: Record<string, unknown> | null;
  status: MediaStatus;
  // Optional so payloads and fixtures written before the columns existed still typecheck; the
  // mapper defaults them ('none' / null).
  review_status?: MediaReviewStatus;
  review_state_id?: string | null;
  head_version_id?: string | null;
  integrity_state?: AssetIntegrityState;
  checksum?: string | null;
  progress_step: string | null;
  error_code: string | null;
  error_message: string | null;
  title: string | null;
  description: string | null;
  tags: string[] | null;
  ad_creative_analysis: Record<string, unknown> | null;
  detected_objects: Record<string, unknown>[] | null;
  video_insights?: VideoCreativeInsights | null;
  /** Poster image inside the asset's own bucket. */
  thumbnail_path?: string | null;
  embedding_model: string | null;
  // Stored generated boolean (embedding_image is not null), so list and search reads never pull
  // the 1408-dim vector.
  has_image_embedding: boolean;
  embedding_image?: unknown | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  notes?: string | null;
} & Partial<LibraryAssetTechnicalRow>;

/** The head version's probe, as media.assets stores it (MEDIA_ASSET_TECHNICAL_COLUMNS). */
export type LibraryAssetTechnicalRow = {
  video_codec: string | null;
  frame_rate: number | string | null;
  bit_rate: number | null;
  video_bit_rate: number | null;
  color_space: string | null;
  dynamic_range: DynamicRange | null;
  bit_depth: number | null;
  has_alpha: boolean | null;
  start_timecode: string | null;
  end_timecode: string | null;
  audio_codec: string | null;
  audio_bit_rate: number | null;
  audio_channels: number | null;
  audio_sample_rate: number | null;
  audio_bit_depth: number | null;
  page_count: number | null;
  has_location: boolean | null;
  media_probed_at: string | null;
  media_probe_error: string | null;
};

/**
 * Every media.assets column the Library maps EXCEPT the heavy vectors (embedding_text
 * vector(1536), embedding_image vector(1408)) and the transcript, which the detail view reads on
 * its own. Use this instead of select("*") on list and search reads.
 */
export const LIBRARY_ASSET_SELECT =
  'id, brand_id, created_by, kind, bucket, storage_path, file_name, mime_type, ' +
  'size_bytes, width, height, aspect_ratio, duration_ms, source, origin_ref, status, ' +
  'review_status, review_state_id, head_version_id, integrity_state, checksum, ' +
  'progress_step, error_code, error_message, title, description, tags, ' +
  'ad_creative_analysis, detected_objects, video_insights, thumbnail_path, embedding_model, has_image_embedding, ' +
  'created_at, updated_at, deleted_at, notes, ' +
  Object.values(MEDIA_ASSET_TECHNICAL_COLUMNS).join(', ');

function parseDetectedObjects(raw: Record<string, unknown>[] | null): DetectedObject[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item) => {
    if (typeof item !== 'object' || item === null) return [];
    const label = typeof item.label === 'string' ? item.label : null;
    if (!label) return [];
    const box = item.box;
    const parsedBox =
      box && typeof box === 'object'
        ? {
            x: Number((box as Record<string, unknown>).x ?? 0),
            y: Number((box as Record<string, unknown>).y ?? 0),
            width: Number((box as Record<string, unknown>).width ?? 0),
            height: Number((box as Record<string, unknown>).height ?? 0),
          }
        : null;
    const confidence = typeof item.confidence === 'number' ? item.confidence : null;
    return [{ label, confidence, box: parsedBox }];
  });
}

// numeric(8,3) can arrive as a string on some PostgREST paths.
function numberOrNull(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function rowToTechnicalFields(row: LibraryAssetRow): MediaAssetTechnicalFields {
  return {
    videoCodec: row.video_codec ?? null,
    frameRate: numberOrNull(row.frame_rate),
    bitRate: numberOrNull(row.bit_rate),
    videoBitRate: numberOrNull(row.video_bit_rate),
    colorSpace: row.color_space ?? null,
    dynamicRange: row.dynamic_range ?? null,
    bitDepth: row.bit_depth ?? null,
    hasAlpha: row.has_alpha ?? null,
    startTimecode: row.start_timecode ?? null,
    endTimecode: row.end_timecode ?? null,
    audioCodec: row.audio_codec ?? null,
    audioBitRate: numberOrNull(row.audio_bit_rate),
    audioChannels: row.audio_channels ?? null,
    audioSampleRate: row.audio_sample_rate ?? null,
    audioBitDepth: row.audio_bit_depth ?? null,
    pageCount: row.page_count ?? null,
    hasLocation: row.has_location ?? null,
    mediaProbedAt: row.media_probed_at ?? null,
    mediaProbeError: row.media_probe_error ?? null,
  };
}

export function rowToMediaAsset(
  row: LibraryAssetRow,
  signedUrl?: string | null,
  thumbnailUrl?: string | null,
): MediaAsset {
  const groupId = (row.origin_ref as { groupId?: unknown } | null)?.groupId;
  const aspectRatio = libraryAspectRatioBinSchema.safeParse(row.aspect_ratio);
  return {
    id: row.id,
    brandId: row.brand_id,
    createdBy: row.created_by,
    kind: row.kind,
    bucket: row.bucket,
    storagePath: row.storage_path,
    fileName: row.file_name,
    mimeType: row.mime_type,
    sizeBytes: row.size_bytes,
    width: row.width,
    height: row.height,
    aspectRatio: aspectRatio.success
      ? aspectRatio.data
      : libraryAspectRatioBin(row.width, row.height),
    durationMs: row.duration_ms,
    source: row.source,
    originRef: row.origin_ref,
    groupId: typeof groupId === 'string' ? groupId : null,
    status: row.status,
    reviewStatus: row.review_status ?? 'none',
    reviewStateId: row.review_state_id ?? null,
    headVersionId: row.head_version_id ?? null,
    integrityState: row.integrity_state ?? 'unknown',
    checksum: row.checksum ?? null,
    title: row.title,
    description: row.description,
    tags: row.tags ?? [],
    detectedObjects: parseDetectedObjects(row.detected_objects),
    adCreativeAnalysis: row.ad_creative_analysis
      ? (row.ad_creative_analysis as MediaAsset['adCreativeAnalysis'])
      : null,
    videoInsights: row.video_insights ?? null,
    thumbnailPath: row.thumbnail_path ?? null,
    embeddingModel: row.embedding_model,
    hasImageEmbedding: row.has_image_embedding,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    signedUrl: signedUrl ?? null,
    thumbnailUrl: thumbnailUrl ?? null,
    notes: row.notes ?? null,
    ...rowToTechnicalFields(row),
  };
}

/**
 * Row + the batch-signing map (keyed by storage path) -> a fully signed asset. The poster lives in
 * the SAME bucket as the asset, so one signing pass over assetSignablePaths(rows) covers both; an
 * image with no poster gets its display derivative as the thumbnail.
 */
export function rowToSignedMediaAsset(
  row: LibraryAssetRow,
  signedUrls: ReadonlyMap<string, string>,
  preview?: AssetPreview | null,
): MediaAsset {
  const thumbnailPath = row.thumbnail_path ?? null;
  const asset = rowToMediaAsset(
    row,
    signedUrls.get(row.storage_path) ?? null,
    signedUrls.get(thumbnailPath ?? displayDerivativeKey(row.storage_path)) ?? null,
  );
  return preview === undefined ? asset : { ...asset, preview };
}

// --- Renditions -------------------------------------------------------------

export type AssetRenditionRow = {
  id: string;
  brand_id: string;
  asset_id: string;
  asset_version_id: string;
  role: AssetRenditionRole;
  state: AssetPreviewState;
  bucket: string | null;
  storage_path: string | null;
  mime_type: string | null;
  width: number | null;
  height: number | null;
  duration_ms: number | null;
  error_code: string | null;
  created_at: string;
  updated_at: string;
};

export const ASSET_RENDITION_SELECT =
  'id, brand_id, asset_id, asset_version_id, role, state, bucket, storage_path, mime_type, width, height, duration_ms, error_code, created_at, updated_at';

// What the Library shows. A video's sampled frames (first/last/frame_N) exist only to feed its
// visual embedding; loading them would sign up to eight unused URLs per video card.
export const DISPLAYED_RENDITION_ROLES: AssetRenditionRole[] = [
  'thumbnail',
  'poster',
  // A 3D model's card image, rendered by the viewer on first open.
  'model_poster',
  'preview_image',
  'preview_video',
];

export function renditionSignablePaths(rows: readonly AssetRenditionRow[]): SignablePath[] {
  return rows.flatMap((row) =>
    row.state === 'ready' && row.bucket && row.storage_path
      ? [{ bucket: row.bucket, path: row.storage_path, version: row.updated_at }]
      : [],
  );
}

const CARD_ROLES: AssetRenditionRole[] = ['thumbnail', 'poster', 'model_poster', 'preview_image'];

export function buildAssetPreview(
  asset: Pick<
    LibraryAssetRow,
    'kind' | 'head_version_id' | 'storage_path' | 'mime_type' | 'width' | 'height' | 'duration_ms'
  >,
  renditions: readonly AssetRenditionRow[],
  signedUrls: ReadonlyMap<string, string>,
): AssetPreview | null {
  const versionId = asset.head_version_id;
  if (!versionId) return null;
  const exact = renditions.filter((row) => row.asset_version_id === versionId);
  const ready = CARD_ROLES.flatMap((role) => exact.filter((row) => row.role === role)).find(
    (row) => row.state === 'ready',
  );
  if (ready) {
    return {
      assetVersionId: versionId,
      state: 'ready',
      kind: ready.mime_type?.startsWith('video/') ? 'video' : 'image',
      renditionId: ready.id,
      role: ready.role,
      mimeType: ready.mime_type,
      width: ready.width,
      height: ready.height,
      durationMs: ready.duration_ms,
      signedUrl: ready.storage_path ? (signedUrls.get(ready.storage_path) ?? null) : null,
      errorCode: null,
    };
  }
  const explicit = exact[0];
  if (explicit) {
    return {
      assetVersionId: versionId,
      state: explicit.state,
      kind: null,
      renditionId: explicit.id,
      role: explicit.role,
      signedUrl: null,
      errorCode: explicit.error_code,
    };
  }
  if (asset.kind === 'image' || asset.kind === 'video') {
    return {
      assetVersionId: versionId,
      state: signedUrls.has(asset.storage_path) ? 'ready' : 'failed',
      kind: asset.kind,
      role: null,
      mimeType: asset.mime_type,
      width: asset.width,
      height: asset.height,
      durationMs: asset.duration_ms,
      signedUrl: signedUrls.get(asset.storage_path) ?? null,
    };
  }
  return {
    assetVersionId: versionId,
    state: 'unsupported',
    kind: null,
    signedUrl: null,
    errorCode: 'no_preview_rendition',
  };
}

// --- Carousels --------------------------------------------------------------

// A cover row (slideIndex 0 of a saved carousel) records its full ordered slide index under
// origin_ref.slides; the grid pages through it as the transient, signed `carousel` field.
interface StoredSlideRef {
  slideIndex: number;
  assetId: string | null;
  assetVersionId: string | null;
  kind: 'image' | 'video';
  bucket: string;
  storagePath: string;
}

/** origin_ref.slides, parsed defensively (untyped jsonb); malformed entries are dropped. */
export function coverSlideRefs(row: Pick<LibraryAssetRow, 'origin_ref'>): StoredSlideRef[] {
  const slides = (row.origin_ref as { slides?: unknown } | null)?.slides;
  if (!Array.isArray(slides)) return [];
  return slides
    .flatMap((entry): StoredSlideRef[] => {
      if (!entry || typeof entry !== 'object') return [];
      const r = entry as Record<string, unknown>;
      const slideIndex = typeof r.slideIndex === 'number' ? r.slideIndex : null;
      const kind = r.kind === 'video' ? 'video' : r.kind === 'image' ? 'image' : null;
      const bucket = typeof r.bucket === 'string' ? r.bucket : null;
      const storagePath = typeof r.storagePath === 'string' ? r.storagePath : null;
      if (slideIndex === null || !kind || !bucket || !storagePath) return [];
      return [
        {
          slideIndex,
          assetId: typeof r.assetId === 'string' ? r.assetId : null,
          assetVersionId: typeof r.assetVersionId === 'string' ? r.assetVersionId : null,
          kind,
          bucket,
          storagePath,
        },
      ];
    })
    .sort((a, b) => a.slideIndex - b.slideIndex);
}

/** The signable slide paths across a page of rows, to fold into one batch sign. */
export function carouselSignablePaths(
  rows: readonly Pick<LibraryAssetRow, 'origin_ref'>[],
): SignablePath[] {
  return rows.flatMap((row) =>
    coverSlideRefs(row).map((slide) => ({ path: slide.storagePath, bucket: slide.bucket })),
  );
}

/** A cover row's `carousel` field, or null when the row is not a multi-slide group. */
export function buildCarousel(
  row: Pick<LibraryAssetRow, 'origin_ref'>,
  signedUrlByPath: ReadonlyMap<string, string>,
): NonNullable<MediaAsset['carousel']> | null {
  const refs = coverSlideRefs(row);
  if (refs.length < 2) return null;
  return {
    slideCount: refs.length,
    slides: refs.map((slide) => ({
      slideIndex: slide.slideIndex,
      ...(slide.assetId ? { assetId: slide.assetId } : {}),
      ...(slide.assetVersionId ? { assetVersionId: slide.assetVersionId } : {}),
      kind: slide.kind,
      signedUrl: signedUrlByPath.get(slide.storagePath) ?? null,
    })),
  };
}

// --- Delivery masters -------------------------------------------------------

/** A delivery master's rendition row: what the playback route and the share page read. */
export type MasterRow = {
  role: string;
  mime_type: string;
  size_bytes: number | null;
  width: number | null;
  height: number | null;
  qc: unknown;
};

// Delivery masters (template-forge mastering, one per profile): download-only, never a source.
const MASTER_EXTENSIONS: Record<string, LibraryMaster['extension']> = {
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'application/mxf': 'mxf',
};
// The parts of a template-forge.master/v1 manifest the menus show; the rest is ignored.
const masterManifestSchema = z.object({
  profile: z.object({ id: z.string().min(1), label: z.string().min(1).optional() }).optional(),
  artifact: z
    .object({
      loudness: z.object({ integrated: z.number().nullable().optional() }).nullable().optional(),
      qc: z.object({ state: z.string() }).optional(),
    })
    .optional(),
});

/** A master as the Library menu and the share page show it; null for a row that is not one. */
export function masterFromRow(row: MasterRow): Omit<LibraryMaster, 'signedUrl'> | null {
  const extension = MASTER_EXTENSIONS[row.mime_type];
  if (!MASTER_RENDITION_ROLE_PATTERN.test(row.role) || !extension) return null;
  const manifest = masterManifestSchema.safeParse(row.qc ?? {});
  const qc = manifest.success ? manifest.data : {};
  // The id lands in a file name, so anything but a plain slug falls back to the role's.
  const profileId =
    qc.profile?.id && /^[A-Za-z0-9._-]+$/.test(qc.profile.id)
      ? qc.profile.id
      : row.role.slice('master_'.length);
  const state = qc.artifact?.qc?.state;
  return {
    role: row.role,
    profileId,
    label: qc.profile?.label ?? profileId,
    extension,
    mimeType: row.mime_type,
    sizeBytes: row.size_bytes,
    width: row.width,
    height: row.height,
    loudnessLufs: qc.artifact?.loudness?.integrated ?? null,
    qcPassed: state ? state === 'pass' : null,
  };
}
