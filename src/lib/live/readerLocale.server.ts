import 'server-only';

// The language this reader's Live page speaks (liveLocale.ts), read once per request: the post-auth
// layout's Now read and the page share it. A read that fails reads in English.

import type { LiveLocale } from '@continuum/contracts';
import { cookies } from 'next/headers';
import { cache } from 'react';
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
