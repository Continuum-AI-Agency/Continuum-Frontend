import { afterEach, describe, expect, it, mock } from 'bun:test';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';

// Sharing in place on the brand's card: the picked connection is granted to this brand, and a
// refusal says so instead of reading as shared.

const grantIntegrationToBrandAction = mock(
  async (_brand: string, _integration: string) => 'grant-1',
);
const show = mock((_toast: { variant?: string }) => {});
const refresh = mock(() => {});

mock.module('@/app/[locale]/(post-auth)/settings/integrations/actions', () => ({
  grantIntegrationToBrandAction,
}));
mock.module('@/components/ui/ToastProvider', () => ({ useToast: () => ({ show }) }));
mock.module('@/i18n/navigation', () => ({ useRouter: () => ({ refresh }) }));
mock.module('@/lib/settings/telemetry', () => ({ trackSettingsChange: () => {} }));

const { ShareWithThisBrand } = await import('./ShareWithThisBrand');

afterEach(cleanup);

const connections = [
  { id: 'int-meta', label: 'Meta (Facebook & Instagram) · ana@brand.co' },
  { id: 'int-tiktok', label: 'TikTok' },
];

describe('ShareWithThisBrand', () => {
  it('grants the first connection to this brand and confirms', async () => {
    render(<ShareWithThisBrand brandProfileId="brand-a" connections={connections} />);
    fireEvent.click(screen.getByRole('button', { name: 'Share with this brand' }));

    await waitFor(() => expect(grantIntegrationToBrandAction).toHaveBeenCalledTimes(1));
    expect(grantIntegrationToBrandAction.mock.calls[0]).toEqual(['brand-a', 'int-meta']);
    await waitFor(() => expect(show.mock.calls.at(-1)?.[0].variant).toBe('success'));
    expect(refresh).toHaveBeenCalled();
  });

  it('says so when the grant is refused', async () => {
    grantIntegrationToBrandAction.mockImplementationOnce(async () => {
      throw new Error('caller is not owner or admin of brand');
    });
    render(<ShareWithThisBrand brandProfileId="brand-a" connections={connections} />);
    fireEvent.click(screen.getByRole('button', { name: 'Share with this brand' }));

    await waitFor(() => expect(show.mock.calls.at(-1)?.[0].variant).toBe('error'));
  });
});
