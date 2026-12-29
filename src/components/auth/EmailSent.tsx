'use client';

import { useTranslations } from 'next-intl';
import { useForm } from 'react-hook-form';
import { FormAlert } from '@/components/auth/FormAlert';
import { FormInput } from '@/components/auth/FormInput';
import { Mail, Spinner } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { useValidationErrorMap } from '@/i18n/validation';
import type { EmailCodeInput } from '@/lib/auth/schemas';

type CodeFormInput = Pick<EmailCodeInput, 'token'>;

interface EmailSentProps {
  email: string;
  onVerifyCode: (code: string) => void;
  onResend?: () => void;
  isResendHeld?: boolean;
  isPending?: boolean;
  error?: string | null;
}

export function EmailSent({
  email,
  onVerifyCode,
  onResend,
  isResendHeld,
  isPending,
  error,
}: EmailSentProps) {
  const tUi = useTranslations('auth');
  const validationErrorMap = useValidationErrorMap();

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<CodeFormInput>({
    // Loaded on submit, like LoginForm's, to keep zod and the resolver off /login's first load.
    resolver: async (values, context, options) => {
      const [{ zodResolver }, { createAuthSchemas }] = await Promise.all([
        import('@hookform/resolvers/zod'),
        import('@/lib/auth/schemas'),
      ]);
      const { emailCodeSchema } = createAuthSchemas({
        invalidEmail: tUi('invalidEmail'),
        requiredPassword: tUi('requiredPassword'),
        emailCodeRequired: tUi('emailCodeRequired'),
      });
      return zodResolver(emailCodeSchema.pick({ token: true }), { error: validationErrorMap })(
        values,
        context,
        options,
      );
    },
    defaultValues: { token: '' },
  });

  return (
    <div className="space-y-6">
      <Mail className="size-7 text-foreground" aria-hidden="true" />

      <div className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
          {tUi('m_fab9f40578')}
        </h1>
        <p className="text-secondary">
          {tUi('m_2e4505c4aa')}{' '}
          <span className="break-words font-medium text-foreground">{email}</span>
        </p>
      </div>

      {error && <FormAlert message={error} variant="error" />}

      <form onSubmit={handleSubmit(({ token }) => onVerifyCode(token))} className="space-y-4">
        <FormInput
          {...register('token')}
          id="email-code"
          label={tUi('m_c5c946fabd')}
          placeholder="123456"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={12}
          error={errors.token?.message}
          disabled={isPending}
        />
        <Button
          type="submit"
          size="lg"
          variant="cta"
          disabled={isPending}
          className="min-h-12 w-full text-base font-semibold"
        >
          {isPending ? (
            <span className="flex items-center justify-center gap-2">
              <Spinner className="h-4 w-4 animate-spin" />
              {tUi('m_6ca8910ee6')}
            </span>
          ) : (
            tUi('m_2091920a6a')
          )}
        </Button>
      </form>

      {onResend && (
        <Button onClick={onResend} disabled={isPending || isResendHeld} variant="ghost">
          {tUi('m_55ea7b3eba')}
        </Button>
      )}

      <p className="text-pretty text-sm leading-6 text-secondary">{tUi('m_535d312732')}</p>
    </div>
  );
}
