// What the browser draws for an iPhone HEIC/HEIF: the Library's converted still, never the
// photo's own bytes, which only Safari paints. Safari stores the still while uploading;
// for every other browser the Backend makes it, before it answers the preview request.

import { needsConvertedStill } from '@continuum/contracts';
import {
  type LibraryCanvasPick,
  pickCanvasLibrarySource,
  readCanvasLibraryContext,
} from '@/lib/creative-assets/canvasLibrarySource';
import { createSignedAssetUrl } from '@/lib/creative-assets/storageClient';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { requestLibraryPreviewProxy } from './previewProxy';
import { uploadMediaAsset } from './uploadMediaAsset';

export interface ConvertedStill {
  signedUrl: string;
  storagePath: string;
  bucket: string;
  renditionRole: string;
}

type PhotoRef = { brandId: string; assetId: string; assetVersionId: string };

export interface AwaitConvertedStillDeps {
  readSource?: (photo: PhotoRef) => Promise<LibraryCanvasPick | null>;
  requestStill?: (photo: PhotoRef) => Promise<unknown>;
  sign?: (path: string, ttlSeconds: number, bucket: string) => Promise<string>;
  wait?: (ms: number) => Promise<void>;
}

const SIGNED_TTL_SECONDS = 60 * 60;
// After the request answers, only another tab or Safari's own upload can still be storing it.
const RETRY_DELAYS_MS = [1_000, 2_000, 4_000];

const readStoredSource = async (photo: PhotoRef): Promise<LibraryCanvasPick | null> =>
  pickCanvasLibrarySource(
    await readCanvasLibraryContext(createSupabaseBrowserClient(), {
      brandId: photo.brandId,
      assetIds: [photo.assetId],
      versionIds: [photo.assetVersionId],
    }),
    photo.assetId,
    photo.assetVersionId,
  );

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Resolves with the stored still, asking for it when there is none. Throws when none is made. */
export async function awaitConvertedStill(
  photo: PhotoRef,
  deps: AwaitConvertedStillDeps = {},
): Promise<ConvertedStill> {
  const readSource = deps.readSource ?? readStoredSource;
  const requestStill = deps.requestStill ?? requestLibraryPreviewProxy;
  const sign = deps.sign ?? createSignedAssetUrl;
  const wait = deps.wait ?? sleep;

  const read = async (): Promise<ConvertedStill | null> => {
    const source = (await readSource(photo))?.source;
    if (!source?.renditionRole) return null;
    return {
      signedUrl: await sign(source.storagePath, SIGNED_TTL_SECONDS, source.bucket),
      storagePath: source.storagePath,
      bucket: source.bucket,
      renditionRole: source.renditionRole,
    };
  };

  const stored = await read();
  if (stored) return stored;

  let refusal: unknown;
  await requestStill(photo).catch((error: unknown) => {
    refusal = error;
  });
  for (const delay of [0, ...RETRY_DELAYS_MS]) {
    if (delay) await wait(delay);
    const still = await read();
    if (still) return still;
  }
  throw new Error('The photo could not be converted', { cause: refusal });
}

/** A URL the browser can paint for a stored phone photo, or '' when no still could be made. */
export async function convertedStillUrl(
  photo: PhotoRef,
  deps: AwaitConvertedStillDeps = {},
): Promise<string> {
  try {
    return (await awaitConvertedStill(photo, deps)).signedUrl;
  } catch (error) {
    console.warn('[library] no converted still for an uploaded photo', error);
    return '';
  }
}

/**
 * uploadMediaAsset for a surface that draws the file it just stored: `signedUrl` is then a URL
 * the browser can paint. A phone photo waits for its converted still, and has '' when none could
 * be made: the photo is stored either way.
 */
export async function uploadMediaAssetForDisplay(
  params: Parameters<typeof uploadMediaAsset>[0],
  deps: AwaitConvertedStillDeps = {},
): ReturnType<typeof uploadMediaAsset> {
  const uploaded = await uploadMediaAsset(params);
  if (!needsConvertedStill({ fileName: params.file.name, mimeType: params.file.type })) {
    return uploaded;
  }
  const signedUrl = await convertedStillUrl(
    { brandId: params.brandId, assetId: uploaded.assetId, assetVersionId: uploaded.versionId },
    deps,
  );
  return { ...uploaded, signedUrl };
}
