import 'server-only';

import { type NextRequest, NextResponse } from 'next/server';
import { getTranslations } from 'next-intl/server';
import type { UiLocale } from '@/i18n/config';
import { getCookieLocale, restoreAccountLocale } from '@/i18n/server';
import { resolveCallbackContext } from '@/lib/auth/callback-context';
import {
  IMPERSONATION_COOKIE,
  IMPERSONATION_COOKIE_OPTIONS,
  IMPERSONATION_COOKIE_VALUE,
} from '@/lib/auth/impersonation';
import { escapePopupHtml, popupScriptJson } from '@/lib/auth/popup-html';
import { resolveAuthRedirectPath } from '@/lib/auth/redirect';
import { createSupabaseServerClient } from '@/lib/supabase/server';

function renderPopupAwareResult(
  t: (
    key:
      | 'authentication'
      | 'authenticationFailed'
      | 'authenticationComplete'
      | 'closeWindow'
      | 'redirecting',
  ) => string,
  locale: UiLocale,
  options: {
    success: boolean;
    context: string;
    provider: string | null;
    message?: string;
    fallbackRedirect: string;
    isPopup?: boolean;
  },
) {
  const { success, message, fallbackRedirect, context, provider, isPopup } = options;
  const payload = success
    ? {
        type: 'oauth:success',
        provider,
        context,
        accountId: null,
      }
    : {
        type: 'oauth:error',
        provider,
        context,
        message: message ?? t('authenticationFailed'),
      };

  const html = `<!DOCTYPE html>
<html lang="${locale}">
  <head><meta charset="utf-8" /><title>${escapePopupHtml(t('authentication'))}</title></head>
  <body style="font-family: sans-serif; display: grid; min-height: 100vh; place-items: center;">
    <div>
      <p>${escapePopupHtml(success ? t('authenticationComplete') : t('authenticationFailed'))}</p>
      <p>${escapePopupHtml(isPopup ? t('closeWindow') : t('redirecting'))}</p>
    </div>
    <script>
      (function () {
        const isPopup = ${!!isPopup};
        try {
          var payload = ${popupScriptJson(payload)};
          if (isPopup && window.opener) {
            window.opener.postMessage(payload, window.location.origin);
            try { window.close(); } catch (_) { /* the opener has the payload; a popup it cannot close stays open */ }
            return;
          }
        } catch (e) {
          // ignore and continue to fallback navigation
        }
        // Fallback for when this page is opened in the main window
        window.location.replace(${popupScriptJson(fallbackRedirect)});
      })();
    </script>
  </body>
</html>`;

  return new NextResponse(html, {
    status: success ? 200 : 400,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

export async function handleAuthCallbackRequest(request: NextRequest): Promise<NextResponse> {
  let locale = await getCookieLocale();
  let t = await getTranslations({ locale, namespace: 'auth' });
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get('code');
  const context = requestUrl.searchParams.get('context');
  const provider = requestUrl.searchParams.get('provider');
  const next = requestUrl.searchParams.get('next');
  const isImpersonating = requestUrl.searchParams.get('impersonate') === 'true';
  const isPopup = requestUrl.searchParams.get('popup') === 'true';
  const origin = requestUrl.origin;
  const cookieContext = request.cookies.get('continuum_oauth_context')?.value;
  const cookieProvider = request.cookies.get('continuum_oauth_provider')?.value;

  const resolved = resolveCallbackContext({
    queryContext: context,
    queryProvider: provider,
    cookieContext,
    cookieProvider,
    defaultContext: 'login',
  });

  if (!code) {
    const response = renderPopupAwareResult(t, locale, {
      success: false,
      context: resolved.context,
      provider: resolved.provider,
      message: t('missingCode'),
      fallbackRedirect: `${origin}/login?error=auth_callback_failed`,
      isPopup,
    });
    response.cookies.delete('continuum_oauth_context');
    response.cookies.delete('continuum_oauth_provider');
    return response;
  }

  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);

    if (error) {
      console.error('[AUTH_CALLBACK] Failed to exchange code for session:', {
        error: error.message,
        timestamp: new Date().toISOString(),
      });
      const response = renderPopupAwareResult(t, locale, {
        success: false,
        context: resolved.context,
        provider: resolved.provider,
        message: t('authenticationFailed'),
        fallbackRedirect: `${origin}/login?error=auth_callback_failed`,
        isPopup,
      });
      response.cookies.delete('continuum_oauth_context');
      response.cookies.delete('continuum_oauth_provider');
      return response;
    }
    if (data?.user) await restoreAccountLocale(data.user.user_metadata);
    locale = await getCookieLocale();
    t = await getTranslations({ locale, namespace: 'auth' });
  } catch (error) {
    console.error('[AUTH_CALLBACK] Unexpected error during OAuth callback:', {
      error: error instanceof Error ? error.message : 'Unknown error',
      timestamp: new Date().toISOString(),
    });
    const response = renderPopupAwareResult(t, locale, {
      success: false,
      context: resolved.context,
      provider: resolved.provider,
      message: t('unexpectedError'),
      fallbackRedirect: `${origin}/login?error=unexpected_error`,
      isPopup,
    });
    response.cookies.delete('continuum_oauth_context');
    response.cookies.delete('continuum_oauth_provider');
    return response;
  }

  const response = renderPopupAwareResult(t, locale, {
    success: true,
    context: resolved.context,
    provider: resolved.provider,
    fallbackRedirect: `${origin}${resolveAuthRedirectPath({
      requestedRedirect: next ?? undefined,
      siteUrl: origin,
    })}`,
    isPopup,
  });

  if (isImpersonating) {
    response.cookies.set(
      IMPERSONATION_COOKIE,
      IMPERSONATION_COOKIE_VALUE,
      IMPERSONATION_COOKIE_OPTIONS,
    );
  }

  response.cookies.delete('continuum_oauth_context');
  response.cookies.delete('continuum_oauth_provider');
  return response;
}
