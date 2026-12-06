import {
  CANVAS_MEDIA_BUCKETS,
  CANVAS_MEDIA_SIGN_MAX_ITEMS,
  CANVAS_MEDIA_SIGN_ROUTE,
  type CanvasMediaCoordinate,
  type CanvasMediaSignResponse,
} from '@continuum/contracts';
import { request } from '@/lib/api/http';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import type { CanvasDocument, GeneratedImageVariation, StudioNode } from '../types';
import { resolveSignedUrls, type SignedUrlCoordinate } from './signedUrlCache';

// Same-origin Next route (NOT the Backend `request` helper): it is what mints from an
// exact `media.asset_versions` row.
const LIBRARY_SIGN_ROUTE = '/api/library/sign';

// Library renditions a node draws in place of an original the browser cannot (a PSD's
// preview, an MKV's proxy). Members read this bucket under their own storage RLS, so it is
// signed with the browser client — the Backend canvas route refuses it by design.
const LIBRARY_PREVIEW_BUCKET = 'media-previews';
const LIBRARY_PREVIEW_TTL_SECONDS = 60 * 60;

function signKey(bucket: string, path: string): string {
  return `${bucket}\n${path}`;
}

function isCanvasMediaCoordinate(item: SignedUrlCoordinate): item is CanvasMediaCoordinate {
  return (CANVAS_MEDIA_BUCKETS as readonly string[]).includes(item.bucket);
}

function addSignItem(items: SignedUrlCoordinate[], bucket: unknown, path: unknown): void {
  if (typeof bucket !== 'string' || typeof path !== 'string') return;
  const item = { bucket, path };
  if (isCanvasMediaCoordinate(item) || bucket === LIBRARY_PREVIEW_BUCKET) items.push(item);
}

function variationsOf(data: Record<string, unknown>): GeneratedImageVariation[] {
  return Array.isArray(data.generatedImages) ? (data.generatedImages as GeneratedImageVariation[]) : [];
}

function resolvedShotsOf(data: Record<string, unknown>): Array<Record<string, unknown>> {
  return Array.isArray(data.resolvedShots)
    ? (data.resolvedShots as Array<Record<string, unknown>>)
    : [];
}

/** Signed clip URL per shot id, or null when no resolved shot was re-signed. */
function signedShotUrls(
  data: Record<string, unknown>,
  urlMap: Map<string, string>,
): Record<string, string> | null {
  const entries = resolvedShotsOf(data).flatMap((shot): Array<[string, string]> => {
    if (typeof shot.shotId !== 'string') return [];
    if (typeof shot.bucket !== 'string' || typeof shot.storagePath !== 'string') return [];
    const url = urlMap.get(signKey(shot.bucket, shot.storagePath));
    return url ? [[shot.shotId, url]] : [];
  });
  return entries.length > 0 ? Object.fromEntries(entries) : null;
}

function collectSignItems(nodes: StudioNode[]): SignedUrlCoordinate[] {
  const items: SignedUrlCoordinate[] = [];
  for (const node of nodes) {
    const data = node.data as Record<string, unknown>;

    // Generated outputs (nanoGen / video generators).
    const imgPath = data.generatedImageStoragePath;
    const imgBucket = data.generatedImageBucket;
    addSignItem(items, imgBucket, imgPath);
    const vidPath = data.generatedVideoStoragePath;
    const vidBucket = data.generatedVideoBucket;
    addSignItem(items, vidBucket, vidPath);

    const collectionAssets = Array.isArray(data.collectionAssets)
      ? (data.collectionAssets as Array<Record<string, unknown>>)
      : [];
    for (const asset of collectionAssets) {
      addSignItem(items, asset.storageBucket, asset.storagePath);
    }

    // 4-up image variations: the saved row keeps each one's coordinates and drops every
    // preview, so without this a reloaded grid paints four empty tiles.
    for (const variation of variationsOf(data)) {
      addSignItem(items, variation.storageBucket, variation.storagePath);
    }

    // A sequence's resolved shots: each clip the cut was made from, drawn as its thumbnail.
    for (const shot of resolvedShotsOf(data)) {
      addSignItem(items, shot.bucket, shot.storagePath);
    }

    // Uploaded reference nodes (image/video). sourcePath + bucket re-sign into the
    // node's media value so a saved/broadcast reference renders after its signed
    // URL has expired.
    const refPath = data.sourcePath;
    const refBucket = data.bucket;
    addSignItem(items, refBucket, refPath);

    // Document nodes: each CanvasDocument with a storagePath + bucket needs re-signing.
    if (node.type === 'document') {
      const docs = (data.documents ?? []) as CanvasDocument[];
      for (const doc of docs) {
        if (typeof doc.storagePath === 'string' && typeof doc.bucket === 'string') {
          addSignItem(items, doc.bucket, doc.storagePath);
        }
      }
    }

    // Omni nodes: every variation in the micro-library carries durable coords that
    // must re-sign (not just the active clip covered by generatedVideo* above).
    if (node.type === 'omniGen') {
      const variations = (data.variations ?? []) as Array<{
        storagePath?: string;
        bucket?: string;
      }>;
      for (const variation of variations) {
        if (typeof variation.storagePath === 'string' && typeof variation.bucket === 'string') {
          addSignItem(items, variation.bucket, variation.storagePath);
        }
      }
    }
  }
  return items;
}

interface VersionRef {
  assetId: string;
  versionId: string;
}

// The field each reference node paints its media from. An audio node reads `audio`
// only, so a fresh URL written anywhere else leaves a reloaded clip silent.
const MEDIA_FIELD = new Map<string, 'image' | 'video' | 'audio'>([
  ['image', 'image'],
  ['video', 'video'],
  ['audio', 'audio'],
]);

function versionRefKey(assetId: string, versionId: string): string {
  return `${assetId}\n${versionId}`;
}

/**
 * References that identify their bytes by Library asset + EXACT version instead of by
 * storage coordinates — an api-render output dropped onto the canvas is the case that
 * needs this. Storage coordinates win when a node has both: they are one hop cheaper and
 * already covered above.
 */
function collectVersionRefs(nodes: StudioNode[]): VersionRef[] {
  const refs = new Map<string, VersionRef>();
  for (const node of nodes) {
    const data = node.data as Record<string, unknown>;
    // A HyperFrames film is a Library asset, possibly in GCS, which only /api/library/sign
    // can sign — the canvas coordinate route takes Supabase buckets alone.
    if (node.type === 'hyperframesAgent') {
      const filmAssetId = data.renderOutputAssetId;
      const filmVersionId = data.renderOutputAssetVersionId;
      if (typeof filmAssetId === 'string' && typeof filmVersionId === 'string')
        refs.set(versionRefKey(filmAssetId, filmVersionId), {
          assetId: filmAssetId,
          versionId: filmVersionId,
        });
      continue;
    }
    if (!MEDIA_FIELD.has(node.type ?? '')) continue;
    const assetId = data.assetId;
    const versionId = data.assetVersionId;
    if (typeof assetId !== 'string' || typeof versionId !== 'string') continue;
    if (typeof data.bucket === 'string' && typeof data.sourcePath === 'string') continue;
    refs.set(versionRefKey(assetId, versionId), { assetId, versionId });
  }
  return [...refs.values()];
}

/**
 * One same-origin sign per unique asset/version pair, each on its OWN failure boundary:
 * a render whose asset refuses to sign leaves THAT node stale and nothing else. A single
 * shared try would throw away every URL already minted for its siblings — which on a
 * canvas holding five outputs of one batch is four working previews lost to one bad row.
 */
async function signVersionRefs(
  refs: VersionRef[],
  brandProfileId: string,
): Promise<Map<string, string>> {
  const entries = await Promise.all(
    refs.map(async (ref): Promise<[string, string] | null> => {
      try {
        const response = await fetch(LIBRARY_SIGN_ROUTE, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            brandId: brandProfileId,
            assetId: ref.assetId,
            versionId: ref.versionId,
          }),
        });
        if (!response.ok) return null;
        const payload = (await response.json()) as { signedUrl?: string };
        return payload.signedUrl
          ? [versionRefKey(ref.assetId, ref.versionId), payload.signedUrl]
          : null;
      } catch (err) {
        console.warn('[studio] resignCanvasNodes: version re-sign failed', ref.versionId, err);
        return null;
      }
    }),
  );
  return new Map(entries.filter((entry): entry is [string, string] => entry !== null));
}

/** The canvas-media buckets, through the Backend route and batched the way it caps them. */
async function signThroughBackend(
  items: CanvasMediaCoordinate[],
  brandProfileId: string,
): Promise<Array<[string, string]>> {
  if (items.length === 0) return [];
  try {
    const chunks: CanvasMediaCoordinate[][] = [];
    for (let index = 0; index < items.length; index += CANVAS_MEDIA_SIGN_MAX_ITEMS) {
      chunks.push(items.slice(index, index + CANVAS_MEDIA_SIGN_MAX_ITEMS));
    }

    // Parallel, not sequential: the chunks are independent, and awaiting them in
    // turn put every round-trip after the first on the critical path before any
    // media could paint.
    const responses = await Promise.all(
      chunks.map((chunk) =>
        request<CanvasMediaSignResponse>({
          path: CANVAS_MEDIA_SIGN_ROUTE,
          method: 'POST',
          // Node previews are painted into boxes a few hundred pixels wide, so ask for
          // a derivative rather than the stored original (mean 2.1 MB, tail to 32 MB).
          // The client renderer signs through this same route and must NOT set this.
          body: { brandProfileId, items: chunk, preview: true },
        }),
      ),
    );

    return responses
      .flatMap((response) => response.items)
      .map((result) => [signKey(result.bucket, result.path), result.signedUrl]);
  } catch (err) {
    console.warn('[studio] resignCanvasNodes: failed to re-sign, using stale URLs', err);
    return [];
  }
}

/** Library renditions, with the member's own client (storage RLS decides). */
async function signLibraryPreviews(paths: string[]): Promise<Array<[string, string]>> {
  if (paths.length === 0) return [];
  try {
    const { data, error } = await createSupabaseBrowserClient()
      .storage.from(LIBRARY_PREVIEW_BUCKET)
      .createSignedUrls(paths, LIBRARY_PREVIEW_TTL_SECONDS);
    if (error) throw error;
    return (data ?? []).flatMap(
      (entry): Array<[string, string]> =>
        entry.path && entry.signedUrl
          ? [[signKey(LIBRARY_PREVIEW_BUCKET, entry.path), entry.signedUrl]]
          : [],
    );
  } catch (err) {
    console.warn('[studio] resignCanvasNodes: failed to re-sign Library previews', err);
    return [];
  }
}

/** Re-signing the storage-coordinate references, each bucket family on its own failure boundary. */
async function signCoordinates(
  items: SignedUrlCoordinate[],
  brandProfileId: string,
): Promise<Map<string, string>> {
  if (items.length === 0) return new Map();

  // Through the cache, not straight to the network. Signing the same object twice
  // mints two different tokens, so the two URLs are different strings and every
  // <img>/<video> that swaps between them re-downloads the bytes. The canvas signs
  // from several places that overlap on a cold open, so those callers have to share
  // one fetch per pointer rather than each minting their own.
  return resolveSignedUrls(items, async (pending) => {
    const [backend, previews] = await Promise.all([
      signThroughBackend(pending.filter(isCanvasMediaCoordinate), brandProfileId),
      signLibraryPreviews(
        pending.filter((item) => item.bucket === LIBRARY_PREVIEW_BUCKET).map((item) => item.path),
      ),
    ]);
    return new Map([...backend, ...previews]);
  });
}

function applySignedUrls(
  nodes: StudioNode[],
  urlMap: Map<string, string>,
  versionUrlMap: Map<string, string>,
): StudioNode[] {
  return nodes.map((node) => {
    const data = node.data as Record<string, unknown>;
    if (node.type === 'hyperframesAgent') {
      const filmUrl =
        typeof data.renderOutputAssetId === 'string' &&
        typeof data.renderOutputAssetVersionId === 'string'
          ? versionUrlMap.get(
              versionRefKey(data.renderOutputAssetId, data.renderOutputAssetVersionId),
            )
          : undefined;
      return filmUrl
        ? { ...node, data: { ...data, generatedVideoUrl: filmUrl } as StudioNode['data'] }
        : node;
    }
    const imgPath = data.generatedImageStoragePath;
    const vidPath = data.generatedVideoStoragePath;
    const refPath = data.sourcePath;
    const imgBucket = data.generatedImageBucket;
    const vidBucket = data.generatedVideoBucket;
    const refBucket = data.bucket;
    const imgUrl =
      typeof imgPath === 'string' && typeof imgBucket === 'string'
        ? urlMap.get(signKey(imgBucket, imgPath))
        : undefined;
    const vidUrl =
      typeof vidPath === 'string' && typeof vidBucket === 'string'
        ? urlMap.get(signKey(vidBucket, vidPath))
        : undefined;
    const refUrl =
      typeof refPath === 'string' && typeof refBucket === 'string'
        ? urlMap.get(signKey(refBucket, refPath))
        : undefined;
    // Asset/version references carry no coordinates, so they resolve out of the Library
    // map instead. Coordinates still win where a node has both. Only reference nodes
    // hold a media field to paint, so nothing else is looked up.
    const versionUrl =
      MEDIA_FIELD.has(node.type ?? '') &&
      typeof data.assetId === 'string' &&
      typeof data.assetVersionId === 'string'
        ? versionUrlMap.get(versionRefKey(data.assetId, data.assetVersionId))
        : undefined;
    const mediaUrl = refUrl ?? versionUrl;
    const collectionAssets = Array.isArray(data.collectionAssets)
      ? (data.collectionAssets as Array<Record<string, unknown>>)
      : [];
    const signedCollection = collectionAssets.map((asset) =>
      typeof asset.storageBucket === 'string' && typeof asset.storagePath === 'string'
        ? urlMap.get(signKey(asset.storageBucket, asset.storagePath))
        : undefined,
    );
    const collectionItems = signedCollection.every((url): url is string => typeof url === 'string')
      ? signedCollection
      : [];
    const collectionChanged = collectionItems.length > 0;

    // Re-sign document entries that have durable storage coordinates.
    if (node.type === 'document') {
      const docs = (data.documents ?? []) as CanvasDocument[];
      const resignedDocs = docs.map((doc) => {
        if (typeof doc.storagePath !== 'string' || typeof doc.bucket !== 'string') return doc;
        const freshUrl = urlMap.get(signKey(doc.bucket, doc.storagePath));
        if (!freshUrl) return doc;
        return { ...doc, sourceUrl: freshUrl };
      });
      const hasChanges = resignedDocs.some((doc, i) => doc !== docs[i]);
      if (!hasChanges && !imgUrl && !vidUrl && !mediaUrl) return node;
      return {
        ...node,
        data: {
          ...data,
          documents: hasChanges ? resignedDocs : data.documents,
          ...(imgUrl ? { generatedImageUrl: imgUrl } : {}),
          ...(vidUrl ? { generatedVideoUrl: vidUrl } : {}),
          ...(imgUrl || vidUrl ? { isComplete: true } : {}),
          // A document node paints no `image`; the top-level URL is only an agent
          // attachment's, which DocumentNode folds into `documents`.
          ...(mediaUrl ? { sourceUrl: mediaUrl } : {}),
        } as StudioNode['data'],
      };
    }

    // Omni nodes: re-sign every variation clip and mirror the active clip into the
    // durable generated* fields (which downstream consumers read).
    if (node.type === 'omniGen') {
      const variations = (data.variations ?? []) as Array<Record<string, unknown>>;
      const resignedVariations = variations.map((variation) => {
        if (typeof variation.storagePath !== 'string' || typeof variation.bucket !== 'string') {
          return variation;
        }
        const fresh = urlMap.get(signKey(variation.bucket, variation.storagePath));
        return fresh ? { ...variation, videoUrl: fresh } : variation;
      });
      const variationsChanged = resignedVariations.some((v, i) => v !== variations[i]);
      if (!variationsChanged && !vidUrl) return node;
      return {
        ...node,
        data: {
          ...data,
          ...(variationsChanged ? { variations: resignedVariations } : {}),
          ...(vidUrl
            ? { generatedVideo: vidUrl, generatedVideoUrl: vidUrl, isComplete: true }
            : {}),
        } as StudioNode['data'],
      };
    }

    const variations = variationsOf(data);
    const resignedVariations = variations.map((variation) => {
      const fresh =
        typeof variation?.storageBucket === 'string' && typeof variation.storagePath === 'string'
          ? urlMap.get(signKey(variation.storageBucket, variation.storagePath))
          : undefined;
      return fresh ? { ...variation, preview: fresh } : variation;
    });
    const variationsChanged = resignedVariations.some((v, i) => v !== variations[i]);

    const shotUrls = signedShotUrls(data, urlMap);

    if (!imgUrl && !vidUrl && !mediaUrl && !collectionChanged && !variationsChanged && !shotUrls) {
      return node;
    }

    const refField = MEDIA_FIELD.get(node.type ?? '') ?? 'image';
    return {
      ...node,
      data: {
        ...data,
        ...(imgUrl ? { generatedImageUrl: imgUrl } : {}),
        ...(vidUrl ? { generatedVideoUrl: vidUrl } : {}),
        ...(variationsChanged ? { generatedImages: resignedVariations } : {}),
        ...(shotUrls ? { resolvedShotUrls: shotUrls } : {}),
        // Restore the completed badge for a re-signed generated output; the flag
        // is stripped on save, so a reloaded finished node would otherwise look
        // unfinished. Reference (image/video) nodes carry no completed state.
        ...(imgUrl || vidUrl ? { isComplete: true } : {}),
        // The fresh URL lands on the media field and on sourceUrl only. `originalImage`
        // is the markup baseline; writing an expiring URL there would freeze a link the
        // next load has no way to refresh.
        ...(mediaUrl ? { [refField]: mediaUrl, sourceUrl: mediaUrl } : {}),
        ...(collectionChanged
          ? {
              collectionItems,
              ...(data.collectionItemType === 'video'
                ? { generatedVideo: collectionItems[0] }
                : { generatedImage: collectionItems[0] }),
              isComplete: true,
            }
          : {}),
      } as StudioNode['data'],
    };
  });
}

export async function resignCanvasNodes(
  nodes: StudioNode[],
  brandProfileId?: string,
): Promise<StudioNode[]> {
  if (!brandProfileId) return nodes;
  const uniqueItems = [
    ...new Map(
      collectSignItems(nodes).map((item) => [signKey(item.bucket, item.path), item]),
    ).values(),
  ];
  const versionRefs = collectVersionRefs(nodes);
  if (uniqueItems.length === 0 && versionRefs.length === 0) return nodes;

  // Two independent passes: the coordinate route going down takes no version reference
  // with it, and vice versa. Each returns an empty map rather than throwing, so a node
  // whose URL could not be minted keeps its stale one and every other node still updates.
  const [urlMap, versionUrlMap] = await Promise.all([
    signCoordinates(uniqueItems, brandProfileId),
    signVersionRefs(versionRefs, brandProfileId),
  ]);
  return applySignedUrls(nodes, urlMap, versionUrlMap);
}
