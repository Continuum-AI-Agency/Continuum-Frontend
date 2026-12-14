import { CANVAS_MEDIA_PREVIEW_MAX_EDGE } from '../ai-studio/canvas-media-signing';
import { isGcsPointer } from '../ai-studio/hyperframes-agent';

/**
 * What a Library read hands the signer, and the pure rules that decide it. The I/O (Supabase
 * Storage, the GCS signer) lives with each runtime; the Backend's Library routes and the
 * Frontend's server pages both sign through these rules, so a card signs the same bytes
 * whichever side painted it.
 */

// Assets can live in different buckets: user uploads in `media-library`, AI-generated creatives
// in `brand-profile-assets`, HyperFrames films in GCS. Always sign from the asset's own bucket.
export interface SignablePath {
  path: string;
  bucket: string;
  /** Sign a display-sized derivative instead of the original, keyed by displayDerivativeKey(path). */
  displayDerivative?: boolean;
  /** The row's `updated_at`: an object replaced at the same path gets a new URL, not a cached one. */
  version?: string | null;
  /** The derivative's longest edge in px (CANVAS_MEDIA_PREVIEW_MAX_EDGE when unset). */
  edge?: number;
}

/** The longest edge of a display derivative signed with no edge of its own. */
export const DISPLAY_DERIVATIVE_DEFAULT_EDGE = CANVAS_MEDIA_PREVIEW_MAX_EDGE;

/** Where a signed batch files a path's display-sized derivative, apart from the original's URL. */
export function displayDerivativeKey(storagePath: string): string {
  return `display:${storagePath}`;
}

/** The reuse-memo key of one signing: per person, object, derivative size and row version. */
export function signedUrlReuseKey(userId: string | undefined, item: SignablePath): string | null {
  return userId
    ? [
        userId,
        item.bucket,
        item.path,
        item.displayDerivative ? `display${item.edge ?? ''}` : '',
        item.version ?? '',
      ].join('\n')
    : null;
}

export type SignedUrlMemo = {
  reusable(key: string): string | undefined;
  remember(key: string, url: string, ttlSeconds: number): void;
};

const SIGNED_URL_MEMO_LIMIT = 5_000;

/**
 * Every mint is a new token, so a page rendered again for the same person names each image by a
 * new URL and the browser downloads it again. A URL already minted is handed back while at least
 * half its life is left, which makes the revisit a cache hit. Keyed by signedUrlReuseKey, so an
 * object replaced at the same path gets a fresh URL. One memo per process: each runtime holds its
 * own, capped at the oldest-first limit.
 */
export function createSignedUrlMemo(limit = SIGNED_URL_MEMO_LIMIT): SignedUrlMemo {
  const minted = new Map<string, { url: string; expiresAt: number; lifeMs: number }>();
  return {
    reusable(key) {
      const hit = minted.get(key);
      return hit && hit.expiresAt - Date.now() >= hit.lifeMs / 2 ? hit.url : undefined;
    },
    remember(key, url, ttlSeconds) {
      minted.delete(key);
      minted.set(key, {
        url,
        expiresAt: Date.now() + ttlSeconds * 1000,
        lifeMs: ttlSeconds * 1000,
      });
      if (minted.size > limit) minted.delete(minted.keys().next().value as string);
    },
  };
}

// Formats Supabase resizes without losing anything a card shows. GIF would lose its animation;
// everything else keeps painting from the original.
const RESIZABLE_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

type SignableAssetRow = {
  bucket: string;
  storage_path: string;
  mime_type?: string | null;
  thumbnail_path?: string | null;
  updated_at?: string | null;
};

/**
 * Every path an asset row needs signed: the asset itself plus its poster, which lives in the SAME
 * bucket. An image with no poster gets a display-sized derivative instead: generated originals are
 * ~3 MB each, and a grid card is a few hundred pixels wide.
 */
export function assetSignablePaths(rows: readonly SignableAssetRow[]): SignablePath[] {
  return rows.flatMap((row) => {
    const version = row.updated_at;
    const poster: SignablePath[] = row.thumbnail_path
      ? [{ path: row.thumbnail_path, bucket: row.bucket, version }]
      : RESIZABLE_IMAGE_TYPES.has(row.mime_type ?? '')
        ? [{ path: row.storage_path, bucket: row.bucket, displayDerivative: true, version }]
        : [];
    return [{ path: row.storage_path, bucket: row.bucket, version }, ...poster];
  });
}

// A poster's type is not stored; its extension says whether Supabase can resize it.
const RESIZABLE_STILL_PATH = /\.(jpe?g|png|webp)$/i;

/**
 * The still a small box draws for an asset row, at `edge` px: its poster (resized when Supabase
 * can), else a resized copy of the image. Never the original — a video with no poster, or a file
 * Supabase cannot resize, has no still, and the box draws its placeholder instead.
 */
export function stillSignable(row: SignableAssetRow, edge: number): SignablePath | null {
  const version = row.updated_at;
  if (row.thumbnail_path) {
    return RESIZABLE_STILL_PATH.test(row.thumbnail_path)
      ? { path: row.thumbnail_path, bucket: row.bucket, displayDerivative: true, version, edge }
      : { path: row.thumbnail_path, bucket: row.bucket, version };
  }
  if (isGcsPointer(row.bucket) || !RESIZABLE_IMAGE_TYPES.has(row.mime_type ?? '')) return null;
  return { path: row.storage_path, bucket: row.bucket, displayDerivative: true, version, edge };
}

/**
 * The key as storage holds it. A leading slash or the bucket name repeated in front of the key
 * makes storage look for an object that is not there. Never URL-decoded: a stored key can hold a
 * literal `%`, and decoding it would point at a different object.
 */
export function normaliseStoragePath(path: string, bucket: string): string {
  const key = path.replace(/^\/+/, '');
  return key.startsWith(`${bucket}/`) ? key.slice(bucket.length + 1) : key;
}

export const LIBRARY_SIGN_FAILURES = ['not_found', 'forbidden', 'other'] as const;
export type SignFailure = (typeof LIBRARY_SIGN_FAILURES)[number];
export type SignResult = { url: string } | { failure: SignFailure };

/**
 * Storage answers a missing object with HTTP 400 and `statusCode: '404'`. An object the caller's
 * storage RLS hides reads the same way, so `not_found` means "not visible to this caller", which
 * is still a placeholder for the UI.
 */
export function classifyStorageError(error: unknown): SignFailure {
  const { status, statusCode, message } = (error ?? {}) as {
    status?: unknown;
    statusCode?: unknown;
    message?: unknown;
  };
  const code = String(statusCode ?? status ?? '');
  const text = typeof message === 'string' ? message : '';
  if (code === '404' || /not found|does not exist/i.test(text)) return 'not_found';
  if (
    code === '401' ||
    code === '403' ||
    /row-level security|unauthori[sz]ed|forbidden|denied/i.test(text)
  )
    return 'forbidden';
  return 'other';
}
