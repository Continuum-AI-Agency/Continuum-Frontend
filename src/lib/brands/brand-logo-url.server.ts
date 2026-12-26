import 'server-only';

import { isExternalLogoUrl } from '@/lib/brands/external-logo-url';
import { rememberSignedUrl, reusableSignedUrl } from '@/lib/media/signed-urls';
import type { createSupabaseServerClient } from '@/lib/supabase/server';

// A week: the shell keeps these URLs for as long as a tab stays open.
const LOGO_URL_TTL_SECONDS = 604800;
// The largest logo box is 36 px; 160 px covers it at DPR 2 whatever the logo's aspect.
const LOGO_EDGE = 160;
// What Supabase can resize; an SVG or GIF logo keeps its original.
const RESIZABLE_LOGO = /\.(png|jpe?g|webp)$/i;

type BrandLogo = { path: string; updatedAt: string | null };

// Logos draw at 16–36 px, so each is signed as a small still rather than the uploaded original
// (a scraped logo is often a 300 KB banner). The shell re-renders on every navigation, and a
// fresh token is a fresh download of the same picture, so the URL minted for this person is
// reused while it has half its week left; the brand row's updated_at moves it on a new logo.
const reuseKey = (userId: string, logo: BrandLogo): string =>
  ['logo', userId, logo.path, logo.updatedAt ?? ''].join('\n');

/** The URL that needs no call to storage: a scraped logo's own, or one minted before. */
export function readyLogoUrl(userId: string, logo: BrandLogo): string | null {
  if (isExternalLogoUrl(logo.path)) return logo.path;
  return reusableSignedUrl(reuseKey(userId, logo)) ?? null;
}

/** The logo's URL, signed when none is ready. Null when storage refuses: the initials show. */
export async function logoUrlFor(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  userId: string,
  logo: BrandLogo,
): Promise<string | null> {
  const ready = readyLogoUrl(userId, logo);
  if (ready) return ready;
  const { path } = logo;
  try {
    // One call per logo: the batch signer accepts a `transform` and silently ignores it.
    const { data, error } = await supabase.storage
      .from('brand-profile-assets')
      .createSignedUrl(
        path,
        LOGO_URL_TTL_SECONDS,
        RESIZABLE_LOGO.test(path)
          ? { transform: { width: LOGO_EDGE, height: LOGO_EDGE, resize: 'contain' } }
          : undefined,
      );
    if (error || !data?.signedUrl) {
      console.error('[brandLogo] sign failed', { path, error });
      return null;
    }
    rememberSignedUrl(reuseKey(userId, logo), data.signedUrl, LOGO_URL_TTL_SECONDS);
    return data.signedUrl;
  } catch (error) {
    console.error('[brandLogo] sign failed', { path, error });
    return null;
  }
}
