import 'server-only';

// The two languages of a Live page (owner decision 2026-12-16), read once per request:
// - the reader's (liveLocale.ts): the chrome around the canvas — the header, menus, the chat —
//   follows it; it is the one language the rest of the app reads too (routing.ts);
// - the canvas's: every board reads in the brand account's language (brand_profiles
//   .content_language, contracts brandLocale.ts), whoever reads it, as the Backend writes and
//   serves it.
// A reader's read that fails reads in English; a canvas read that fails speaks Spanish, as the
// Backend's does.

import { type LiveLocale, liveLocaleOfContentLanguage } from '@continuum/contracts';
import { cache } from 'react';
import { readReaderLocale } from '@/i18n/readerLocale.server';
import { getActiveBrandContext } from '@/lib/brands/active-brand-context';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { liveLocaleOfUiLocale } from './liveLocale';

export async function readReaderLiveLocale(): Promise<LiveLocale> {
  try {
    return liveLocaleOfUiLocale(await readReaderLocale());
  } catch {
    return 'en';
  }
}

export const readLiveReaderLocale = cache(readReaderLiveLocale);

/** The language the active brand's canvas is in: the brand account's, whoever reads. */
export async function readCanvasLiveLocale(): Promise<LiveLocale> {
  try {
    const { activeBrandId } = await getActiveBrandContext();
    if (!activeBrandId) return liveLocaleOfContentLanguage(null);
    const supabase = await createSupabaseServerClient();
    const { data } = await supabase
      .schema('brand_profiles')
      .from('brand_profiles')
      .select('content_language')
      .eq('id', activeBrandId)
      .maybeSingle();
    const language = (data as { content_language?: unknown } | null)?.content_language;
    return liveLocaleOfContentLanguage(typeof language === 'string' ? language : null);
  } catch {
    return liveLocaleOfContentLanguage(null);
  }
}

export const readLiveCanvasLocale = cache(readCanvasLiveLocale);
