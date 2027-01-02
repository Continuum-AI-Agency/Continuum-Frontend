import 'server-only';

// The reader's language for this request, read the way the proxy settles it (routing.ts
// resolveUiLocale), for what renders outside the [locale] segment's own answer: Live's chrome and
// the Live calls it names a language for.

import { cookies, headers } from 'next/headers';
import { isImpersonationMarked } from '@/lib/auth/impersonation';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { liveLocaleCookieName, localeCookieName, type UiLocale } from './config';
import { resolveUiLocale } from './routing';

async function accountLocale(): Promise<unknown> {
  try {
    const supabase = await createSupabaseServerClient();
    const { data } = await supabase.auth.getClaims();
    const claims = data?.claims as { user_metadata?: { ui_locale?: unknown } } | undefined;
    return claims?.user_metadata?.ui_locale;
  } catch {
    return undefined;
  }
}

export async function readReaderLocale(): Promise<UiLocale> {
  const [cookieStore, headerStore] = await Promise.all([cookies(), headers()]);
  return resolveUiLocale({
    account: isImpersonationMarked(cookieStore) ? undefined : await accountLocale(),
    liveCookie: cookieStore.get(liveLocaleCookieName)?.value,
    cookie: cookieStore.get(localeCookieName)?.value,
    acceptLanguage: headerStore.get('accept-language'),
  });
}
