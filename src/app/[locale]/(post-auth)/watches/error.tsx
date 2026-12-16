'use client';

import { useTranslations } from 'next-intl';
import { useEffect } from 'react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';

export default function WatchesError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const uiText = useTranslations('automations');
  useEffect(() => {
    console.error('[watches] route error:', error);
  }, [error]);

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 p-6">
      <h2 className="text-lg font-semibold">{uiText('something_went_wrong_ab827e3')}</h2>
      <p className="max-w-md text-center text-sm text-muted-foreground">
        {uiText('watch_load_failed')}
      </p>
      <div className="flex items-center gap-2">
        <Button type="button" onClick={reset}>
          {uiText('try_again_d8b8392')}
        </Button>
        <Link href="/dashboard" className={buttonVariants({ variant: 'outline' })}>
          {uiText('back_to_dashboard_b59e0c1')}
        </Link>
      </div>
    </div>
  );
}
