'use client';

import { useTranslations } from 'next-intl';
import { useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { reportBoundaryError } from '@/lib/observability/reportBoundaryError';

export default function LibraryError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const tUi = useTranslations('library');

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
      <Button onClick={reset} size="lg">
        {tUi('retry_942087cc')}
      </Button>
    </div>
  );
}
