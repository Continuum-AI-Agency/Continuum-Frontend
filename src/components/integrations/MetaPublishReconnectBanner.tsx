// Shown when the brand's Instagram is linked only through connections that cannot publish:
// an Instagram Login connection, or a Facebook Login one missing a publish permission. When
// nothing says either way (scopes never read), a softer prompt asks to reconnect to verify. The
// Backend asks Facebook with auth_type=rerequest on every connect, so the one button both
// reconnects and re-offers a permission the person unticked.
'use client';

import { Info, TriangleAlert } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useStartMetaSync } from '@/lib/api/integrations';
import type { MetaPublishIssue } from '@/lib/integrations/metaPublishScopes';
import { openCenteredPopup, waitForPopupClosed } from '@/lib/popup';

type MetaPublishReconnectBannerProps = {
  issue: MetaPublishIssue;
  brandProfileId: string | null;
};

function metaCallbackUrl(context: string): string {
  const url = new URL('/integrations/callback', window.location.origin);
  url.searchParams.set('provider', 'meta');
  url.searchParams.set('context', context);
  return url.toString();
}

export function MetaPublishReconnectBanner({
  issue,
  brandProfileId,
}: MetaPublishReconnectBannerProps) {
  const tUi = useTranslations('settings');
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
      console.error('[MetaPublishReconnectBanner] reconnect failed', error);
    } finally {
      setIsReconnecting(false);
    }
  };

  const reconnectButton = (
    <Button variant="outline" size="sm" className="mt-2" onClick={reconnect} disabled={isReconnecting}>
      {tUi('metaPublishReconnectCta')}
    </Button>
  );

  if ('unverified' in issue) {
    return (
      <Alert className="mb-4">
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
    <Alert className="mb-4 border-warning/30 bg-warning/5">
      <TriangleAlert className="text-warning" aria-hidden="true" />
      <AlertTitle>{tUi('metaPublishBlockedTitle')}</AlertTitle>
      <AlertDescription>
        <p>{tUi('metaPublishBlockedBody')}</p>
        {issue.missingScopes.length > 0 ? (
          <p>{tUi('metaPublishMissingScopes', { scopes: issue.missingScopes.join(', ') })}</p>
        ) : null}
        {reconnectButton}
      </AlertDescription>
    </Alert>
  );
}
