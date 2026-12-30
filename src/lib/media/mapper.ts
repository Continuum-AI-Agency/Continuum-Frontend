// Single mapper from DB snake_case row to the camelCase MediaAsset contract shape.
// Validated against mediaAssetSchema at the boundary so callers get a typed object.

import type {
  AssetPreview,
  DetectedObject,
  MediaAsset,
  MediaAssetTechnicalFields,
} from '@continuum/contracts';
import {
  libraryAspectRatioBin,
  libraryAspectRatioBinSchema,
  needsConvertedStill,
} from '@continuum/contracts';
import type { MediaAssetRow } from './schema';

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

export function rowToMediaAsset(
  row: MediaAssetRow,
  signedUrl?: string | null,
  thumbnailUrl?: string | null,
): MediaAsset {
  const groupId =
    typeof (row.origin_ref as { groupId?: unknown } | null)?.groupId === 'string'
      ? ((row.origin_ref as { groupId: string }).groupId ?? null)
      : null;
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
    aspectRatio: (() => {
      const parsed = libraryAspectRatioBinSchema.safeParse(row.aspect_ratio);
      return parsed.success ? parsed.data : libraryAspectRatioBin(row.width, row.height);
    })(),
    durationMs: row.duration_ms,
    source: row.source,
    originRef: row.origin_ref,
    groupId,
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

// numeric(8,3) can arrive as a string on some PostgREST paths.
function numberOrNull(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function rowToTechnicalFields(row: MediaAssetRow): MediaAssetTechnicalFields {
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

// Where mintSignedUrls files a path's display-sized derivative, apart from the
// original's URL under the bare path.
export function displayDerivativeKey(storagePath: string): string {
  return `display:${storagePath}`;
}

// Row + the batch-signing Map (keyed by storage path) -> a fully signed asset.
// The asset's poster lives in the SAME bucket as the asset, so one signing pass
// covers both paths; callers that fed `assetSignablePaths(rows)` into
// mintSignedUrls get the thumbnail for free instead of hand-wiring it per route.
// An image with no poster gets its display derivative as the thumbnail.
// An iPhone HEIC stored as an image is signed as its converted still, or as nothing while that
// is being made: every tile, stage and picker draws `signedUrl`, and only Safari paints a HEIC.
// Its original stays reachable by id (/api/library/sign with `download`).
export function rowToSignedMediaAsset(
  row: MediaAssetRow,
  signedUrls: ReadonlyMap<string, string>,
  preview?: AssetPreview | null,
): MediaAsset {
  const thumbnailPath = row.thumbnail_path ?? null;
  const asset = rowToMediaAsset(
    row,
    signedUrls.get(row.storage_path) ?? null,
    signedUrls.get(thumbnailPath ?? displayDerivativeKey(row.storage_path)) ?? null,
  );
  if (
    row.kind === 'image' &&
    needsConvertedStill({ fileName: row.file_name, mimeType: row.mime_type })
  ) {
    const still =
      preview?.state === 'ready' && preview.kind === 'image' ? (preview.signedUrl ?? null) : null;
    asset.signedUrl = still;
    asset.thumbnailUrl = thumbnailPath ? asset.thumbnailUrl : still;
  }
  return preview === undefined ? asset : { ...asset, preview };
}
