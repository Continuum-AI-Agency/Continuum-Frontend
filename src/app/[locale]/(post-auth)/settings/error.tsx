'use client';
import { useTranslations } from 'next-intl';
import { startTransition, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { useRouter } from '@/i18n/navigation';
import { reportBoundaryError } from '@/lib/observability/reportBoundaryError';
import { isStaleBuildError } from '@/lib/system/version';

export default function SettingsError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const tUi = useTranslations('settings');
  const router = useRouter();

  useEffect(() => {
    console.error('[settings] route error:', error);
    void reportBoundaryError(error, '/settings');
  }, [error]);

  const retry = () => {
    // A chunk of a build that is no longer deployed never loads in this tab again: only a real
    // reload fetches the new build. Anything else is a render that failed once, and reset() alone
    // re-renders that same failed server payload, so the segment is refetched first.
    if (isStaleBuildError(error)) {
      window.location.reload();
      return;
    }
    startTransition(() => {
      router.refresh();
      reset();
    });
  };

  return (
    <div className="flex min-h-full flex-col items-center justify-center gap-4 p-6">
      <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
        {tUi('m_8d886c0ba6')}
      </h2>
      <p className="max-w-md text-center text-sm text-zinc-500 dark:text-zinc-400">
        {tUi('m_3fc05c9051')}
      </p>
      <Button onClick={retry} size="lg">
        {tUi('m_042c862e44')}
      </Button>
    </div>
  );
}
