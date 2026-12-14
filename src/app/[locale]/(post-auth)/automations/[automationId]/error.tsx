'use client';

import { useTranslations } from 'next-intl';
import { RouteErrorFallback, type RouteErrorProps } from '@/components/shared/RouteErrorFallback';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';

export default function AutomationWorkspaceError(props: RouteErrorProps) {
  const uiText = useTranslations('automations');
  return (
    <RouteErrorFallback
      {...props}
      route="/automations/workspace"
      className="automation-workspace-shell fixed inset-x-0 top-0 h-dvh overflow-hidden bg-background text-foreground md:left-[var(--app-sidebar-width,3.5rem)]"
      title={uiText('something_went_wrong_ab827e3')}
      body={uiText('we_could_not_open_this_workflow_your_saved_gr_9fc191f')}
      retryLabel={uiText('try_again_d8b8392')}
      secondaryAction={
        <Link href="/automations" className={buttonVariants({ variant: 'outline' })}>
          {uiText('back_to_automations_f345ab6')}
        </Link>
      }
    />
  );
}
