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
      | 'linkOtherBrowser'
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
            try { window.close(); } catch (_) {}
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

/**
 * The PKCE verifier lives in a cookie of the browser that ASKED for the link. A link opened in
 * another browser or an in-app mail viewer has no verifier, and nothing on this side can fix
 * that: the person has to ask for a new link from here.
 */
export function isCodeVerifierMissing(error: unknown): boolean {
  const { code, name } = (error ?? {}) as { code?: unknown; name?: unknown };
  return code === 'pkce_code_verifier_not_found' || name === 'AuthPKCECodeVerifierMissingError';
}

/** Login in THIS browser, showing why, and returning where the link was going. */
function signInAgainUrl(origin: string, next: string | null): string {
  const redirectTo = resolveAuthRedirectPath({
    requestedRedirect: next ?? undefined,
    siteUrl: origin,
  });
  return `${origin}/login?error=link_other_browser&redirectTo=${encodeURIComponent(redirectTo)}`;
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
      const otherBrowser = isCodeVerifierMissing(error);
      console.error('[AUTH_CALLBACK] Failed to exchange code for session:', {
        error: error.message,
        code: (error as { code?: unknown }).code,
        timestamp: new Date().toISOString(),
      });
      const response = renderPopupAwareResult(t, locale, {
        success: false,
        context: resolved.context,
        provider: resolved.provider,
        message: otherBrowser ? t('linkOtherBrowser') : t('authenticationFailed'),
        fallbackRedirect: otherBrowser
          ? signInAgainUrl(origin, next)
          : `${origin}/login?error=auth_callback_failed`,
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
  } else {
    // Any other sign-in is the person's own: drop a marker an earlier impersonated session left
    // behind when it ended without Sign out.
    response.cookies.delete(IMPERSONATION_COOKIE);
  }

  response.cookies.delete('continuum_oauth_context');
  response.cookies.delete('continuum_oauth_provider');
  return response;
}
