'use client';

import { useTranslations } from 'next-intl';
import { Button, buttonVariants } from '@/components/ui/button';
import { useAuth } from '@/hooks/useAuth';
import { Link } from '@/i18n/navigation';

// Shown when an "Open in Live" link names a brand the signed-in account cannot open: the account
// connected in Claude is usually another one. Signing out is the way to switch; nothing about the
// other account or the brand is shown, since this account may not see either.
export function LiveAccountMismatch({ email }: { email: string | null }) {
  const uiText = useTranslations('public');
  const { logout, isPending } = useAuth();
  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-50 px-4 dark:bg-zinc-950">
      <div className="mx-auto max-w-md text-center">
        <h1 className="mb-2 text-xl font-semibold text-zinc-900 dark:text-zinc-100">
          {uiText('liveHandoffTitle')}
        </h1>
        <p className="mb-2 text-sm text-zinc-500 dark:text-zinc-400">
          {email
            ? uiText('liveHandoffSignedInAs', { email })
            : uiText('liveHandoffSignedInUnknown')}
        </p>
        <p className="mb-8 text-sm text-zinc-500 dark:text-zinc-400">
          {uiText('liveHandoffSwitchHint')}
        </p>
        <div className="flex flex-col items-center justify-center gap-2 sm:flex-row">
          <Button size="lg" disabled={isPending} onClick={() => void logout()}>
            {uiText('liveHandoffSwitchAccount')}
          </Button>
          <Link href="/dashboard" className={buttonVariants({ size: 'lg', variant: 'outline' })}>
            {uiText('liveHandoffStay')}
          </Link>
        </div>
      </div>
    </div>
  );
}
