import { afterEach, describe, expect, it, mock } from 'bun:test';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';
import type { UserIntegrationSummary } from '@/lib/integrations/userIntegrations';
import settings from '../../../../messages/settings/en.json';

const startMetaSync = mock(async (_input: unknown) => ({ url: 'https://example.test/oauth' }));
const unusedSync = () => ({ mutateAsync: mock(async () => ({ url: '' })) });

mock.module('next/navigation', () => ({
  useRouter: () => ({ refresh: mock(() => {}), push: mock(() => {}) }),
}));
mock.module('@/lib/api/integrations', () => ({
  useStartMetaSync: () => ({ mutateAsync: startMetaSync }),
  useStartGoogleSync: unusedSync,
  useStartGoogleAccountChooserSync: unusedSync,
  useStartLinkedInSync: unusedSync,
  useStartTikTokSync: unusedSync,
  useStartXSync: unusedSync,
}));
mock.module('@/components/providers/ActiveBrandProvider', () => ({
  useActiveBrandContext: () => ({ activeBrandId: 'brand-1' }),
}));
mock.module('@/components/ui/ToastProvider', () => ({
  useToast: () => ({ show: mock(() => {}) }),
}));
mock.module('./OpenAiAdsConnectDialog', () => ({ OpenAiAdsConnectDialog: () => null }));
// A blocked popup ends the flow right after the sync call, which is all this test reads.
mock.module('@/lib/popup', () => ({
  openCenteredPopup: mock(() => null),
  waitForOAuthCompletion: mock(async () => ({})),
}));

const { ConnectProviderPopover } = await import('./ConnectProviderPopover');

const NOTICE = settings.m_cad8dacc5a;

afterEach(() => {
  cleanup();
  startMetaSync.mockClear();
});

async function openMenu(integrations: unknown) {
  render(
    <ConnectProviderPopover integrations={integrations as UserIntegrationSummary}>
      <button type="button">open connect menu</button>
    </ConnectProviderPopover>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'open connect menu' }));
  await waitFor(() => expect(screen.getByText('Meta')).toBeTruthy());
}

const CONNECTED = {
  instagram: { accounts: [{ provider: 'meta', name: 'Example account' }] },
};

describe('ConnectProviderPopover Meta connect', () => {
  for (const [state, integrations] of [
    ['before anything is connected', {}],
    ['once an account is connected', CONNECTED],
  ] as const) {
    it(`says in visible text that Instagram only cannot publish, ${state}`, async () => {
      await openMenu(integrations);

      const notice = screen.getByText(NOTICE);
      const instagramOnly = screen.getByRole('button', { name: settings.m_c45285b1f3 });
      expect(instagramOnly.getAttribute('aria-describedby')).toBe(notice.id);
      // The login that can publish is named and filled; the other one is not.
      const facebook = screen.getByRole('button', { name: 'Facebook' });
      expect(facebook.className).toContain('bg-primary');
      expect(instagramOnly.className).not.toContain('bg-primary');
    });

    it(`still starts both logins, ${state}`, async () => {
      await openMenu(integrations);

      fireEvent.click(screen.getByRole('button', { name: settings.m_c45285b1f3 }));
      await waitFor(() => expect(startMetaSync).toHaveBeenCalledTimes(1));
      expect(startMetaSync.mock.calls[0]?.[0]).toMatchObject({ mode: 'instagram' });
      const facebook = screen.getByRole('button', { name: 'Facebook' });
      await waitFor(() => expect(facebook.hasAttribute('disabled')).toBe(false));
      fireEvent.click(facebook);
      await waitFor(() => expect(startMetaSync).toHaveBeenCalledTimes(2));
      expect(startMetaSync.mock.calls[1]?.[0]).toMatchObject({ mode: undefined });
    });
  }
});
