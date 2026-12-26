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
    // Renders inside the settings frame: the nav stays, so the member can open another section.
    <div
      role="alert"
      className="flex flex-col items-start gap-3 rounded-lg border border-border/70 bg-card p-6"
    >
      <h1 className="text-lg font-semibold text-foreground">{tUi('m_8d886c0ba6')}</h1>
      <p className="max-w-md text-sm text-muted-foreground">{tUi('m_3fc05c9051')}</p>
      <Button onClick={retry}>{tUi('m_042c862e44')}</Button>
    </div>
  );
}
