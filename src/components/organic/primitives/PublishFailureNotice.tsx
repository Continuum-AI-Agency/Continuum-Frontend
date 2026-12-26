'use client';

import { useTranslations } from 'next-intl';
import { buttonVariants } from '@/components/ui/button';
import {
  explainPublishFailure,
  PUBLISH_FAILURE_COPY,
  type PublishFailureAction,
} from '@/lib/organic/publishFailure';
import { cn } from '@/lib/utils';
import { INTEGRATIONS_SETTINGS_HREF } from './DraftReviewChrome';

const ACTIONS = {
  reconnect_facebook: ['publishFailureActionReconnectFacebook', INTEGRATIONS_SETTINGS_HREF],
  reconnect: ['publishFailureActionReconnect', INTEGRATIONS_SETTINGS_HREF],
  integrations: ['publishFailureActionIntegrations', INTEGRATIONS_SETTINGS_HREF],
  support: ['publishFailureActionSupport', '/support'],
} as const satisfies Record<PublishFailureAction, readonly [string, string]>;

type PublishFailureNoticeProps = {
  reason: string;
  platform?: string;
  /** The stream's `PublishErrorCode`, when the failure came from a live publish. */
  code?: string;
  /** Inside the calendar card, which is itself a button: text only, no link. */
  compact?: boolean;
};

/** The platform's own message stays out: it is read for its code, never shown. */
export function PublishFailureNotice({
  reason,
  platform,
  code,
  compact,
}: PublishFailureNoticeProps) {
  const uiText = useTranslations('organic');
  const failure = explainPublishFailure(reason, platform, code);
  const [reasonKey, nextKey] = PUBLISH_FAILURE_COPY[failure.kind];
  const action = failure.action && !compact ? ACTIONS[failure.action] : null;

  return (
    <div data-publish-failure={failure.kind} className={compact ? 'mt-0.5' : 'space-y-1'}>
      <p className={cn('font-medium text-destructive', compact ? 'text-2xs' : 'text-xs')}>
        {uiText(reasonKey)}
      </p>
      <p className={cn('text-destructive/90', compact ? 'line-clamp-2 text-2xs' : 'text-xs')}>
        {uiText(nextKey)}
      </p>
      {!compact && (failure.action === 'reconnect' || failure.action === 'reconnect_facebook') && (
        <p className="text-xs text-muted-foreground">{uiText('publishReconnectDraft')}</p>
      )}
      {action ? (
        <a
          href={action[1]}
          className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'mt-1 h-7 text-xs')}
        >
          {uiText(action[0])}
        </a>
      ) : null}
    </div>
  );
}
