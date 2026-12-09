'use client';

import { useTranslations } from 'next-intl';
import { startTransition, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { useRouter } from '@/i18n/navigation';
import { reportBoundaryError } from '@/lib/observability/reportBoundaryError';

export default function LibraryError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const tUi = useTranslations('library');
  const router = useRouter();

  useEffect(() => {
    console.error('[library] route error:', error);
    void reportBoundaryError(error, '/library');
  }, [error]);

  return (
    <div className="flex min-h-full flex-col items-center justify-center gap-4 p-6">
      <h2 className="text-lg font-semibold text-foreground">{tUi('libraryErrorTitle')}</h2>
      <p className="max-w-md text-center text-sm text-muted-foreground">
        {tUi('libraryErrorBody')}
      </p>
      {/* reset() alone re-renders the failed server payload; refresh() refetches the segment.
          Same as Next's own retry prop, which the locked Next (16.3.1) may not pass yet. */}
      <Button
        onClick={() =>
          startTransition(() => {
            router.refresh();
            reset();
          })
        }
        size="lg"
      >
        {tUi('retry_942087cc')}
      </Button>
    </div>
  );
}
