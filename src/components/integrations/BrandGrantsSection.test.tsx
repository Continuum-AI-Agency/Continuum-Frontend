import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, screen } from '@testing-library/react';
import { createTranslator } from 'next-intl';
import {
  connectionTestMessages,
  renderWithConnectionMessages as render,
} from '@/lib/integrations/__fixtures__/renderWithConnectionMessages.testing';
import type { BrandMetaConnectionIssue } from '@/lib/integrations/metaConnectionIssue';

// The brand's "Shared with this brand" section hosts the Meta reconnect banner. The server-only
// reads are replaced; the section, the notice and the banner run for real.

mock.module('server-only', () => ({}));
const intlServer = await import('next-intl/server');
mock.module('next-intl/server', () => ({
  ...intlServer,
  getLocale: async () => 'en',
  getTranslations: async (namespace?: string) =>
    createTranslator({ locale: 'en', messages: connectionTestMessages, namespace }),
}));
mock.module('@/lib/brands/active-brand-context', () => ({
  getActiveBrandContext: async () => ({
    user: { id: 'user-owner' },
    permissions: [{ brand_profile_id: 'brand-naty', role: 'owner' }],
  }),
}));
let grants: Array<{
  grantId: string;
  integrationId: string;
  provider: string;
  grantedBy: string;
  grantedAt: string;
}> = [];
mock.module('@/lib/integrations/grants', () => ({
  fetchBrandIntegrationGrants: async () => grants,
}));
let issue: BrandMetaConnectionIssue | null = null;
const issueReads = mock((_summary: unknown, _viewerId: string | null) => Promise.resolve(issue));
mock.module('@/lib/integrations/brandProfile', () => ({
  fetchBrandIntegrationSummary: async () => ({ instagram: { accounts: [] } }),
  fetchBrandMetaConnectionIssue: issueReads,
}));
mock.module('@/components/integrations/RevokeGrantButton', () => ({
  RevokeGrantButton: ({ integrationLabel }: { integrationLabel: string }) => (
    <button type="button">Revoke {integrationLabel}</button>
  ),
}));
const navigation = await import('next/navigation');
mock.module('next/navigation', () => ({
  ...navigation,
  useRouter: () => ({ refresh: () => {} }),
}));
// The notice is an async server component; rendered here by awaiting it like the RSC runtime does.
const { BrandMetaReconnectNotice: RealNotice } = await import('./BrandMetaReconnectNotice');
mock.module('@/components/integrations/BrandMetaReconnectNotice', () => ({
  BrandMetaReconnectNotice: (props: { brandProfileId: string; viewerId: string | null }) => (
    <span data-testid="notice-slot" data-viewer={props.viewerId} />
  ),
}));

const { BrandGrantsSection } = await import('./BrandGrantsSection');

beforeEach(() => {
  grants = [];
  issue = null;
  issueReads.mockClear();
});
afterEach(cleanup);

const REJECTED: BrandMetaConnectionIssue = {
  reauth: { message: 'The session has been invalidated.', at: null, ownedByViewer: true },
  publish: null,
};

describe('BrandMetaReconnectNotice', () => {
  it("shows the reconnect banner when the brand's Meta login was rejected", async () => {
    issue = REJECTED;
    const notice = await RealNotice({ brandProfileId: 'brand-naty', viewerId: 'user-owner' });
    render(<QueryClientProvider client={new QueryClient()}>{notice}</QueryClientProvider>);

    expect(screen.getByTestId('meta-reconnect-banner')).toBeTruthy();
    expect(screen.getByText('Meta said: "The session has been invalidated."')).toBeTruthy();
    expect(issueReads.mock.calls[0]?.[1]).toBe('user-owner');
  });

  it('renders nothing for a healthy brand', async () => {
    expect(await RealNotice({ brandProfileId: 'brand-naty', viewerId: 'user-owner' })).toBeNull();
  });
});

describe('BrandGrantsSection', () => {
  it('hosts the reconnect notice even before anything is shared', async () => {
    render(await BrandGrantsSection({ brandProfileId: 'brand-naty' }));
    expect(screen.getByTestId('notice-slot').getAttribute('data-viewer')).toBe('user-owner');
  });

  it('tells two Meta logins shared with the brand apart, each revocable by the owner', async () => {
    grants = [
      {
        grantId: 'g1',
        integrationId: '00000000-0000-4000-8000-000000001111',
        provider: 'meta',
        grantedBy: 'user-owner',
        grantedAt: '2026-10-01T00:00:00.000Z',
      },
      {
        grantId: 'g2',
        integrationId: '00000000-0000-4000-8000-000000002222',
        provider: 'meta',
        grantedBy: 'user-owner',
        grantedAt: '2026-12-01T00:00:00.000Z',
      },
    ];
    render(await BrandGrantsSection({ brandProfileId: 'brand-naty' }));

    expect(screen.getByTestId('notice-slot')).toBeTruthy();
    expect(screen.getByText('Revoke Meta (Facebook & Instagram) · …1111')).toBeTruthy();
    expect(screen.getByText('Revoke Meta (Facebook & Instagram) · …2222')).toBeTruthy();
  });
});
