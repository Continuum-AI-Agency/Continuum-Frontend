'use client';

import { useTranslations } from 'next-intl';
import { RouteErrorFallback, type RouteErrorProps } from '@/components/shared/RouteErrorFallback';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';

export default function AutomationsError(props: RouteErrorProps) {
  const uiText = useTranslations('automations');
  return (
    <RouteErrorFallback
      {...props}
      route="/automations"
      className="min-h-dvh"
      title={uiText('something_went_wrong_ab827e3')}
      body={uiText('we_could_not_load_your_automations_your_workf_a73f893')}
      retryLabel={uiText('try_again_d8b8392')}
      secondaryAction={
        <Link href="/dashboard" className={buttonVariants({ variant: 'outline' })}>
          {uiText('back_to_dashboard_b59e0c1')}
        </Link>
      }
    />
  );
}
