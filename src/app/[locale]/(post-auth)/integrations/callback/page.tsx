'use client';

import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import posthog from 'posthog-js';
import { useEffect, useMemo } from 'react';
import { integrationCallbackCopy } from '@/components/settings/account/callbackCopy';
import { PROVIDER_GROUP_LABELS } from '@/components/settings/shell/platformIcons';
import { Link, useRouter } from '@/i18n/navigation';
import { errorMessage, successMessage } from '@/lib/integrations/callbackMessages';
import { publishOAuthCompletion } from '@/lib/popup';

type PopupSuccessPayload = {
  type: 'oauth:success';
  provider: string | null;
  context: string;
  accountId: string | null;
  state?: string | null;
  returnTo?: string | null;
  warning?: string | null;
};

type PopupErrorPayload = {
  type: 'oauth:error';
  provider: string | null;
  context: string;
  message: string;
  state?: string | null;
};

// The `provider` the Backend puts on the redirect is its route name (Meta's is `meta`). Only a
// known one is named: the parameter is anyone's to write into a link.
const PROVIDER_LABELS: Record<string, string> = {
  ...PROVIDER_GROUP_LABELS,
  meta: 'Meta',
  figma: 'Figma',
  canva: 'Canva',
};

function providerLabel(provider: string | null): string | null {
  return provider && Object.hasOwn(PROVIDER_LABELS, provider) ? PROVIDER_LABELS[provider] : null;
}

function buildFallbackRedirect(origin: string, status: string, reason?: string | null): string {
  // Integrations now live inside Settings; the dedicated /integrations page is
  // gone. This fallback only fires when the OAuth popup has no opener to
  // postMessage back to.
  const url = new URL('/settings', origin);
  url.searchParams.set('section', 'integrations');
  url.searchParams.set('status', status);
  if (reason) {
    url.searchParams.set('reason', reason);
  }
  return url.toString();
}

export default function IntegrationCallbackPage() {
  const tUi = useTranslations('settings');
  const params = useSearchParams();
  const router = useRouter();

  const payload = useMemo(() => {
    const provider = params.get('provider');
    const context = params.get('context') ?? 'onboarding';
    const state = params.get('state');
    const status = params.get('status');
    const reason = params.get('reason');
    const returnTo = params.get('return_to');

    if (status === 'connection_successful') {
      const successPayload: PopupSuccessPayload = {
        type: 'oauth:success',
        provider,
        context,
        accountId: null,
        state,
        returnTo,
        warning: reason,
      };
      return { payload: successPayload, status: true, reason };
    }

    const errorPayload: PopupErrorPayload = {
      type: 'oauth:error',
      provider,
      context,
      message: errorMessage(reason, (source, values) =>
        integrationCallbackCopy(source, tUi, values),
      ),
      state,
    };
    return { payload: errorPayload, status: false, reason };
  }, [params, tUi]);

  useEffect(() => {
    const origin = window.location.origin;
    const provider = (payload.payload as { provider?: string | null }).provider ?? null;
    const context = (payload.payload as { context?: string }).context ?? null;

    if (payload.status) {
      posthog.capture('integration_connected', {
        provider,
        context,
        warning: payload.reason ?? null,
      });
    } else {
      posthog.capture('integration_connection_failed', {
        provider,
        context,
        reason: payload.reason ?? null,
      });
    }

    const fallback = buildFallbackRedirect(
      origin,
      payload.status ? 'connection_successful' : 'connection_error',
      payload.reason,
    );
    if (publishOAuthCompletion(payload.payload, origin)) {
      window.close();
      return;
    }
    // A failure stays on screen: Settings does not read the status back, so redirecting there
    // dropped the platform and the reason the user needed.
    if (payload.status) router.replace(fallback);
  }, [payload, router]);

  const isSuccess = payload.status;
  const platform = providerLabel(
    (payload.payload as { provider?: string | null }).provider ?? null,
  );
  const message = isSuccess
    ? successMessage(payload.reason, (source, values) =>
        integrationCallbackCopy(source, tUi, values),
      )
    : errorMessage(payload.reason, (source, values) =>
        integrationCallbackCopy(source, tUi, values),
      );
  return (
    <div
      style={{
        display: 'grid',
        minHeight: '100vh',
        placeItems: 'center',
        fontFamily: 'sans-serif',
      }}
    >
      <div style={{ textAlign: 'center' }}>
        {isSuccess ? null : (
          <h1>{platform ? tUi('m_35a4791a79', { v0: platform }) : tUi('m_202caaa870')}</h1>
        )}
        <p>{message}</p>
        <p>{tUi('m_c01b6a1446')}</p>
        {isSuccess ? null : (
          <Link href="/settings?section=integrations">{tUi('m_a8c1255a61')}</Link>
        )}
      </div>
    </div>
  );
}
