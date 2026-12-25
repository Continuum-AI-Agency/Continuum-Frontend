// Turns a photo document into a file: composite once as PNG, then encode the format asked for.

import { CreativeOperationError } from '@/lib/library/creativeOperations';
import { MEDIA_LIBRARY_BUCKET, uploadMediaAsset } from '@/lib/library/uploadMediaAsset';
import { uploadNewAssetVersion } from '@/lib/library/versions';
import { recordCanvasLineage } from '@/StudioCanvas/library/libraryContextStore';
import { compositeLayers, loadLayerImages } from '@/StudioCanvas/utils/layers/compositeLayers';
import { resolveLayerSources, signLayerAsset } from '@/StudioCanvas/utils/layers/layerAssets';
import type { LayerDoc } from '@/StudioCanvas/utils/layers/layerDocReducer';
import { PHOTO_NODE_ID, type PhotoOutput } from './photoProject';

export const PHOTO_FORMATS = ['png', 'jpeg', 'webp'] as const;
export type PhotoFormat = (typeof PHOTO_FORMATS)[number];

const EXTENSION: Record<PhotoFormat, string> = { png: 'png', jpeg: 'jpg', webp: 'webp' };
const LOSSY_QUALITY = 0.92;

/** Layers whose pixels could not be read. Exporting without them would be a wrong picture. */
export class MissingPixelsError extends Error {
  constructor(readonly layerNames: string[]) {
    super('missing_pixels');
    this.name = 'MissingPixelsError';
  }
}

export class UnsupportedFormatError extends Error {
  constructor(readonly format: PhotoFormat) {
    super('unsupported_format');
    this.name = 'UnsupportedFormatError';
  }
}

export async function renderPhoto(document: LayerDoc): Promise<Blob> {
  const urls = await resolveLayerSources({
    layers: document.layers,
    refByNodeId: new Map(),
    sign: signLayerAsset,
  });
  const images = await loadLayerImages(urls);
  try {
    const result = await compositeLayers({ ...document, images });
    if (result.missing.length > 0) {
      const missing = new Set(result.missing);
      throw new MissingPixelsError(
        document.layers.filter((layer) => missing.has(layer.id)).map((layer) => layer.name),
      );
    }
    return await (await fetch(result.dataUrl)).blob();
  } finally {
    for (const image of images.values()) image.close();
  }
}

export async function encodePhoto(png: Blob, format: PhotoFormat): Promise<Blob> {
  if (format === 'png') return png;
  const bitmap = await createImageBitmap(png);
  try {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext('2d');
    if (!context) throw new UnsupportedFormatError(format);
    if (format === 'jpeg') {
      // JPEG has no alpha; without this, empty areas encode as black.
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, bitmap.width, bitmap.height);
    }
    context.drawImage(bitmap, 0, 0);
    const type = `image/${format}`;
    const blob = await canvas.convertToBlob({ type, quality: LOSSY_QUALITY });
    // A browser that cannot encode the type hands back a PNG instead of failing.
    if (blob.type !== type) throw new UnsupportedFormatError(format);
    return blob;
  } finally {
    bitmap.close();
  }
}

/**
 * Files the export in the Library: a new asset the first time, then a new version of that asset,
 * so a video that placed an earlier version keeps it and the Library shows one photo, not a pile.
 */
export async function savePhotoToLibrary(input: {
  brandId: string;
  title: string;
  file: Blob;
  format: PhotoFormat;
  previous: PhotoOutput | null;
  document: LayerDoc;
}): Promise<PhotoOutput> {
  const { brandId, previous } = input;
  const file = new File([input.file], `${input.title}.${EXTENSION[input.format]}`, {
    type: input.file.type,
  });
  const output =
    (previous && (await uploadVersion(brandId, previous.assetId, file))) ??
    (await uploadAsset(brandId, file));
  await recordSources(brandId, output, input.document);
  return output;
}

async function uploadAsset(brandId: string, file: File): Promise<PhotoOutput> {
  const uploaded = await uploadMediaAsset({ file, brandId });
  return {
    assetId: uploaded.assetId,
    versionId: uploaded.versionId,
    bucket: MEDIA_LIBRARY_BUCKET,
    storagePath: uploaded.storagePath,
  };
}

/** Null when the earlier export was deleted from the Library: the caller files a new asset. */
async function uploadVersion(
  brandId: string,
  assetId: string,
  file: File,
): Promise<PhotoOutput | null> {
  try {
    const { versions, versionNumber } = await uploadNewAssetVersion({ brandId, assetId, file });
    const version = versions.find((candidate) => candidate.versionNumber === versionNumber);
    if (!version) throw new Error('The Library did not return the new version');
    return {
      assetId,
      versionId: version.id,
      bucket: version.bucket,
      storagePath: version.storagePath,
    };
  } catch (error) {
    if (error instanceof CreativeOperationError && error.status === 404) return null;
    throw error;
  }
}

/** Provenance is extra: the file is already in the Library, so a failure here is only logged. */
async function recordSources(brandId: string, output: PhotoOutput, document: LayerDoc) {
  const sources = new Map(
    document.layers.flatMap((layer) =>
      layer.visible &&
      layer.sourceAssetId &&
      layer.sourceVersionId &&
      layer.sourceAssetId !== output.assetId
        ? [
            [
              layer.sourceVersionId,
              { asset_id: layer.sourceAssetId, version_id: layer.sourceVersionId },
            ] as const,
          ]
        : [],
    ),
  );
  if (sources.size === 0) return;
  try {
    await recordCanvasLineage({
      p_brand_id: brandId,
      p_derived_version_id: output.versionId,
      p_operation: 'canvas_generation',
      p_sources: [...sources.values()],
      p_parameters: { nodeId: PHOTO_NODE_ID },
    });
  } catch (error) {
    console.warn('[photo project] lineage not recorded', error);
  }
}
