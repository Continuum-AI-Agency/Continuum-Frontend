'use client';

// Why this brand's comment rules cannot answer, above the list of them.
//
// A rule can be saved and switched on for an account Instagram sends us no comments for. The
// Backend knows which accounts those are; this says so in words, with the connection that fixes
// it and the one thing that connection cannot do, so nobody swaps out the login they publish with.

import type { CommentDelivery } from '@continuum/contracts';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Info, TriangleAlert } from '@/components/icons';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';

const INTEGRATIONS_HREF = '/settings/integrations';

/**
 * Whether any rule of the brand can fire. Unknown counts as yes, because the notice already says
 * it was not checked; so does no answer at all, which is what an older Backend sends.
 */
export function canAnyRuleDeliver(delivery: CommentDelivery[] | undefined): boolean {
  return (
    delivery === undefined ||
    delivery.some(({ status }) => status === 'subscribed' || status === 'unknown')
  );
}

function reasonKey({ status, login }: CommentDelivery) {
  if (status === 'unknown') return 'commentDeliveryUnknown';
  if (status === 'not_subscribed') return 'commentDeliveryNotSubscribed';
  return login === 'instagram' ? 'commentDeliveryInstagramPermission' : 'commentDeliveryFacebook';
}

function Notice({ title, body, soft = false }: { title: string; body: string; soft?: boolean }) {
  const uiText = useTranslations('organic');
  return (
    <Alert className={soft ? undefined : 'border-warning/30 bg-warning/5'}>
      {soft ? (
        <Info aria-hidden="true" />
      ) : (
        <TriangleAlert className="text-warning" aria-hidden="true" />
      )}
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>
        <p>{body}</p>
        <Link href={INTEGRATIONS_HREF} className="underline underline-offset-2">
          {uiText('commentDeliveryOpenSettings')}
        </Link>
      </AlertDescription>
    </Alert>
  );
}

export function CommentDeliveryNotice({ delivery }: { delivery: CommentDelivery[] | undefined }) {
  const uiText = useTranslations('organic');
  if (delivery === undefined) return null;
  if (delivery.length === 0) {
    return (
      <Notice
        title={uiText('commentDeliveryNoAccountTitle')}
        body={uiText('commentDeliveryNoAccount')}
      />
    );
  }
  return delivery
    .filter(({ status }) => status !== 'subscribed')
    .map((entry) => {
      const account = entry.username ? `@${entry.username}` : entry.igAccountId;
      const unknown = entry.status === 'unknown';
      return (
        <Notice
          key={entry.igAccountId}
          soft={unknown}
          title={uiText(unknown ? 'commentDeliveryUnknownTitle' : 'commentDeliveryBlockedTitle', {
            account,
          })}
          body={uiText(reasonKey(entry))}
        />
      );
    });
}
