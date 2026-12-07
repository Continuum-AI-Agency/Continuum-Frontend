import { describe, expect, it, mock } from 'bun:test';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';

const startMetaSyncMock = mock((_input: { callbackUrl: string; mode?: string }) =>
  Promise.resolve({ url: 'https://www.facebook.com/dialog/oauth' }),
);
const routerRefreshMock = mock(() => {});

const integrationsApi = await import('@/lib/api/integrations');
mock.module('@/lib/api/integrations', () => ({
  ...integrationsApi,
  useStartMetaSync: () => ({ mutateAsync: startMetaSyncMock }),
}));
const popupModule = await import('@/lib/popup');
mock.module('@/lib/popup', () => ({
  ...popupModule,
  openCenteredPopup: () => ({ closed: true }),
  waitForPopupClosed: () => Promise.resolve(),
}));
mock.module('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefreshMock }),
}));

import { MetaPublishReconnectBanner } from './MetaPublishReconnectBanner';

describe('MetaPublishReconnectBanner', () => {
  it('asks softly to reconnect when publishing access could not be verified', async () => {
    render(<MetaPublishReconnectBanner issue={{ unverified: true }} brandProfileId="brand-1" />);

    expect(screen.getByText("We couldn't verify Instagram publishing access")).toBeTruthy();
    expect(screen.queryByText("This connection can't publish to Instagram")).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Reconnect with Facebook' }));
    await waitFor(() => expect(routerRefreshMock).toHaveBeenCalled());
    expect(startMetaSyncMock.mock.calls[0]?.[0].mode).toBe('facebook');
  });
});
