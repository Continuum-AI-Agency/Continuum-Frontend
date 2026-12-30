import { beforeEach, describe, expect, it, mock } from 'bun:test';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';
import type { BrandIntegrationSummary } from '@/lib/integrations/brandProfile';

Object.assign(global.window, {
  SyntaxError: globalThis.SyntaxError,
  Error: globalThis.Error,
  TypeError: globalThis.TypeError,
});

let activeBrandId = 'brand-1';
let integrations: BrandIntegrationSummary | undefined;
const refreshMock = mock<() => Promise<void>>(() => Promise.resolve());

mock.module('@/components/providers/ActiveBrandProvider', () => ({
  useActiveBrandContext: () => ({ activeBrandId }),
}));

mock.module('@/hooks/useBrandIntegrations', () => ({
  useBrandIntegrations: () => ({
    integrations,
    isLoading: false,
    refresh: refreshMock,
  }),
}));

mock.module('@/components/integrations/AssignmentsDialog', () => ({
  AssignmentsDialog: ({
    open,
    brandProfileId,
    assignedIds,
    platform,
  }: {
    open: boolean;
    brandProfileId: string;
    assignedIds: string[];
    platform?: string | null;
  }) =>
    open ? (
      <div
        role="dialog"
        data-brand-id={brandProfileId}
        data-assigned-ids={assignedIds.join(',')}
        data-platform={platform ?? ''}
      >
        Assignment dialog
      </div>
    ) : null,
}));

let lights: Array<{ platform: string; status: string }> | null = null;
mock.module('@/components/live/suggest/connectionHealth', () => ({
  useConnectionHealth: () => ({ data: lights ? { lights, affectedModules: [] } : undefined }),
}));

let salesSources: unknown[] | undefined = [];
mock.module('@tanstack/react-query', () => ({
  useQuery: () => ({ data: salesSources, isError: false }),
}));

let twins: Array<Record<string, unknown>> = [];
mock.module('./connectionTwins', () => ({
  useConnectionTwins: () => ({ data: twins, refetch: () => Promise.resolve() }),
}));

const unlinked: Array<{ brandId: string; ids: string[] }> = [];
mock.module('@/app/[locale]/(post-auth)/settings/integrations/actions', () => ({
  applyBrandIntegrationAssignmentsAction: async (brandId: string, ids: string[]) => {
    unlinked.push({ brandId, ids });
    return { linked: ids.length };
  },
}));

import { BrandIntegrationsSwitcher } from './BrandIntegrationsSwitcher';

function createSummary(): BrandIntegrationSummary {
  return {
    facebook: {
      accounts: [
        {
          assignmentId: 'assignment-1',
          integrationAccountId: 'asset-1',
          name: 'Meta Ads',
          alias: null,
          externalAccountId: 'act_1',
          status: 'active',
          linkedAt: null,
          providerIntegrationId: 'integration-1',
          type: 'meta_ad_account',
          settings: null,
        },
      ],
    },
  } as BrandIntegrationSummary;
}

describe('BrandIntegrationsSwitcher', () => {
  beforeEach(() => {
    cleanup();
    activeBrandId = 'brand-1';
    integrations = createSummary();
    lights = null;
    salesSources = [];
    twins = [];
    unlinked.length = 0;
    refreshMock.mockClear();
  });

  it('opens the assignment dialog directly from the connections board', () => {
    render(<BrandIntegrationsSwitcher initialSummary={integrations} />);

    fireEvent.click(screen.getByRole('button', { name: 'Choose accounts' }));

    const dialog = screen.getByRole('dialog');
    expect(dialog.getAttribute('data-brand-id')).toBe('brand-1');
    expect(dialog.getAttribute('data-assigned-ids')).toBe('asset-1');
  });

  it('shows each platform with its state, its accounts and one fix', () => {
    render(<BrandIntegrationsSwitcher initialSummary={integrations} />);

    const meta = screen.getByTestId('connection-row-metaAds');
    expect(meta.getAttribute('data-status')).toBe('connected');
    expect(meta.textContent).toContain('Meta Ads');
    expect(meta.textContent).toContain('Connected');
    expect(meta.textContent).toContain('1 account');
    expect(meta.textContent).toContain('act_1');

    const instagram = screen.getByTestId('connection-row-instagram');
    expect(instagram.getAttribute('data-status')).toBe('off');
    expect(instagram.textContent).toContain('No account chosen for this brand');
    expect(instagram.textContent).toContain('This brand has no Instagram connected');
    fireEvent.click(screen.getByRole('button', { name: 'Connect · Instagram' }));
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('lists many accounts on one platform and offers another', () => {
    const [first] = createSummary().facebook.accounts;
    integrations = {
      facebook: {
        accounts: Array.from({ length: 8 }, (_, i) => ({
          ...first,
          integrationAccountId: `asset-${i}`,
          name: `Shop ${i}`,
          externalAccountId: `act_${i}`,
        })),
      },
    } as BrandIntegrationSummary;
    render(<BrandIntegrationsSwitcher initialSummary={integrations} />);

    const meta = screen.getByTestId('connection-row-metaAds');
    expect(meta.textContent).toContain('8 accounts');
    expect(meta.querySelectorAll('li')).toHaveLength(5);
    fireEvent.click(screen.getByRole('button', { name: 'Show all 8' }));
    expect(meta.querySelectorAll('li')).toHaveLength(8);
    expect(meta.textContent).toContain('Shop 7');

    fireEvent.click(screen.getByRole('button', { name: 'Add account · Meta Ads' }));
    const dialog = screen.getByRole('dialog');
    expect(dialog.getAttribute('data-platform')).toBe('facebook');
    expect(dialog.getAttribute('data-assigned-ids')?.split(',')).toHaveLength(8);
  });

  it('turns an expired permission into a reconnect and sends sales setup to the conversions tab', () => {
    lights = [{ platform: 'meta_ads', status: 'token_expired' }];
    render(<BrandIntegrationsSwitcher initialSummary={integrations} />);

    const meta = screen.getByTestId('connection-row-metaAds');
    expect(meta.getAttribute('data-status')).toBe('attention');
    expect(meta.textContent).toContain('The Meta Ads permission expired');
    expect(screen.getByRole('button', { name: 'Reconnect · Meta Ads' })).toBeTruthy();

    const crm = screen.getByRole('link', { name: 'Set up · CRM or sales sheet' });
    expect(crm.getAttribute('href')).toContain('/scale?tab=conversions');
  });

  it('shows every core platform unconnected when no accounts are tagged', () => {
    integrations = undefined;
    render(<BrandIntegrationsSwitcher initialSummary={undefined} />);

    expect(screen.getByTestId('connections-board-counts').textContent).toBe(
      '0 connected · 7 not connected',
    );
    expect(screen.getByRole('button', { name: 'Choose accounts' })).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('warns that the caller’s Meta connection is not shared and opens the assign flow', () => {
    integrations = undefined;
    render(
      <BrandIntegrationsSwitcher
        initialSummary={undefined}
        members={[]}
        currentUserId="user-1"
        ownedConnections={[
          {
            id: 'integration-new',
            provider: 'meta',
            status: 'active',
            createdAt: null,
            identity: null,
          },
        ]}
      />,
    );

    expect(screen.getByText('Your Meta connection isn’t shared with this brand yet')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Share and pick accounts' }));
    expect(screen.getByRole('dialog').getAttribute('data-brand-id')).toBe('brand-1');
  });

  it('shows no share warning when the brand already links through the caller’s connection', () => {
    render(
      <BrandIntegrationsSwitcher
        initialSummary={integrations}
        members={[]}
        currentUserId="user-1"
        ownedConnections={[
          {
            id: 'integration-1',
            provider: 'meta',
            status: 'active',
            createdAt: null,
            identity: null,
          },
        ]}
      />,
    );

    expect(screen.queryByText('Your Meta connection isn’t shared with this brand yet')).toBeNull();
  });

  it('marks an account linked twice and takes the unused link off the brand, keeping the rest', async () => {
    const page = (id: string, over: Record<string, unknown> = {}) => ({
      assignmentId: `as-${id}`,
      integrationAccountId: id,
      name: '@shop',
      alias: null,
      externalAccountId: 'ig-1',
      status: 'active',
      linkedAt: null,
      providerIntegrationId: `conn-${id}`,
      type: 'instagram_account',
      settings: null,
      ...over,
    });
    integrations = {
      ...createSummary(),
      instagram: { accounts: [page('ig-new'), page('ig-old', { ownerUserId: 'user-2' })] },
    } as unknown as BrandIntegrationSummary;
    twins = [
      {
        integrationAccountId: 'ig-new',
        platform: 'instagram',
        externalAccountId: 'ig-1',
        readFrom: true,
        supersededBy: null,
        readGrant: 'granted',
        needsReconnect: false,
        renewedAt: '2026-12-21T10:00:00.000Z',
      },
      {
        integrationAccountId: 'ig-old',
        platform: 'instagram',
        externalAccountId: 'ig-1',
        readFrom: false,
        supersededBy: 'ig-new',
        readGrant: 'lacking',
        needsReconnect: false,
        renewedAt: '2025-12-09T10:00:00.000Z',
      },
    ];
    render(
      <BrandIntegrationsSwitcher
        initialSummary={integrations}
        members={[]}
        currentUserId="user-1"
      />,
    );

    expect(screen.getByText('Connected twice')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Remove this connection' }));
    await waitFor(() => expect(unlinked).toHaveLength(1));
    expect(unlinked[0]?.brandId).toBe('brand-1');
    expect([...(unlinked[0]?.ids ?? [])].sort()).toEqual(['asset-1', 'ig-new']);
    await waitFor(() => expect(refreshMock).toHaveBeenCalled());
  });
});
