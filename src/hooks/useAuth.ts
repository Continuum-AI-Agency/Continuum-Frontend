'use client';

import { useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';
import { useRouter } from '@/i18n/navigation';
import {
  logoutAction,
  logoutEverywhereAction,
  sendMagicLinkAction,
  signInWithGoogleAction,
  signInWithPasswordAction,
  verifyEmailCodeAction,
} from '@/lib/auth/actions';
import type { EmailCodeInput, MagicLinkInput, PasswordSignInInput } from '@/lib/auth/schemas';
import { buildOAuthStartUrl } from '@/lib/oauth';
import { openCenteredPopup, waitForPopupMessage } from '@/lib/popup';
import { purgeStorageForLogout } from '@/lib/storage/brandScopedStorage';
import { teardownAll } from '@/lib/storage/storeRegistry';

type UseAuthOptions = {
  initialError?: string;
};

type SignInResult = Awaited<ReturnType<typeof signInWithPasswordAction>>;

// Auth refuses a second email to the same address inside its frequency window, and a send the
// provider refused (quota spent) will not go through on an immediate retry either. Holding the
// send button for this long stops resend loops that spend the project's hourly email budget.
export const EMAIL_SEND_HOLD_MS = 60_000;

export function useAuth(options?: UseAuthOptions) {
  const uiText = useTranslations('common');
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(options?.initialError ?? null);
  const [isGooglePending, setIsGooglePending] = useState(false);
  const [isEmailSendHeld, setIsEmailSendHeld] = useState(false);
  const router = useRouter();

  const endSessions = async (signOut: typeof logoutAction): Promise<boolean> => {
    setError(null);

    // Clear brand-scoped and user-ephemeral client state first so a different
    // account logging in afterwards (same browser/tab) inherits nothing.
    try {
      teardownAll();
    } catch {
      // Best effort: storage teardown must never block the server sign-out.
    }
    try {
      purgeStorageForLogout();
    } catch {
      // Best effort, as above: blocked storage holds nothing a next account could inherit.
    }

    return new Promise((resolve) => {
      startTransition(async () => {
        const result = await signOut();

        if (!result.success) {
          setError(result.error);
          resolve(false);
        } else {
          resolve(true);
        }
      });
    });
  };

  /** Signs out of this browser only. */
  const logout = () => endSessions(logoutAction);

  /** Signs out of every device the account is signed in on (Settings → Profile). */
  const logoutEverywhere = () => endSessions(logoutEverywhereAction);

  const sendMagicLink = async (input: MagicLinkInput): Promise<boolean> => {
    setError(null);

    return new Promise((resolve) => {
      startTransition(async () => {
        const result = await sendMagicLinkAction(input);

        if (result.success || result.retryLater) {
          setIsEmailSendHeld(true);
          setTimeout(() => setIsEmailSendHeld(false), EMAIL_SEND_HOLD_MS);
        }

        if (!result.success) {
          setError(result.error);
          resolve(false);
        } else {
          resolve(true);
        }
      });
    });
  };

  const completeSignIn = async (signIn: () => Promise<SignInResult>): Promise<boolean> => {
    setError(null);

    return new Promise((resolve) => {
      startTransition(async () => {
        const result = await signIn();

        if (!result.success) {
          setError(result.error);
          resolve(false);
          return;
        }

        // The action set the session cookie server-side; refresh so the server
        // tree re-renders as authenticated before navigating.
        router.refresh();
        router.replace(result.data.redirectPath);
        resolve(true);
      });
    });
  };

  const signInWithPassword = (input: PasswordSignInInput) =>
    completeSignIn(() => signInWithPasswordAction(input));

  const verifyEmailCode = (input: EmailCodeInput) =>
    completeSignIn(() => verifyEmailCodeAction(input));

  const signInWithGooglePopup = async (redirectTo?: string): Promise<void> => {
    setError(null);
    setIsGooglePending(true);

    try {
      const url = buildOAuthStartUrl('google', 'login', { popup: true });
      const popup = openCenteredPopup(url, 'Continue with Google');

      if (!popup) {
        const result = await signInWithGoogleAction(redirectTo);
        if (!result.success) {
          setError(result.error);
          return;
        }
        router.push(result.data.url);
        return;
      }

      type OAuthSuccess = {
        type: 'oauth:success';
        provider: string | null;
        context: string;
        accountId: string | null;
      };
      type OAuthError = {
        type: 'oauth:error';
        provider: string | null;
        context: string;
        message: string;
      };

      const message = await Promise.race<OAuthSuccess | OAuthError>([
        waitForPopupMessage<OAuthSuccess>('oauth:success', {
          predicate: (m) => (m as OAuthSuccess).context === 'login',
          timeoutMs: 120000,
        }),
        waitForPopupMessage<OAuthError>('oauth:error', {
          predicate: (m) => (m as OAuthError).context === 'login',
          timeoutMs: 120000,
        }),
      ]);

      if ((message as OAuthError).type === 'oauth:error') {
        setError(uiText('authPopupFailed'));
        return;
      }

      try {
        popup.close();
      } catch {
        // The sign-in already landed; a popup the browser will not close is left for the person.
      }

      router.refresh();
      const nextRedirect = redirectTo ?? '/dashboard';
      router.replace(nextRedirect);
    } catch {
      setError(uiText('authPopupFailed'));
    } finally {
      setIsGooglePending(false);
    }
  };

  const clearError = () => setError(null);

  return {
    logout,
    logoutEverywhere,
    sendMagicLink,
    signInWithPassword,
    verifyEmailCode,
    signInWithGooglePopup,
    isPending,
    isGooglePending,
    isEmailSendHeld,
    error,
    setError,
    clearError,
  };
}
