import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { renderWithConnectionMessages as render } from '@/lib/integrations/__fixtures__/renderWithConnectionMessages.testing';

const startMetaSyncMock = mock((_input: { callbackUrl: string; mode?: string }) =>
  Promise.resolve({ url: 'https://www.facebook.com/dialog/oauth' }),
);
const openPopupMock = mock((_url: string) => ({ closed: true }));
const routerRefreshMock = mock(() => {});

const integrationsApi = await import('@/lib/api/integrations');
mock.module('@/lib/api/integrations', () => ({
  ...integrationsApi,
  useStartMetaSync: () => ({ mutateAsync: startMetaSyncMock }),
}));
const popupModule = await import('@/lib/popup');
mock.module('@/lib/popup', () => ({
  ...popupModule,
  openCenteredPopup: openPopupMock,
  waitForPopupClosed: () => Promise.resolve(),
}));
mock.module('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefreshMock }),
}));

const { MetaReconnectBanner } = await import('./MetaReconnectBanner');

beforeEach(() => {
  startMetaSyncMock.mockClear();
  openPopupMock.mockClear();
  routerRefreshMock.mockClear();
});
afterEach(cleanup);

const META_MESSAGE = 'Error validating access token: The user has changed their password.';

describe('MetaReconnectBanner', () => {
  it('asks to reconnect a rejected token and quotes what Meta said', async () => {
    render(
      <MetaReconnectBanner
        issue={{
          reauth: { message: META_MESSAGE, at: '2026-12-11T09:00:00.000Z', ownedByViewer: true },
          publish: null,
        }}
        brandProfileId="brand-1"
      />,
    );

    expect(
      screen.getByText("Meta stopped accepting this brand's Facebook connection"),
    ).toBeTruthy();
    expect(screen.getByText(`Meta said: "${META_MESSAGE}"`)).toBeTruthy();
    expect(screen.getByText(/Relinking does not restart/)).toBeTruthy();
    expect(screen.queryByText(/belongs to a teammate/)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Reconnect with Facebook' }));
    await waitFor(() => expect(routerRefreshMock).toHaveBeenCalled());
    expect(startMetaSyncMock.mock.calls[0]?.[0].mode).toBe('facebook');
    expect(startMetaSyncMock.mock.calls[0]?.[0].callbackUrl).toContain('context=brand-1');
    expect(startMetaSyncMock.mock.calls[0]?.[0].callbackUrl).toContain('provider=meta');
    expect(openPopupMock.mock.calls[0]?.[0]).toBe('https://www.facebook.com/dialog/oauth');
  });

  it("says the rejected login is a teammate's and leaves out a quote Meta never gave", () => {
    render(
      <MetaReconnectBanner
        issue={{ reauth: { message: null, at: null, ownedByViewer: false }, publish: null }}
        brandProfileId="brand-1"
      />,
    );

    expect(screen.getByText(/belongs to a teammate/)).toBeTruthy();
    expect(screen.queryByText(/Meta said/)).toBeNull();
  });

  it('shows the rejected token over a publish problem, since reconnecting fixes both', () => {
    render(
      <MetaReconnectBanner
        issue={{
          reauth: { message: null, at: null, ownedByViewer: true },
          publish: { instagramLogin: true, missingScopes: [] },
        }}
        brandProfileId="brand-1"
      />,
    );

    expect(
      screen.getByText("Meta stopped accepting this brand's Facebook connection"),
    ).toBeTruthy();
    expect(screen.queryByText("This connection can't publish to Instagram")).toBeNull();
  });

  it('names the permission a live login is missing', () => {
    render(
      <MetaReconnectBanner
        issue={{
          reauth: null,
          publish: { instagramLogin: false, missingScopes: ['pages_read_engagement'] },
        }}
        brandProfileId="brand-1"
      />,
    );

    expect(screen.getByText("This connection can't publish to Instagram")).toBeTruthy();
    expect(screen.getByText('Missing permission: pages_read_engagement')).toBeTruthy();
  });

  it('asks softly when publishing access could not be verified', () => {
    render(
      <MetaReconnectBanner
        issue={{ reauth: null, publish: { unverified: true } }}
        brandProfileId="brand-1"
      />,
    );

    expect(screen.getByText("We couldn't verify Instagram publishing access")).toBeTruthy();
    expect(screen.queryByText("This connection can't publish to Instagram")).toBeNull();
  });
});
