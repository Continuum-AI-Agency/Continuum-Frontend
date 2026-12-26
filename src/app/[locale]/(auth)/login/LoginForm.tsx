'use client';

import { motion } from 'motion/react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useState, useSyncExternalStore } from 'react';
import { useForm } from 'react-hook-form';
import { EmailSent } from '@/components/auth/EmailSent';
import { FormAlert } from '@/components/auth/FormAlert';
import { FormInput } from '@/components/auth/FormInput';
import { Spinner } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/useAuth';
import { useValidationErrorMap } from '@/i18n/validation';
import type { PasswordSignInInput } from '@/lib/auth/schemas';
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

export function LoginForm() {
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

  return !emailSent ? (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
    >
      {/* `layout` lets the panel morph its height when the password field
          appears, rather than snapping to the new size. */}
      <motion.section
        layout
        transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
        className="glass-panel rounded-[1.75rem] border-subtle p-5 shadow-[0_24px_70px_-28px_rgba(15,23,42,0.55)] sm:rounded-[2rem] sm:p-8"
      >
        <div className="mb-5 sm:mb-8">
          <h1 className="mb-1 text-balance text-2xl font-bold tracking-tight text-foreground sm:mb-2 sm:text-3xl">
            {tUi('m_ce962e4b91')}
          </h1>
          <p className="text-pretty text-sm leading-6 text-secondary sm:text-base">
            {usePassword ? tUi('m_00d20da7a3') : tUi('m_0943a0f1bf')}
          </p>
        </div>

        {error && <FormAlert message={error} variant="error" />}

        <form onSubmit={handleSubmit(onSubmit)} className="mt-4 space-y-4 sm:mt-6 sm:space-y-5">
          <FormInput
            {...register('email')}
            id="email"
            type="email"
            label={tUi('m_c94d3175a6')}
            placeholder={tUi('m_8cdbba4325')}
            error={errors.email?.message}
            disabled={isPending}
          />

          {usePassword && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            >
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
            </motion.div>
          )}

          <Button
            type="submit"
            size="lg"
            variant="cta"
            disabled={isPending || (isEmailSendHeld && !usePassword)}
            className="w-full min-h-11 rounded-xl py-3 font-semibold shadow-[0_14px_28px_-14px_rgba(17,24,39,0.55)] hover:shadow-[0_18px_36px_-16px_rgba(17,24,39,0.65)] active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isPending ? (
              <span className="flex items-center justify-center gap-2">
                <Spinner className="h-4 w-4 animate-spin" />
                {usePassword ? tUi('m_6ca8910ee6') : tUi('m_0351c1e78f')}
              </span>
            ) : usePassword ? (
              tUi('m_ada2e9e96f')
            ) : (
              tUi('m_99d6c7111f')
            )}
          </Button>

          {/* `text-secondary` is a custom utility (globals.css) resolving to a
              muted grey. Do NOT add an opacity modifier — `text-secondary/70`
              resolves to the unrelated Tailwind `--secondary` cyan instead. */}
          <div className="flex justify-center">
            <button
              type="button"
              onClick={toggleSignInMethod}
              disabled={isPending}
              className="rounded text-xs text-secondary opacity-70 transition-opacity hover:underline hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {usePassword ? tUi('m_6c537a0439') : tUi('m_b04e3410b5')}
            </button>
          </div>
        </form>

        <div className="my-6 flex items-center gap-4 text-sm text-secondary">
          <div className="flex-1 border-t border-subtle" />
          {tUi('m_ef46e9b63c')}
          <div className="flex-1 border-t border-subtle" />
        </div>

        <button
          type="button"
          onClick={() => {
            clearError();
            void signInWithGooglePopup(redirectTo);
          }}
          disabled={isPending || isGooglePending}
          className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-gray-300 bg-white px-4 py-3 font-medium text-gray-700 shadow-sm transition-[background-color,box-shadow,transform] duration-200 hover:bg-gray-50 hover:shadow active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isGooglePending ? (
            <>
              <Spinner className="h-4 w-4 animate-spin" />
              <span className="truncate">{tUi('m_c1f3b71fdf')}</span>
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
              <span>Google</span>
            </>
          )}
        </button>

        <div className="mt-5 sm:mt-8">
          <p className="text-center text-xs text-secondary">
            {tUi.rich('legalAgreement', {
              terms: (chunks) => (
                <Link
                  href="/terms"
                  prefetch={false}
                  className="underline transition-opacity hover:opacity-80"
                  style={{ color: 'var(--primary)' }}
                >
                  {chunks}
                </Link>
              ),
              privacy: (chunks) => (
                <Link
                  href="/privacy"
                  prefetch={false}
                  className="underline transition-opacity hover:opacity-80"
                  style={{ color: 'var(--primary)' }}
                >
                  {chunks}
                </Link>
              ),
            })}
          </p>
        </div>
      </motion.section>
    </motion.div>
  ) : (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
      className="glass-panel rounded-[2rem] border-subtle p-8 shadow-[0_24px_70px_-28px_rgba(15,23,42,0.55)]"
    >
      <EmailSent
        email={submittedEmail}
        onVerifyCode={handleVerifyCode}
        onResend={handleResend}
        isResendHeld={isEmailSendHeld}
        isPending={isPending}
        error={error}
      />
    </motion.div>
  );
}
