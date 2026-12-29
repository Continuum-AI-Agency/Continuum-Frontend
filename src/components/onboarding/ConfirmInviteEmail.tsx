'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { FormAlert } from '@/components/auth/FormAlert';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/useAuth';

/**
 * For someone signed in with a password whose only brands are ones they were invited to. Joining
 * needs a link or code sent to the invited address; the next page load after it joins by itself.
 */
export function ConfirmInviteEmail({ email, brandName }: { email: string; brandName: string }) {
  const t = useTranslations('onboarding');
  const { sendMagicLink, logout, isPending, isEmailSendHeld, error } = useAuth();
  const [sent, setSent] = useState(false);

  return (
    <main className="flex min-h-dvh items-center justify-center bg-background p-4">
      <section className="glass-panel w-full max-w-md rounded-2xl border-subtle p-6 sm:p-8">
        <h1 className="text-balance text-xl font-semibold text-foreground">
          {t('confirmInviteTitle', { brand: brandName })}
        </h1>
        <p className="mb-6 mt-2 text-pretty text-sm text-muted-foreground">
          {t('confirmInviteBody', { email })}
        </p>
        {error ? <FormAlert message={error} /> : null}
        {sent && !error ? (
          <FormAlert message={t('confirmInviteSent', { email })} variant="success" />
        ) : null}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            disabled={isPending || isEmailSendHeld}
            onClick={async () => setSent(await sendMagicLink({ email }))}
          >
            {t('confirmInviteSend')}
          </Button>
          <Button variant="ghost" disabled={isPending} onClick={() => void logout()}>
            {t('confirmInviteOtherAccount')}
          </Button>
        </div>
      </section>
    </main>
  );
}
