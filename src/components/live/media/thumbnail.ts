// Platform thumbnails are signed links that expire: Meta's CDN (`*.fbcdn.net`) signs its end in
// the `oe` query value (hex unix seconds) and answers 403 after it; a Supabase Storage signed link
// carries a JWT whose `exp` ends it (400 after). A stored module can outlive both, so a link known
// to be dead is treated as absent: the tile draws its "no preview" state without asking for it.

/** True when the link is a signed platform link whose end has passed. Unknown links are alive. */
export function thumbnailExpired(url: string | null | undefined, nowMs: number): boolean {
  if (!url) return false;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (/\.fbcdn\.net$/.test(parsed.hostname)) {
    const oe = parsed.searchParams.get('oe');
    if (!oe || !/^[0-9a-f]+$/i.test(oe)) return false;
    return Number.parseInt(oe, 16) * 1000 <= nowMs;
  }
  if (parsed.pathname.includes('/storage/v1/object/sign/')) {
    const exp = jwtExpiry(parsed.searchParams.get('token'));
    return exp !== null && exp * 1000 <= nowMs;
  }
  return false;
}

/** The link when it can still load, otherwise null. */
export function usableThumbnail(
  url: string | null | undefined,
  nowMs: number = Date.now(),
): string | null {
  return url && !thumbnailExpired(url, nowMs) ? url : null;
}

function jwtExpiry(token: string | null): number | null {
  const payload = token?.split('.')[1];
  if (!payload) return null;
  try {
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
    const exp = (JSON.parse(json) as { exp?: unknown }).exp;
    return typeof exp === 'number' ? exp : null;
  } catch {
    return null;
  }
}
