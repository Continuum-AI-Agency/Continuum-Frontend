// One banner for every reason the brand's Meta logins need a fresh Facebook sign-in, worst first:
//  1. Meta rejected the token (needs_reauth): nothing reads or publishes until someone reconnects.
//     Meta's own message is quoted when the Backend recorded it.
//  2. The login is alive but cannot publish to Instagram (Instagram Login, or a permission unticked).
//  3. Nothing says either way (scopes never read): a softer prompt asks to reconnect to verify.
// The Backend asks Facebook with auth_type=rerequest on every connect, so the one button both
// reconnects and re-offers a permission the person unticked.
'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Info, TriangleAlert } from '@/components/icons';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useStartMetaSync } from '@/lib/api/integrations';
import type { BrandMetaConnectionIssue } from '@/lib/integrations/metaConnectionIssue';
import { openCenteredPopup, waitForPopupClosed } from '@/lib/popup';

type MetaReconnectBannerProps = {
  issue: BrandMetaConnectionIssue;
  brandProfileId: string | null;
};

function metaCallbackUrl(context: string): string {
  const url = new URL('/integrations/callback', window.location.origin);
  url.searchParams.set('provider', 'meta');
  url.searchParams.set('context', context);
  return url.toString();
}

export function MetaReconnectBanner({ issue, brandProfileId }: MetaReconnectBannerProps) {
  const tUi = useTranslations('settings');
  const common = useTranslations('common');
  const router = useRouter();
  const startMetaSync = useStartMetaSync();
  const [isReconnecting, setIsReconnecting] = useState(false);

  const reconnect = async () => {
    setIsReconnecting(true);
    try {
      const { url } = await startMetaSync.mutateAsync({
        callbackUrl: metaCallbackUrl(brandProfileId ?? 'settings'),
        mode: 'facebook',
      });
      const popup = openCenteredPopup(url, tUi('metaPublishReconnectCta'), 600, 700);
      if (popup) await waitForPopupClosed(popup);
      router.refresh();
    } catch (error) {
      console.error('[MetaReconnectBanner] reconnect failed', error);
    } finally {
      setIsReconnecting(false);
    }
  };

  const reconnectButton = (
    <Button
      variant="outline"
      size="sm"
      className="mt-2"
      onClick={reconnect}
      disabled={isReconnecting}
    >
      {tUi('metaPublishReconnectCta')}
    </Button>
  );

  const { reauth, publish } = issue;

  if (reauth) {
    return (
      <Alert className="mb-4 border-warning/30 bg-warning/5" data-testid="meta-reconnect-banner">
        <TriangleAlert className="text-warning" aria-hidden="true" />
        <AlertTitle>{tUi('metaReauthTitle')}</AlertTitle>
        <AlertDescription>
          <p>{tUi('metaReauthBody')}</p>
          <p>{common('relinkDraftsNotice')}</p>
          {reauth.message ? (
            <p className="text-muted-foreground">
              {tUi('metaReauthMetaSaid', { message: reauth.message })}
            </p>
          ) : null}
          {reauth.ownedByViewer ? null : <p>{tUi('metaReauthTeammateNote')}</p>}
          {reconnectButton}
        </AlertDescription>
      </Alert>
    );
  }

  if (!publish) return null;

  if ('unverified' in publish) {
    return (
      <Alert className="mb-4" data-testid="meta-reconnect-banner">
        <Info aria-hidden="true" />
        <AlertTitle>{tUi('metaPublishUnverifiedTitle')}</AlertTitle>
        <AlertDescription>
          <p>{tUi('metaPublishUnverifiedBody')}</p>
          {reconnectButton}
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <Alert className="mb-4 border-warning/30 bg-warning/5" data-testid="meta-reconnect-banner">
      <TriangleAlert className="text-warning" aria-hidden="true" />
      <AlertTitle>{tUi('metaPublishBlockedTitle')}</AlertTitle>
      <AlertDescription>
        <p>{tUi('metaPublishBlockedBody')}</p>
        <p>{common('relinkDraftsNotice')}</p>
        {publish.missingScopes.length > 0 ? (
          <p>{tUi('metaPublishMissingScopes', { scopes: publish.missingScopes.join(', ') })}</p>
        ) : null}
        {reconnectButton}
      </AlertDescription>
    </Alert>
  );
}
