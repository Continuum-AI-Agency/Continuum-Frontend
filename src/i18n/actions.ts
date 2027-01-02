'use server';

import { cookies } from 'next/headers';
import { getTranslations } from 'next-intl/server';
import { isImpersonationMarked } from '@/lib/auth/impersonation';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { isUiLocale } from './config';
import { getCookieLocale, setLocaleCookie } from './server';

export async function setUiLocaleAction(
  input: unknown,
  scope: unknown,
): Promise<{ success: true } | { success: false; error: string }> {
  const t = await getTranslations({ locale: await getCookieLocale(), namespace: 'common' });
  if (!isUiLocale(input) || (scope !== 'account' && scope !== 'browser')) {
    return { success: false, error: t('languageSaveFailed') };
  }

  try {
    // An admin impersonating a customer keeps the choice on this browser only: the account's
    // language is the customer's.
    if (scope === 'account' && !isImpersonationMarked(await cookies())) {
      const supabase = await createSupabaseServerClient();
      const { data, error } = await supabase.auth.getClaims();
      if (error || !data?.claims?.sub) {
        return { success: false, error: t('languageSaveFailed') };
      }
      const { error: saveError } = await supabase.auth.updateUser({ data: { ui_locale: input } });
      if (saveError) return { success: false, error: t('languageSaveFailed') };
      // The account is the one language source (routing.ts), read from the session token's
      // claims. Renew the token so the next request reads the new choice, not the old one until
      // the token expires. A failed renewal keeps the saved choice for the next token.
      await supabase.auth.refreshSession().catch(() => null);
    }
    await setLocaleCookie(input);
    return { success: true };
  } catch {
    return { success: false, error: t('languageSaveFailed') };
  }
}
