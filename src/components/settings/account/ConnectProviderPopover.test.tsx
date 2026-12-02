import { afterEach, describe, expect, it, mock } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { PLATFORM_KEYS } from '@/components/onboarding/platforms';
import { render } from '@/i18n/__tests__/render';
import type { UserIntegrationSummary } from '@/lib/integrations/userIntegrations';

mock.module('next/navigation', () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {}, prefetch: () => {} }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '',
  redirect: () => {},
  notFound: () => {},
}));
mock.module('@/components/providers/ActiveBrandProvider', () => ({
  useActiveBrandContext: () => ({ activeBrandId: 'brand-1' }),
}));
const toast = await import('@/components/ui/ToastProvider');
mock.module('@/components/ui/ToastProvider', () => ({
  ...toast,
  useToast: () => ({ show: () => {} }),
}));

const { ConnectProviderPopover } = await import('./ConnectProviderPopover');

afterEach(() => cleanup());

const noIntegrations = Object.fromEntries(
  PLATFORM_KEYS.map((key) => [key, { accounts: [] }]),
) as unknown as UserIntegrationSummary;

describe('ConnectProviderPopover', () => {
  // The Instagram-only button is one tap from a connection that can never publish; touch has no
  // hover, so the disclaimer must be on screen, not only in the button's tooltip.
  it('shows the Instagram-only disclaimer next to the Meta options', () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ConnectProviderPopover integrations={noIntegrations}>
          <button type="button">Connect</button>
        </ConnectProviderPopover>
      </QueryClientProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Connect' }));

    expect(
      screen.getByText(
        /Instagram-only connections can't publish\. To publish to Instagram, connect with Facebook/,
      ),
    ).toBeTruthy();
  });
});
