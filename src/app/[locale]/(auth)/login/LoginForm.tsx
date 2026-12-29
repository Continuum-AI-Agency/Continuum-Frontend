'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { useForm } from 'react-hook-form';
import { EmailSent } from '@/components/auth/EmailSent';
import { FormAlert } from '@/components/auth/FormAlert';
import { FormInput } from '@/components/auth/FormInput';
import { Spinner } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/useAuth';
import { useValidationErrorMap } from '@/i18n/validation';
import type { PasswordSignInInput } from '@/lib/auth/schemas';
import { cn } from '@/lib/utils';
import { readLoginParams } from './loginParams';

const subscribeToNothing = () => () => undefined;

// Not useSearchParams(): under Cache Components that hook costs the route its static page.
function useQueryString(): string {
  return useSyncExternalStore(
    subscribeToNothing,
    () => window.location.search,
    () => '',
  );
}

// Held from the top, so a password field or an error never moves what is above it.
const position = 'mx-auto mb-auto w-full max-w-md lg:mt-[14dvh]';
const enter =
  'motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-2 motion-safe:duration-300';

export function LoginForm({ onPendingChange }: { onPendingChange?: (pending: boolean) => void }) {
  const tUi = useTranslations('auth');
  const { redirectTo, errorKey } = readLoginParams(useQueryString());
  const [linkErrorDismissed, setLinkErrorDismissed] = useState(false);
  const validationErrorMap = useValidationErrorMap();

  const {
    sendMagicLink,
    signInWithPassword,
    verifyEmailCode,
    signInWithGooglePopup,
    isPending,
    isGooglePending,
    isEmailSendHeld,
    error: authError,
    clearError: clearAuthError,
  } = useAuth();
  const error = authError ?? (errorKey && !linkErrorDismissed ? tUi(errorKey) : null);
  const clearError = () => {
    setLinkErrorDismissed(true);
    clearAuthError();
  };
  const busy = isPending || isGooglePending;
  useEffect(() => onPendingChange?.(busy), [busy, onPendingChange]);
  const [emailSent, setEmailSent] = useState(false);
  const [submittedEmail, setSubmittedEmail] = useState('');
  const [usePassword, setUsePassword] = useState(false);

  const {
    register,
    handleSubmit,
    resetField,
    formState: { errors },
  } = useForm<PasswordSignInInput>({
    // The schemas load on submit with their resolver: zod would otherwise ride /login's first load.
    resolver: async (values, context, options) => {
      const [{ zodResolver }, { createAuthSchemas }] = await Promise.all([
        import('@hookform/resolvers/zod'),
        import('@/lib/auth/schemas'),
      ]);
      const { magicLinkFormSchema, passwordSignInSchema } = createAuthSchemas({
        invalidEmail: tUi('invalidEmail'),
        requiredPassword: tUi('requiredPassword'),
        emailCodeRequired: tUi('emailCodeRequired'),
      });
      return zodResolver(usePassword ? passwordSignInSchema : magicLinkFormSchema, {
        error: validationErrorMap,
      })(values, context, options);
    },
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = async (data: PasswordSignInInput) => {
    clearError();
    setSubmittedEmail(data.email);

    if (usePassword) {
      const success = await signInWithPassword({
        email: data.email,
        password: data.password,
        redirectTo,
      });
      if (success) {
        const posthog = await import('posthog-js');
        posthog.default.capture('user_logged_in', { method: 'password', email: data.email });
      }
      return;
    }

    const success = await sendMagicLink({ email: data.email, redirectTo });
    if (success) {
      const posthog = await import('posthog-js');
      posthog.default.capture('user_logged_in', { method: 'magic_link', email: data.email });
      setEmailSent(true);
    }
  };

  const toggleSignInMethod = () => {
    clearError();
    resetField('password');
    setUsePassword((current) => !current);
  };

  const handleResend = async () => {
    if (submittedEmail) {
      await sendMagicLink({ email: submittedEmail, redirectTo });
    }
  };

  const handleVerifyCode = async (token: string) => {
    const success = await verifyEmailCode({ email: submittedEmail, token, redirectTo });
    if (success) {
      const posthog = await import('posthog-js');
      posthog.default.capture('user_logged_in', { method: 'email_code', email: submittedEmail });
    }
  };

  const submitLabel = usePassword
    ? tUi(isPending ? 'm_6ca8910ee6' : 'm_ada2e9e96f')
    : tUi(isPending ? 'm_0351c1e78f' : 'm_99d6c7111f');

  if (emailSent) {
    return (
      <div className={cn(position, enter)}>
        <EmailSent
          email={submittedEmail}
          onVerifyCode={handleVerifyCode}
          onResend={handleResend}
          isResendHeld={isEmailSendHeld}
          isPending={isPending}
          error={error}
        />
      </div>
    );
  }

  return (
    <>
      <div className={position}>
        <h1 className="text-balance text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
          {tUi('m_ce962e4b91')}
        </h1>
        <p className="mt-2 text-pretty text-sm leading-6 text-secondary sm:text-base">
          {usePassword ? tUi('m_00d20da7a3') : tUi('signInIntro')}
        </p>

        {error && (
          <div className="mt-5">
            <FormAlert message={error} variant="error" />
          </div>
        )}

        <Button
          type="button"
          size="lg"
          variant="outline"
          onClick={() => {
            clearError();
            void signInWithGooglePopup(redirectTo);
          }}
          disabled={busy}
          className="mt-6 min-h-12 w-full gap-2.5 text-base font-medium"
        >
          {isGooglePending ? (
            <>
              <Spinner className="size-4 animate-spin" />
              {tUi('m_c1f3b71fdf')}
            </>
          ) : (
            <>
              <svg aria-hidden="true" className="h-5 w-5" focusable="false" viewBox="0 0 24 24">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                />
              </svg>
              {tUi('m_ccc5b0edaa')}
            </>
          )}
        </Button>

        <div className="my-5 flex items-center gap-4 text-sm text-secondary">
          <div className="flex-1 border-t border-border" />
          {tUi('orDivider')}
          <div className="flex-1 border-t border-border" />
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <FormInput
            {...register('email')}
            id="email"
            type="email"
            label={tUi('m_c94d3175a6')}
            placeholder={tUi('m_8cdbba4325')}
            autoComplete="email"
            error={errors.email?.message}
            disabled={isPending}
          />

          {usePassword && (
            <div className={enter}>
              <FormInput
                {...register('password')}
                id="password"
                type="password"
                label={tUi('m_8be3c943b1')}
                placeholder={tUi('m_1378167d52')}
                autoComplete="current-password"
                error={errors.password?.message}
                disabled={isPending}
              />
            </div>
          )}

          <Button
            type="submit"
            size="lg"
            variant="cta"
            disabled={isPending || (isEmailSendHeld && !usePassword)}
            className="min-h-12 w-full text-base font-semibold"
          >
            {isPending && <Spinner className="size-4 animate-spin" />}
            {submitLabel}
          </Button>

          {/* `text-secondary` is a custom utility (globals.css). An opacity modifier on it
              resolves to the unrelated Tailwind `--secondary` cyan. */}
          <button
            type="button"
            onClick={toggleSignInMethod}
            disabled={isPending}
            className="mx-auto flex min-h-11 items-center rounded-md px-3 text-sm text-secondary underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/45 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {usePassword ? tUi('useEmailLink') : tUi('usePassword')}
          </button>
        </form>
      </div>

      <p className="mx-auto w-full max-w-md text-pretty text-xs leading-5 text-secondary">
        {tUi.rich('legalAgreement', {
          terms: (chunks) => (
            <Link
              href="/terms"
              prefetch={false}
              className="underline underline-offset-2 hover:text-foreground"
            >
              {chunks}
            </Link>
          ),
          privacy: (chunks) => (
            <Link
              href="/privacy"
              prefetch={false}
              className="underline underline-offset-2 hover:text-foreground"
            >
              {chunks}
            </Link>
          ),
        })}
      </p>
    </>
  );
}
