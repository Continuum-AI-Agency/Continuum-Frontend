'use client';

import { useTranslations } from 'next-intl';
import { type ReactNode, startTransition, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { useRouter } from '@/i18n/navigation';
import { reportBoundaryError } from '@/lib/observability/reportBoundaryError';
import { cn } from '@/lib/utils';

/** The props Next passes to every `error.tsx` boundary. */
export type RouteErrorProps = {
  error: Error & { digest?: string };
  reset: () => void;
};

type RouteErrorFallbackProps = RouteErrorProps & {
  /** The segment path, reported with the error so PostHog groups it by route. */
  route: string;
  title: string;
  body: string;
  retryLabel: string;
  /** A second way out, for segments that have a safe place to send the user. */
  secondaryAction?: ReactNode;
  className?: string;
};

/** The one fallback every route segment renders when it throws. */
export function RouteErrorFallback({
  error,
  reset,
  route,
  title,
  body,
  retryLabel,
  secondaryAction,
  className,
}: RouteErrorFallbackProps) {
  const router = useRouter();

  useEffect(() => {
    console.error(`[${route}] route error:`, error);
    void reportBoundaryError(error, route);
  }, [error, route]);

  return (
    <div
      className={cn('flex min-h-full flex-col items-center justify-center gap-4 p-6', className)}
    >
      <h2 className="text-lg font-semibold text-foreground">{title}</h2>
      <p className="max-w-md text-center text-sm text-muted-foreground">{body}</p>
      <div className="flex items-center gap-2">
        {/* reset() alone re-renders the failed server payload; refresh() refetches the segment.
            Same as Next's own retry prop, which the locked Next (16.3.1) may not pass yet. */}
        <Button
          type="button"
          onClick={() =>
            startTransition(() => {
              router.refresh();
              reset();
            })
          }
        >
          {retryLabel}
        </Button>
        {secondaryAction}
      </div>
    </div>
  );
}

/** The fallback with the shared wording, for segments with no copy of their own. */
export function CommonRouteError({ route, ...props }: RouteErrorProps & { route: string }) {
  const commonText = useTranslations('common');
  return (
    <RouteErrorFallback
      {...props}
      route={route}
      title={commonText('something_went_wrong_ab827e3')}
      body={commonText('unexpectedError')}
      retryLabel={commonText('try_again_d8b8392')}
    />
  );
}
