import 'server-only';

// The two languages of a Live page (owner decision 2026-12-16), read once per request:
// - the reader's (liveLocale.ts): the chrome around the canvas — the header, menus, the chat —
//   follows it, as the rest of the app follows the account's language;
// - the canvas's: every board reads in the brand account's language (brand_profiles
//   .content_language, contracts brandLocale.ts), whoever reads it, as the Backend writes and
//   serves it.
// A reader's read that fails reads in English; a canvas read that fails speaks Spanish, as the
// Backend's does.

import { type LiveLocale, liveLocaleOfContentLanguage } from '@continuum/contracts';
import { cookies } from 'next/headers';
import { cache } from 'react';
import { getActiveBrandContext } from '@/lib/brands/active-brand-context';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { LIVE_LOCALE_COOKIE, liveLocaleOfChoice } from './liveLocale';

export async function readReaderLiveLocale(): Promise<LiveLocale> {
  try {
    const cookieStore = await cookies();
    const cookie = cookieStore.get(LIVE_LOCALE_COOKIE)?.value;
    if (cookie) return liveLocaleOfChoice({ cookie });
    const supabase = await createSupabaseServerClient();
    const { data } = await supabase.auth.getClaims();
    const metadata = (data?.claims as { user_metadata?: { ui_locale?: unknown } } | undefined)
      ?.user_metadata;
    return liveLocaleOfChoice({ account: metadata?.ui_locale });
  } catch {
    return liveLocaleOfChoice({});
  }
}

export const readLiveReaderLocale = cache(readReaderLiveLocale);

/** The language one brand's pages are written in: its account's, whoever reads (the old Inicio
 *  reads it for the brand it renders, Live's canvas for the active brand). */
async function readBrandContentLocale(brandId: string): Promise<LiveLocale> {
  try {
    const supabase = await createSupabaseServerClient();
    const { data } = await supabase
      .schema('brand_profiles')
      .from('brand_profiles')
      .select('content_language')
      .eq('id', brandId)
      .maybeSingle();
    const language = (data as { content_language?: unknown } | null)?.content_language;
    return liveLocaleOfContentLanguage(typeof language === 'string' ? language : null);
  } catch {
    return liveLocaleOfContentLanguage(null);
  }
}

export const readBrandLocale = cache(readBrandContentLocale);

/** The language the active brand's canvas is in: the brand account's, whoever reads. */
export async function readCanvasLiveLocale(): Promise<LiveLocale> {
  try {
    const { activeBrandId } = await getActiveBrandContext();
    if (!activeBrandId) return liveLocaleOfContentLanguage(null);
    return await readBrandLocale(activeBrandId);
  } catch {
    return liveLocaleOfContentLanguage(null);
  }
}

export const readLiveCanvasLocale = cache(readCanvasLiveLocale);
