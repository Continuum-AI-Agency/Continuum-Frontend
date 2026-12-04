import { beforeEach, describe, expect, it, mock } from 'bun:test';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import type * as React from 'react';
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
  }: {
    open: boolean;
    brandProfileId: string;
    assignedIds: string[];
  }) =>
    open ? (
      <div role="dialog" data-brand-id={brandProfileId} data-assigned-ids={assignedIds.join(',')}>
        Assignment dialog
      </div>
    ) : null,
}));

mock.module('@/components/shadcn-studio/card/integration-switcher', () => ({
  IntegrationSwitcher: ({
    tabBarTrailing,
    integrations: tabs,
    data,
  }: {
    tabBarTrailing?: React.ReactNode;
    integrations: Array<{ id: string; name: string }>;
    data: Record<string, Array<{ title: string }>>;
  }) => (
    <section aria-label="assigned brand integrations">
      {tabBarTrailing}
      <div>{data.facebook?.[0]?.title}</div>
      {tabs.map((tab) => (
        <ul key={tab.id} aria-label={tab.name}>
          {data[tab.id]?.map((item) => (
            <li key={item.title}>{item.title}</li>
          ))}
        </ul>
      ))}
    </section>
  ),
}));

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
    refreshMock.mockClear();
  });

  it('opens the assignment dialog directly from the assigned integrations view', () => {
    render(<BrandIntegrationsSwitcher initialSummary={integrations} />);

    fireEvent.click(screen.getByRole('button', { name: 'Assign accounts' }));

    const dialog = screen.getByRole('dialog');
    expect(dialog.getAttribute('data-brand-id')).toBe('brand-1');
    expect(dialog.getAttribute('data-assigned-ids')).toBe('asset-1');
    expect(screen.queryByText('Manage brand integrations')).toBeNull();
  });

  it('lists a LinkedIn ad account under LinkedIn Ads, apart from the LinkedIn Pages', () => {
    const linkedinAccount = (id: string, name: string, type: string) => ({
      assignmentId: `assignment-${id}`,
      integrationAccountId: id,
      name,
      alias: null,
      externalAccountId: id,
      status: 'active',
      linkedAt: null,
      providerIntegrationId: 'integration-li',
      type,
      settings: null,
      ownerUserId: null,
    });
    integrations = {
      linkedin: {
        accounts: [
          linkedinAccount('li-page', 'Acme Page', 'linkedin_organization'),
          linkedinAccount('li-ads', 'Acme Ads', 'linkedin_ad_account'),
        ],
      },
    } as BrandIntegrationSummary;
    render(<BrandIntegrationsSwitcher initialSummary={integrations} />);

    const linkedin = screen.getByRole('list', { name: 'LinkedIn' });
    const linkedinAds = screen.getByRole('list', { name: 'LinkedIn Ads' });
    expect(Array.from(linkedin.querySelectorAll('li'), (li) => li.textContent)).toEqual([
      'Acme Page',
    ]);
    expect(Array.from(linkedinAds.querySelectorAll('li'), (li) => li.textContent)).toEqual([
      'Acme Ads',
    ]);
  });

  it('shows the empty state with an assign CTA when no accounts are tagged', () => {
    integrations = undefined;
    render(<BrandIntegrationsSwitcher initialSummary={undefined} />);

    expect(screen.getByText('No integrations assigned')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Assign accounts' })).toBeTruthy();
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

  it('asks for a Facebook reconnect when the brand’s Instagram cannot publish', async () => {
    render(
      <BrandIntegrationsSwitcher
        initialSummary={integrations}
        members={[]}
        currentUserId="user-1"
        metaPublishIssue={{ instagramLogin: true, missingScopes: [] }}
      />,
    );

    expect(screen.getByText("This connection can't publish to Instagram")).toBeTruthy();
    expect(screen.getByText('Reconnect with Facebook and accept all permissions.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Reconnect with Facebook' }));
    await waitFor(() => expect(routerRefreshMock).toHaveBeenCalled());
    expect(startMetaSyncMock.mock.calls[0]?.[0].mode).toBe('facebook');
    expect(startMetaSyncMock.mock.calls[0]?.[0].callbackUrl).toContain('context=brand-1');
    expect(openPopupMock.mock.calls[0]?.[0]).toBe('https://www.facebook.com/dialog/oauth');
  });

  it('names the permission the Facebook connection is missing', () => {
    render(
      <BrandIntegrationsSwitcher
        initialSummary={integrations}
        members={[]}
        currentUserId="user-1"
        metaPublishIssue={{ instagramLogin: false, missingScopes: ['pages_read_engagement'] }}
      />,
    );

    expect(screen.getByText('Missing permission: pages_read_engagement')).toBeTruthy();
  });

  it('shows no publish banner for a connection with every permission', () => {
    render(
      <BrandIntegrationsSwitcher
        initialSummary={integrations}
        members={[]}
        currentUserId="user-1"
        metaPublishIssue={null}
      />,
    );

    expect(screen.queryByText("This connection can't publish to Instagram")).toBeNull();
  });
});
