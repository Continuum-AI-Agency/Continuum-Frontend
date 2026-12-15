'use client';

import { useTranslations } from 'next-intl';
import { buttonVariants } from '@/components/ui/button';
import {
  explainPublishFailure,
  type PublishFailureAction,
  type PublishFailureKind,
} from '@/lib/organic/publishFailure';
import { cn } from '@/lib/utils';
import { INTEGRATIONS_SETTINGS_HREF } from './DraftReviewChrome';

const COPY = {
  meta_permission: ['publishFailureMetaPermissionReason', 'publishFailureMetaPermissionNext'],
  meta_token_expired: ['publishFailureTokenExpiredReason', 'publishFailureTokenExpiredNext'],
  tiktok_format: ['publishFailureTiktokFormatReason', 'publishFailureTiktokFormatNext'],
  linkedin_ads_only: ['publishFailureLinkedinAdsOnlyReason', 'publishFailureLinkedinAdsOnlyNext'],
  unknown: ['publishFailureUnknownReason', 'publishFailureUnknownNext'],
} as const satisfies Record<PublishFailureKind, readonly [string, string]>;

const ACTIONS = {
  reconnect_facebook: ['publishFailureActionReconnectFacebook', INTEGRATIONS_SETTINGS_HREF],
  reconnect: ['publishFailureActionReconnect', INTEGRATIONS_SETTINGS_HREF],
  integrations: ['publishFailureActionIntegrations', INTEGRATIONS_SETTINGS_HREF],
  support: ['publishFailureActionSupport', '/support'],
} as const satisfies Record<PublishFailureAction, readonly [string, string]>;

type PublishFailureNoticeProps = {
  reason: string;
  platform?: string;
  /** Inside the calendar card, which is itself a button: text only, no link. */
  compact?: boolean;
};

export function PublishFailureNotice({ reason, platform, compact }: PublishFailureNoticeProps) {
  const uiText = useTranslations('organic');
  const failure = explainPublishFailure(reason, platform);
  const [reasonKey, nextKey] = COPY[failure.kind];
  const action = failure.action && !compact ? ACTIONS[failure.action] : null;

  return (
    <div className={compact ? 'mt-0.5' : 'space-y-1'}>
      <p className={cn('font-medium text-destructive', compact ? 'text-2xs' : 'text-xs')}>
        {uiText(reasonKey)}
      </p>
      <p className={cn('text-destructive/90', compact ? 'line-clamp-2 text-2xs' : 'text-xs')}>
        {uiText(nextKey)}
      </p>
      {!compact && (failure.action === 'reconnect' || failure.action === 'reconnect_facebook') && (
        <p className="text-xs text-muted-foreground">{uiText('publishReconnectDraft')}</p>
      )}
      {failure.kind === 'unknown' && failure.raw ? (
        <p className={cn('text-muted-foreground', compact ? 'line-clamp-1 text-2xs' : 'text-xs')}>
          {failure.raw}
        </p>
      ) : null}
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
