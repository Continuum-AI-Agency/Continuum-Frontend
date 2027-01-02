import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { createTranslator } from 'next-intl';
import { englishMessages, render } from '@/i18n/__tests__/render';

// The section's real grouping and row rendering run; the server-only reads and the two
// dialog buttons (router + toast) are replaced.

const META = '00000000-0000-4000-8000-0000000000a1';
const GOOGLE = '00000000-0000-4000-8000-0000000000a2';

// The section is an async server component; outside an RSC request the real
// next-intl/server throws, so it is given the English catalogs directly.
const intlServer = await import('next-intl/server');
mock.module('next-intl/server', () => ({
  ...intlServer,
  getLocale: async () => 'en',
  getTranslations: async (namespace?: string) =>
    createTranslator({ locale: 'en', messages: englishMessages, namespace }),
}));
type OwnedConnectionFixture = {
  id: string;
  provider: string;
  status: string | null;
  createdAt: string | null;
  identity: string | null;
};
let extraConnections: OwnedConnectionFixture[] = [];
mock.module('@/lib/integrations/ownedConnections', () => ({
  fetchOwnedConnections: async () => [
    ...extraConnections,
    {
      id: META,
      provider: 'meta',
      status: 'active',
      createdAt: '2026-09-02T12:00:00.000Z',
      identity: 'ads@acme.test',
    },
    {
      id: GOOGLE,
      provider: 'google_ads',
      status: 'needs_reauth',
      createdAt: '2026-08-15T12:00:00.000Z',
      identity: null,
    },
  ],
}));
mock.module('@/lib/integrations/grants', () => ({
  fetchMyConnectionGrants: async () =>
    ['Acme', 'Pizza Test', 'UP'].map((brandName, index) => ({
      integrationId: META,
      brandProfileId: `00000000-0000-4000-8000-00000000000${index}`,
      brandName,
      grantedAt: '2026-09-10T12:00:00.000Z',
    })),
}));
mock.module('@/components/integrations/ShareConnectionButton', () => ({
  ShareConnectionButton: ({ alreadyGrantedBrandIds }: { alreadyGrantedBrandIds: string[] }) => (
    <button type="button" data-granted={alreadyGrantedBrandIds.length}>
      Share
    </button>
  ),
}));
mock.module('@/components/integrations/LinkedInPagesButton', () => ({
  LinkedInPagesButton: ({ integrationId }: { integrationId: string }) => (
    <button type="button" data-login={integrationId}>
      Find my Pages
    </button>
  ),
}));
mock.module('@/components/integrations/RemoveConnectionButton', () => ({
  RemoveConnectionButton: ({ integrationLabel }: { integrationLabel: string }) => (
    <button type="button" data-label={integrationLabel}>
      Remove
    </button>
  ),
}));

import { MyConnectionsSharingSection } from './MyConnectionsSharingSection';

beforeEach(() => {
  extraConnections = [];
});
afterEach(cleanup);

const renderSection = async () =>
  render(await MyConnectionsSharingSection({ userId: '00000000-0000-4000-8000-0000000000ff' }));

const row = (id: string) =>
  screen
    .getByTestId('connection-sharing-list')
    .querySelector(`[data-connection-id="${id}"]`) as HTMLElement;

describe('MyConnectionsSharingSection', () => {
  it('shows status, reach and connect date for each connection at a glance', async () => {
    await renderSection();

    const meta = row(META);
    expect(meta.textContent).toContain('Meta (Facebook & Instagram)');
    expect(meta.textContent).toContain('ads@acme.test');
    expect(meta.textContent).toContain('Active');
    expect(meta.textContent).toContain('3 brands');
    expect(meta.textContent).toContain('Acme, Pizza Test +1');
    expect(meta.textContent).toContain('Sep 2, 2026');
    expect(within(meta).getByText('Share').getAttribute('data-granted')).toBe('3');

    const google = row(GOOGLE);
    expect(google.textContent).toContain('Google Ads');
    expect(google.textContent).toContain('Needs reconnect');
    expect(google.textContent).toContain('Not shared');
  });

  it('opens a connection to every brand it is shared with', async () => {
    await renderSection();
    const meta = row(META);
    expect(meta.textContent).not.toContain('since');

    fireEvent.click(within(meta).getByTestId('settings-row-toggle'));

    const shared = await within(meta).findAllByText(/^since /);
    expect(shared).toHaveLength(3);
    expect(meta.textContent).toContain('UP');
  });

  it('lists both of a duplicate Meta login, each with its own remove action and a telling label', async () => {
    extraConnections = [
      {
        id: '00000000-0000-4000-8000-000000001234',
        provider: 'meta',
        status: 'active',
        createdAt: '2026-12-01T12:00:00.000Z',
        identity: 'ads@acme.test',
      },
    ];
    await renderSection();

    const first = row(META);
    const second = row('00000000-0000-4000-8000-000000001234');
    const firstLabel = within(first).getByText('Remove').getAttribute('data-label');
    const secondLabel = within(second).getByText('Remove').getAttribute('data-label');
    expect(firstLabel).toBe('Meta (Facebook & Instagram) — ads@acme.test · …0001');
    expect(secondLabel).toBe('Meta (Facebook & Instagram) — ads@acme.test · …1234');
    expect(first.textContent).toContain('ads@acme.test · …0001');
    expect(second.textContent).toContain('Dec 1, 2026');
  });

  it('offers to find Pages on the LinkedIn login that holds them, and on no other', async () => {
    const organic = '00000000-0000-4000-8000-0000000000b1';
    const paid = '00000000-0000-4000-8000-0000000000b2';
    const linkedin = { provider: 'linkedin', status: 'active', createdAt: null };
    extraConnections = [
      { ...linkedin, id: organic, identity: 'li-1:organic' },
      { ...linkedin, id: paid, identity: 'ads@acme.test' },
    ];
    await renderSection();

    expect(screen.getAllByText('Find my Pages')).toHaveLength(1);
    expect(within(row(organic)).getByText('Find my Pages').getAttribute('data-login')).toBe(
      organic,
    );
  });

  it('leaves a single login of a provider unlabelled by id', async () => {
    await renderSection();
    expect(within(row(META)).getByText('Remove').getAttribute('data-label')).toBe(
      'Meta (Facebook & Instagram) — ads@acme.test',
    );
  });
});
