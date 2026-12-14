import {
  LIBRARY_API,
  type RegisterCanvasAssetRequest,
  type RegisterCanvasAssetResponse,
  registerCanvasAssetResponseSchema,
} from '@continuum/contracts';
import { http } from '@/lib/api/http';
import { attachVideoPoster } from '@/lib/library/videoPoster';

type RegisterCanvasOutputOptions = {
  videoSource?: string | Blob;
  /** Downloads a video source given by URL, for its poster. */
  fetchImpl?: typeof fetch;
  attachPoster?: typeof attachVideoPoster;
};

// Fire-and-forget registration of a canvas creation into the media library.
// Swallows errors: a failed registration must never disrupt the generation
// flow. Returns the new (or existing) asset + exact version identity, or null.
export async function registerCanvasOutput(
  input: RegisterCanvasAssetRequest,
  options: RegisterCanvasOutputOptions = {},
): Promise<RegisterCanvasAssetResponse | null> {
  const fetchImpl = options.fetchImpl ?? fetch;
  let registered: RegisterCanvasAssetResponse;
  try {
    registered = await http.request({
      path: LIBRARY_API.registerCanvas,
      method: 'POST',
      body: input,
      schema: registerCanvasAssetResponseSchema,
    });
  } catch (err) {
    console.warn('[registerCanvasOutput] failed', err);
    return null;
  }

  if (!registered.assetId || input.kind !== 'video' || !options.videoSource) return registered;

  try {
    const file =
      options.videoSource instanceof Blob
        ? options.videoSource
        : await fetchImpl(options.videoSource).then((response) => {
            if (!response.ok) throw new Error(`video download failed (${response.status})`);
            return response.blob();
          });
    await (options.attachPoster ?? attachVideoPoster)({
      file,
      mimeType: input.mimeType,
      brandId: input.brandProfileId,
      assetId: registered.assetId,
    });
  } catch (err) {
    // Registration already succeeded. Poster extraction is a browser-only,
    // fail-soft enhancement and must never turn a generated asset into a failure.
    console.warn('[registerCanvasOutput] poster backfill failed', err);
  }

  return registered;
}
