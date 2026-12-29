'use client';

/**
 * One banner per platform whose expired connection stopped posts (o1). The cards of that
 * platform point here («Aviso arriba») instead of each repeating the reconnect.
 */
import { useTranslations } from 'next-intl';
import { buttonVariants } from '@/components/ui/button';
import type { PlannerFailureSummary } from '@/lib/organic/plannerFailure';
import { cn } from '@/lib/utils';
import { INTEGRATIONS_SETTINGS_HREF } from './DraftReviewChrome';
import { platformName } from './RescheduleFailedPanel';

export function PlannerReconnectBanner({
  reconnect,
}: {
  reconnect: PlannerFailureSummary['reconnect'];
}) {
  const uiText = useTranslations('organic');
  if (reconnect.length === 0) return null;
  return (
    <div className="flex flex-col gap-1.5">
      {reconnect.map(({ platform, count }) => {
        const name = platformName(platform);
        return (
          <div
            key={platform}
            role="alert"
            data-reconnect-banner={platform}
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2"
          >
            <p className="min-w-0 text-sm text-destructive">
              <span className="font-semibold">
                {uiText('reconnectBannerTitle', { platform: name, count })}
              </span>
              <span className="text-destructive/90"> · {uiText('reconnectBannerBody')}</span>
            </p>
            <a
              href={INTEGRATIONS_SETTINGS_HREF}
              className={cn(buttonVariants({ variant: 'destructive', size: 'sm' }), 'h-7 text-xs')}
            >
              {uiText('plannerFailureActionReconnect', { platform: name })}
            </a>
          </div>
        );
      })}
    </div>
  );
}
