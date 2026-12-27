'use client';

import { useTranslations } from 'next-intl';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';

type LibraryLoadFailedProps = { message: string; onRetry: () => void };

/** A skill or prompt library that did not load, so it never reads as an empty one. */
export function LibraryLoadFailed({ message, onRetry }: LibraryLoadFailedProps) {
  const t = useTranslations('common');
  return (
    <Alert variant="destructive">
      <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
        {message}
        <Button size="sm" variant="outline" onClick={onRetry}>
          {t('retry')}
        </Button>
      </AlertDescription>
    </Alert>
  );
}
