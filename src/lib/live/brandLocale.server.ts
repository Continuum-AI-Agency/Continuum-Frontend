import 'server-only';

// The language a brand's Live page speaks, read on the server: brand_profiles.content_language
// through liveLocaleOfContentLanguage (English when it says so, Spanish otherwise). Once per
// request — the post-auth layout's Now read and the page share it. A read that fails falls back to
// what an unset column means (Spanish), never to the reader's account language.

import { type LiveLocale, liveLocaleOfContentLanguage } from '@continuum/contracts';
import { cache } from 'react';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export async function readBrandLiveLocale(brandId: string): Promise<LiveLocale> {
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .schema('brand_profiles')
      .from('brand_profiles')
      .select('content_language')
      .eq('id', brandId)
      .maybeSingle();
    return liveLocaleOfContentLanguage(error ? null : (data?.content_language ?? null));
  } catch {
    return liveLocaleOfContentLanguage(null);
  }
}

export const readLiveBrandLocale = cache(readBrandLiveLocale);
