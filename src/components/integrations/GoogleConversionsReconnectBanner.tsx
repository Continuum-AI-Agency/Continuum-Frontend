// The brand sends funnel stages to Google Ads, and the Google login that reaches its account
// cannot send them: it was granted before Continuum asked for the Data Manager permission, the
// person unticked that box, or Google stopped accepting the login. One button reconnects the
// Google Ads product; the Backend asks for the permission and keeps every other one the login holds.
'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { TriangleAlert } from '@/components/icons';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { startGoogleSync } from '@/lib/api/integrations';
import { intlNumberLocale } from '@/lib/format/numberLocale';
import type { GoogleConversionsNotice } from '@/lib/integrations/googleConversionsNotice';
import { openCenteredPopup, waitForPopupClosed } from '@/lib/popup';

type GoogleConversionsReconnectBannerProps = {
  notice: GoogleConversionsNotice;
  brandProfileId: string;
};

function googleCallbackUrl(context: string): string {
  const url = new URL('/integrations/callback', window.location.origin);
  url.searchParams.set('provider', 'google');
  url.searchParams.set('context', context);
  return url.toString();
}

export function GoogleConversionsReconnectBanner({
  notice,
  brandProfileId,
}: GoogleConversionsReconnectBannerProps) {
  const tUi = useTranslations('settings');
  const locale = useLocale();
  const router = useRouter();
  const [isReconnecting, setIsReconnecting] = useState(false);

  const reconnect = async () => {
    setIsReconnecting(true);
    try {
      const { url } = await startGoogleSync(googleCallbackUrl(brandProfileId), {
        product: 'ads',
      });
      const popup = openCenteredPopup(url, tUi('googleConversionsReconnectCta'), 600, 700);
      if (popup) await waitForPopupClosed(popup);
      router.refresh();
    } catch (error) {
      console.error('[GoogleConversionsReconnectBanner] reconnect failed', error);
    } finally {
      setIsReconnecting(false);
    }
  };

  const waiting = new Intl.NumberFormat(intlNumberLocale(locale)).format(notice.heldBack);

  return (
    <Alert
      className="mb-4 border-warning/30 bg-warning/5"
      data-testid="google-conversions-reconnect-banner"
    >
      <TriangleAlert className="text-warning" aria-hidden="true" />
      <AlertTitle>{tUi('googleConversionsReconnectTitle')}</AlertTitle>
      <AlertDescription>
        <p>
          {notice.reason === 'login_expired'
            ? tUi('googleConversionsLoginExpiredBody')
            : tUi('googleConversionsReconnectBody')}
        </p>
        {notice.heldBack > 0 ? (
          <p>{tUi('googleConversionsHeldBack', { count: notice.heldBack, waiting })}</p>
        ) : null}
        {notice.ownedByViewer ? null : <p>{tUi('googleConversionsTeammateNote')}</p>}
        <Button
          variant="outline"
          size="sm"
          className="mt-2"
          onClick={reconnect}
          disabled={isReconnecting}
        >
          {tUi('googleConversionsReconnectCta')}
        </Button>
      </AlertDescription>
    </Alert>
  );
}
