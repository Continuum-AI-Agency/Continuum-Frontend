import { afterEach, describe, expect, it, mock } from 'bun:test';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { createTranslator } from 'next-intl';
import { englishMessages, render } from '@/i18n/__tests__/render';

// The section's real grouping and row rendering run; the server-only reads and the remove
// dialog (router + toast) are replaced. Sharing itself lives on a brand's Integrations page.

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
mock.module('@/lib/integrations/ownedConnections', () => ({
  fetchOwnedConnections: async () => [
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
mock.module('@/components/integrations/RemoveConnectionButton', () => ({
  RemoveConnectionButton: () => <button type="button">Remove</button>,
}));

import { MyConnectionsSection } from './MyConnectionsSection';

afterEach(cleanup);

// The card starts folded, as every secondary card does; open it the way a person would.
const renderSection = async () => {
  render(await MyConnectionsSection({ userId: '00000000-0000-4000-8000-0000000000ff' }));
  fireEvent.click(screen.getByRole('button', { name: 'Remove a connection' }));
};

const row = (id: string) =>
  screen
    .getByTestId('connection-sharing-list')
    .querySelector(`[data-connection-id="${id}"]`) as HTMLElement;

describe('MyConnectionsSection', () => {
  it('shows status, reach and connect date for each connection at a glance', async () => {
    await renderSection();

    const meta = row(META);
    expect(meta.textContent).toContain('Meta (Facebook & Instagram)');
    expect(meta.textContent).toContain('ads@acme.test');
    expect(meta.textContent).toContain('Active');
    expect(meta.textContent).toContain('3 brands');
    expect(meta.textContent).toContain('Acme, Pizza Test +1');
    expect(meta.textContent).toContain('Sep 2, 2026');

    const google = row(GOOGLE);
    expect(google.textContent).toContain('Google Ads');
    expect(google.textContent).toContain('Needs reconnect');
    expect(google.textContent).toContain('Not shared');
  });

  it('sends sharing to the brand page instead of offering it here', async () => {
    await renderSection();
    expect(screen.queryByRole('button', { name: /^share/i })).toBeNull();
    expect(
      screen.getByRole('link', { name: 'Share on Integrations' }).getAttribute('href'),
    ).toContain('section=integrations');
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
});
