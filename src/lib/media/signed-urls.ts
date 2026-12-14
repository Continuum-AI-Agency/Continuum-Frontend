import 'server-only';

import {
  createSignedUrlMemo,
  DISPLAY_DERIVATIVE_DEFAULT_EDGE,
  displayDerivativeKey,
  isGcsPointer,
  normaliseStoragePath,
  type SignablePath,
  signedUrlReuseKey,
  toBrowserReachableStorageUrl,
} from '@continuum/contracts';
import { getApiBaseUrl } from '@/lib/api/config';
import { claimsIdentityOf } from '@/lib/auth/claims';
import { createSupabaseServerClient } from '@/lib/supabase/server';

const SIGNED_URL_TTL_SECONDS = 3600; // 1 hour

// The signing rules live in contracts, shared with the Backend's Library routes.
export { assetSignablePaths, type SignablePath } from '@continuum/contracts';

// One memo per server instance; see createSignedUrlMemo. The brand logo shares it.
const memo = createSignedUrlMemo();
export const reusableSignedUrl = memo.reusable;
export const rememberSignedUrl = memo.remember;

type ServerClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

// A HyperFrames film lives in GCS (bucket `gs://…`), and only the Backend holds a key that
// can sign it — never Vercel. The server hands the caller's own session to the Backend's
// signer, which re-checks brand membership and that the path is under the brand.
async function mintGcsSignedUrl(
  client: ServerClient,
  storagePath: string,
  bucket: string,
): Promise<string | null> {
  const token = (await client.auth.getSession()).data.session?.access_token;
  if (!token) return null;
  const response = await fetch(`${getApiBaseUrl()}/api/organic/agent/hyperframes/sign`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify({
      brandId: storagePath.split('/')[0],
      bucket,
      path: storagePath,
    }),
  }).catch(() => null);
  if (!response?.ok) {
    console.error('[media/signed-urls] GCS sign failed', {
      bucket,
      storagePath,
      status: response?.status,
    });
    return null;
  }
  return ((await response.json()) as { signedUrl?: string }).signedUrl ?? null;
}

// Signs a batch of paths that may span multiple buckets. Returns a Map keyed by
// storage path (display derivatives by displayDerivativeKey). Paths are
// bucket-scoped and brand-prefixed, so path collisions across buckets are not a
// practical concern.
export async function mintSignedUrls(items: SignablePath[]): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  if (items.length === 0) return map;

  const client = await createSupabaseServerClient();
  const userId = (await claimsIdentityOf(client))?.id;

  // Per bucket, the paths still to sign, each with its reuse key.
  const pathsByBucket = new Map<string, Map<string, string | null>>();
  for (const item of items) {
    if (item.displayDerivative) continue;
    const key = isGcsPointer(item.bucket) ? null : signedUrlReuseKey(userId, item);
    const reused = key ? reusableSignedUrl(key) : undefined;
    if (reused) {
      map.set(item.path, reused);
      continue;
    }
    const pending = pathsByBucket.get(item.bucket) ?? new Map<string, string | null>();
    pending.set(item.path, key);
    pathsByBucket.set(item.bucket, pending);
  }

  const signOriginals = Array.from(pathsByBucket.entries()).map(async ([bucket, pending]) => {
    const paths = [...pending.keys()];
    if (isGcsPointer(bucket)) {
      // ponytail: one Backend call per film; batch the sign route when a page holds many films.
      for (const path of paths) {
        const url = await mintGcsSignedUrl(client, path, bucket);
        if (url) map.set(path, url);
      }
      return;
    }
    // Signed under the normalised key, handed back under the caller's own path.
    const callerPath = new Map(paths.map((path) => [normaliseStoragePath(path, bucket), path]));
    const { data, error } = await client.storage
      .from(bucket)
      .createSignedUrls([...callerPath.keys()], SIGNED_URL_TTL_SECONDS);
    if (error || !data) {
      console.error('[media/signed-urls] Batch sign failed', { bucket, error });
      return;
    }
    // A missing object comes back as its own entry with no URL; it is skipped, the rest sign.
    for (const item of data) {
      const path = item.path ? callerPath.get(item.path) : undefined;
      if (item.signedUrl && path) {
        const url = toBrowserReachableStorageUrl(
          item.signedUrl,
          process.env.NEXT_PUBLIC_SUPABASE_URL,
        );
        map.set(path, url);
        const key = pending.get(path);
        if (key) rememberSignedUrl(key, url, SIGNED_URL_TTL_SECONDS);
      }
    }
  });

  // One call per path, because the batch signer accepts a `transform` and silently
  // ignores it. A derivative that fails to sign is simply absent: the card falls
  // back to the original.
  const signDerivatives = items
    .filter((item) => item.displayDerivative)
    .map(async (item) => {
      const { path, bucket } = item;
      const key = signedUrlReuseKey(userId, item);
      const reused = key ? reusableSignedUrl(key) : undefined;
      if (reused) {
        map.set(displayDerivativeKey(path), reused);
        return;
      }
      const { data, error } = await client.storage
        .from(bucket)
        .createSignedUrl(normaliseStoragePath(path, bucket), SIGNED_URL_TTL_SECONDS, {
          transform: {
            width: item.edge ?? DISPLAY_DERIVATIVE_DEFAULT_EDGE,
            height: item.edge ?? DISPLAY_DERIVATIVE_DEFAULT_EDGE,
            resize: 'contain',
          },
        });
      if (error || !data?.signedUrl) return;
      const url = toBrowserReachableStorageUrl(
        data.signedUrl,
        process.env.NEXT_PUBLIC_SUPABASE_URL,
      );
      map.set(displayDerivativeKey(path), url);
      if (key) rememberSignedUrl(key, url, SIGNED_URL_TTL_SECONDS);
    });

  await Promise.all([...signOriginals, ...signDerivatives]);

  return map;
}
