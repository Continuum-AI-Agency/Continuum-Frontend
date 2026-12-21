'use server';

import { revalidatePath } from 'next/cache';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { getCookieLocale, restoreAccountLocale } from '@/i18n/server';
import { log } from '@/lib/observability/logger';
import { resolveHeadersOrigin } from '@/lib/server/origin';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { IMPERSONATION_COOKIE, isImpersonationMarked } from './impersonation';
import { buildAuthCallbackUrl, resolveAuthRedirectPath } from './redirect';
import type { EmailCodeInput, MagicLinkInput, PasswordSignInInput } from './schemas';
import { emailCodeSchema, magicLinkSchema, passwordSignInSchema } from './schemas';

async function resolveRuntimeSiteUrl(): Promise<string> {
  const headerStore = await headers();
  const fallback = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';
  return resolveHeadersOrigin(headerStore, fallback);
}

// `retryLater` marks a send the email provider refused (quota spent, rate limit): an immediate
// retry cannot succeed, so the form holds its send button instead of letting it be hammered.
type ActionResult<T = void> =
  | { success: true; data: T }
  | { success: false; error: string; retryLater?: true };

const SAFE_ERROR_MESSAGES = {
  'Invalid login credentials': 'invalidCredentials',
  'Email not confirmed': 'emailNotConfirmed',
  'User already registered': 'alreadyRegistered',
  'Token has expired or is invalid': 'expiredCode',
  'Invalid email address': 'invalidEmail',
  'Password is required': 'requiredPassword',
  'Enter the code from your email': 'emailCodeRequired',
  'Invalid input': 'invalidInput',
  'Failed to initialize Google sign-in. Please try again': 'googleInitFailed',
} as const;

async function getSafeErrorMessage(error: Error | { message: string }): Promise<string> {
  const t = await getTranslations({ locale: await getCookieLocale(), namespace: 'auth' });
  const message = error.message;

  if (Object.hasOwn(SAFE_ERROR_MESSAGES, message)) {
    return t(SAFE_ERROR_MESSAGES[message as keyof typeof SAFE_ERROR_MESSAGES]);
  }

  if (message.toLowerCase().includes('network') || message.toLowerCase().includes('fetch')) {
    return t('networkError');
  }

  console.error('[AUTH_ERROR] Unmapped error:', {
    message,
    timestamp: new Date().toISOString(),
  });

  return t('unexpectedError');
}

type AuthErrorLike = { name?: string; message?: string; status?: number; code?: string };

// A failed send (SMTP quota spent, provider down) reaches auth-js as a 5xx whose body may be empty,
// leaving a message of just '{}' (2026-11-09), so status and code are what identify it. Only the
// send action asks: a 5xx from sign-out or password sign-in has nothing to do with email. A 429 is
// either the project's email budget or the per-IP sign-in limit (a whole office behind one NAT).
async function emailSendFailureMessage(error: unknown): Promise<string | null> {
  const { name, message = '', status, code } = (error ?? {}) as AuthErrorLike;
  const rateLimited =
    status === 429 || code === 'over_email_send_rate_limit' || code === 'over_request_rate_limit';
  const sendFailed =
    code === 'unexpected_failure' ||
    (status !== undefined && status >= 500) ||
    /sending .*email/i.test(message);

  if (!rateLimited && !sendFailed) return null;

  // The provider's message can name the recipient, so the event carries the classification only.
  const context = {
    reason: rateLimited ? 'rate_limited' : 'send_failed',
    status,
    code,
    errorName: name,
  };
  if (rateLimited) log.warn('auth.email_send_failed', context);
  else log.error('auth.email_send_failed', undefined, context);

  const t = await getTranslations({ locale: await getCookieLocale(), namespace: 'auth' });
  return t('emailSendFailed');
}

async function sendFailure(error: unknown): Promise<ActionResult> {
  const refused = await emailSendFailureMessage(error);
  return refused
    ? { success: false, error: refused, retryLater: true }
    : { success: false, error: await getSafeErrorMessage(error as Error) };
}

// Sign out ends THIS browser's session only. auth-js defaults to 'global', which ended every
// session of the account on every device — the customer's own devices too, when an admin pressed
// it under an impersonation link (PP-DT-C-signout-ends-every-device).
export async function logoutAction(): Promise<ActionResult> {
  return endSessions('local');
}

// Sign out of all devices (Settings → Profile). A session opened from an impersonation link is
// refused before anything is signed out: it would end the customer's sessions on their devices.
export async function logoutEverywhereAction(): Promise<ActionResult> {
  if (isImpersonationMarked(await cookies())) {
    const t = await getTranslations({ locale: await getCookieLocale(), namespace: 'auth' });
    return { success: false, error: t('signOutEverywhereRefused') };
  }

  return endSessions('global');
}

async function endSessions(scope: 'local' | 'global'): Promise<ActionResult> {
  const supabase = await createSupabaseServerClient();
  const cookieStore = await cookies();

  try {
    const { error } = await supabase.auth.signOut({ scope });

    if (error) {
      return {
        success: false,
        error: await getSafeErrorMessage(error),
      };
    }

    cookieStore.delete(IMPERSONATION_COOKIE);
    revalidatePath('/', 'layout');
    redirect('/login');
  } catch (error) {
    if ((error as Error).message?.includes('NEXT_REDIRECT')) {
      throw error;
    }

    return {
      success: false,
      error: await getSafeErrorMessage(error as Error),
    };
  }
}

export async function signInWithGoogleAction(
  redirectTo?: string,
): Promise<ActionResult<{ url: string }>> {
  const supabase = await createSupabaseServerClient();
  const siteUrl = await resolveRuntimeSiteUrl();
  const oauthRedirectTo = buildAuthCallbackUrl({ siteUrl, next: redirectTo });

  try {
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: oauthRedirectTo,
      },
    });

    if (error) {
      return {
        success: false,
        error: await getSafeErrorMessage(error),
      };
    }

    if (!data.url) {
      return {
        success: false,
        error: await getSafeErrorMessage({
          message: 'Failed to initialize Google sign-in. Please try again',
        }),
      };
    }

    return {
      success: true,
      data: { url: data.url },
    };
  } catch (error) {
    return {
      success: false,
      error: await getSafeErrorMessage(error as Error),
    };
  }
}

export async function signInWithPasswordAction(
  input: PasswordSignInInput,
): Promise<ActionResult<{ redirectPath: string }>> {
  const validation = passwordSignInSchema.safeParse(input);

  if (!validation.success) {
    return {
      success: false,
      error: await getSafeErrorMessage({
        message: validation.error.issues[0]?.message || 'Invalid input',
      }),
    };
  }

  const supabase = await createSupabaseServerClient();
  const siteUrl = await resolveRuntimeSiteUrl();

  try {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: validation.data.email,
      password: validation.data.password,
    });

    if (error) {
      return {
        success: false,
        error: await getSafeErrorMessage(error),
      };
    }

    if (data?.user) await restoreAccountLocale(data.user.user_metadata);
    // A password or e-mail-code sign-in is never an impersonation: a marker left by an
    // impersonated session that ended without Sign out would otherwise label this user's own
    // session as someone else's (src/lib/auth/impersonation.ts).
    (await cookies()).delete(IMPERSONATION_COOKIE);
    revalidatePath('/', 'layout');

    return {
      success: true,
      data: {
        redirectPath: resolveAuthRedirectPath({
          requestedRedirect: validation.data.redirectTo,
          siteUrl,
        }),
      },
    };
  } catch (error) {
    return {
      success: false,
      error: await getSafeErrorMessage(error as Error),
    };
  }
}

export async function sendMagicLinkAction(input: MagicLinkInput): Promise<ActionResult> {
  const validation = magicLinkSchema.safeParse(input);

  if (!validation.success) {
    return {
      success: false,
      error: await getSafeErrorMessage({
        message: validation.error.issues[0]?.message || 'Invalid input',
      }),
    };
  }

  const supabase = await createSupabaseServerClient();
  const siteUrl = await resolveRuntimeSiteUrl();
  const emailRedirectTo = buildAuthCallbackUrl({ siteUrl, next: validation.data.redirectTo });

  try {
    const { error } = await supabase.auth.signInWithOtp({
      email: validation.data.email,
      options: {
        emailRedirectTo,
        shouldCreateUser: true,
      },
    });

    if (error) return sendFailure(error);

    return {
      success: true,
      data: undefined,
    };
  } catch (error) {
    return sendFailure(error);
  }
}

export async function verifyEmailCodeAction(
  input: EmailCodeInput,
): Promise<ActionResult<{ redirectPath: string }>> {
  const validation = emailCodeSchema.safeParse(input);

  if (!validation.success) {
    return {
      success: false,
      error: await getSafeErrorMessage({
        message: validation.error.issues[0]?.message || 'Invalid input',
      }),
    };
  }

  const supabase = await createSupabaseServerClient();
  const siteUrl = await resolveRuntimeSiteUrl();

  try {
    const { data, error } = await supabase.auth.verifyOtp({
      email: validation.data.email,
      token: validation.data.token,
      type: 'email',
    });

    if (error) {
      return {
        success: false,
        error: await getSafeErrorMessage(error),
      };
    }

    if (data?.user) await restoreAccountLocale(data.user.user_metadata);
    // A password or e-mail-code sign-in is never an impersonation: a marker left by an
    // impersonated session that ended without Sign out would otherwise label this user's own
    // session as someone else's (src/lib/auth/impersonation.ts).
    (await cookies()).delete(IMPERSONATION_COOKIE);
    revalidatePath('/', 'layout');

    return {
      success: true,
      data: {
        redirectPath: resolveAuthRedirectPath({
          requestedRedirect: validation.data.redirectTo,
          siteUrl,
        }),
      },
    };
  } catch (error) {
    return {
      success: false,
      error: await getSafeErrorMessage(error as Error),
    };
  }
}
