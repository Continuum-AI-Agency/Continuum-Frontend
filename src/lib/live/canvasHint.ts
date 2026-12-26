// Live — the `continuum-live-canvas` cookie: the brands this browser keeps a Live canvas for
// (persist.ts), newest first. The page reads it on the server: for a brand it names, the shell is
// sent at once and the board read streams in behind it, because the browser paints the kept canvas
// meanwhile (dashboard/page.tsx). Brand ids only, never data; it lives as long as the kept canvas
// and leaves with it (sign-out, a refusal of Live for the brand).

export const LIVE_CANVAS_HINT_COOKIE = 'continuum-live-canvas';
/** How long the hint lasts: the kept canvas's own lifetime (persist.ts LIVE_PERSIST_MAX_AGE_MS). */
export const LIVE_CANVAS_HINT_MAX_AGE_S = 24 * 60 * 60;
/** How many brands it remembers. */
const HINT_BRANDS = 8;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The brand ids a hint value lists (anything that is not a uuid is ignored). */
export function brandsInHint(value: string | undefined | null): string[] {
  return (value ?? '').split('.').filter((id) => UUID.test(id));
}

/** Whether the hint cookie value names this brand. */
export function hintNamesBrand(value: string | undefined | null, brandId: string): boolean {
  return brandsInHint(value).includes(brandId);
}

function readHint(): string[] {
  if (typeof document === 'undefined') return [];
  const pair = document.cookie
    .split('; ')
    .find((cookie) => cookie.startsWith(`${LIVE_CANVAS_HINT_COOKIE}=`));
  return brandsInHint(pair?.slice(LIVE_CANVAS_HINT_COOKIE.length + 1));
}

function writeHint(brandIds: readonly string[]): void {
  if (typeof document === 'undefined') return;
  const value = brandIds.slice(0, HINT_BRANDS).join('.');
  const age = value ? LIVE_CANVAS_HINT_MAX_AGE_S : 0;
  // biome-ignore lint/suspicious/noDocumentCookie: a brand-id hint the server reads; the Cookie Store API is not in every browser.
  document.cookie = `${LIVE_CANVAS_HINT_COOKIE}=${value}; Path=/; Max-Age=${age}; SameSite=Lax`;
}

/** This browser keeps a Live canvas for the brand. */
export function rememberLiveBrand(brandId: string): void {
  const held = readHint();
  if (held[0] === brandId) return;
  writeHint([brandId, ...held.filter((id) => id !== brandId)]);
}

/** Live answered "not for this brand": the page must ask the Backend before drawing Live again. */
export function forgetLiveBrand(brandId: string): void {
  const held = readHint();
  if (!held.includes(brandId)) return;
  writeHint(held.filter((id) => id !== brandId));
}

/** Sign-out: the hint leaves with the kept canvases. */
export function forgetAllLiveBrands(): void {
  if (readHint().length > 0) writeHint([]);
}
