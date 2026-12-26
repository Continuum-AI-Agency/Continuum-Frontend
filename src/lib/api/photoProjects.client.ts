// Browser side of photo projects. The store is a Server Action, not a browser call, because the
// `ai_studio_workflows` Edge Function answers without CORS headers.

import { canvasLibrarySource, isGcsPointer, type MediaAsset } from '@continuum/contracts';
import {
  createPhotoProjectAction,
  loadPhotoProjectAction,
  resolvePhotoProjectAction,
  savePhotoProjectAction,
} from '@/app/[locale]/(post-auth)/studio/photo/actions';
import type {
  PhotoFailureCode,
  PhotoResult,
} from '@/app/[locale]/(post-auth)/studio/photo/photoProjectStore';
import type { PhotoOutput, PhotoProject } from '@/components/photo-studio/photoProject';
import type { LayerDoc } from '@/StudioCanvas/utils/layers/layerDocReducer';

export class PhotoProjectError extends Error {
  constructor(
    readonly code: PhotoFailureCode,
    readonly layerNames: string[] = [],
  ) {
    super(code);
    this.name = 'PhotoProjectError';
  }
}

function unwrap<T>(result: PhotoResult<T>): T {
  if (result.ok) return result.value;
  throw new PhotoProjectError(result.code, result.layerNames);
}

export const studioPhotoHref = (projectId: string): string => `/studio/photo/${projectId}`;

/** An image the browser can draw from its own stored file, which is all the Layer Editor can place. */
export function isEditablePhoto(asset: MediaAsset): boolean {
  if (asset.kind !== 'image' || isGcsPointer(asset.bucket)) return false;
  return canvasLibrarySource({ ...asset, renditions: [] })?.nodeType === 'image';
}

/** The asset's photo project, created on first open. Refuses an asset with no stored version. */
export async function openPhotoProject(input: {
  brandId: string;
  asset: MediaAsset;
}): Promise<string> {
  const { brandId, asset } = input;
  const existing = unwrap(await resolvePhotoProjectAction({ brandId, assetId: asset.id }));
  if (existing) return existing;
  if (!asset.headVersionId) throw new PhotoProjectError('missing_source', [asset.fileName]);

  // Loaded on click: the compositor brings the GPU renderer, which the Library never needs.
  const [{ measureSource }, { signLayerAsset }] = await Promise.all([
    import('@/StudioCanvas/utils/layers/compositeLayers'),
    import('@/StudioCanvas/utils/layers/layerAssets'),
  ]);
  const { bucket, storagePath } = asset;
  const url = await signLayerAsset({ bucket, storagePath });
  if (!url) throw new PhotoProjectError('failed');
  // Measured, not read off the row: the row can hold a phone photo's size before its EXIF
  // rotation, and a layer drawn at that size comes out stretched.
  const size = await measureSource(url);
  return unwrap(
    await createPhotoProjectAction({
      brandId,
      assetId: asset.id,
      versionId: asset.headVersionId,
      bucket,
      storagePath,
      ...size,
    }),
  );
}

export async function loadPhotoProject(input: {
  brandId: string;
  projectId: string;
}): Promise<PhotoProject> {
  return unwrap(await loadPhotoProjectAction(input));
}

export async function savePhotoProject(input: {
  brandId: string;
  projectId: string;
  expectedUpdatedAt: string;
  document?: LayerDoc;
  output?: PhotoOutput;
}): Promise<PhotoProject> {
  return unwrap(await savePhotoProjectAction(input));
}
