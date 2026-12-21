import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import { cleanup, fireEvent, waitFor } from '@testing-library/react';
import type React from 'react';
import { render } from '@/i18n/__tests__/render';

import { AdAccountSelector } from './AdAccountSelector';
import { PAID_SETUP_CONNECT_HREF } from './paid-setup-diagnostics';

const mockRefresh = mock(() => Promise.resolve());

type IntegrationsState = {
  integrations: {
    facebook: {
      accounts: Array<{
        integrationAccountId: string;
        externalAccountId: string;
        name: string;
        type: string;
      }>;
    };
  } | null;
  isLoading: boolean;
  isError: boolean;
  refresh: () => Promise<void>;
};

// The integration summary lists two Meta ad accounts; it is the only lookup the picker makes.
const defaultIntegrationsReturn: IntegrationsState = {
  integrations: {
    facebook: {
      accounts: [
        {
          integrationAccountId: 'integration-1',
          externalAccountId: 'act_1034406624919675',
          name: 'SMB_PRACTIHOGAR_ARS',
          type: 'meta_ad_account',
        },
        {
          integrationAccountId: 'integration-2',
          externalAccountId: 'act_9530520017061961',
          name: 'Parsed Inc',
          type: 'meta_ad_account',
        },
      ],
    },
  },
  isLoading: false,
  isError: false,
  refresh: mockRefresh,
};

const mockUseBrandIntegrations = mock((): IntegrationsState => defaultIntegrationsReturn);

mock.module('@/hooks/useBrandIntegrations', () => ({
  useBrandIntegrations: () => mockUseBrandIntegrations(),
}));

mock.module('next/link', () => ({
  __esModule: true,
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

global.ResizeObserver = class ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
};

describe('AdAccountSelector', () => {
  const originalFetch = global.fetch;
  const mockSelect = mock(() => {});

  beforeEach(() => {
    mockSelect.mockClear();
    mockRefresh.mockClear();
    mockUseBrandIntegrations.mockClear();
    mockUseBrandIntegrations.mockImplementation(() => defaultIntegrationsReturn);
    global.fetch = mock(() => Promise.reject(new Error('the picker makes no request of its own')));
  });

  afterEach(() => {
    global.fetch = originalFetch;
    cleanup();
  });

  it('auto-selects the first integration account without a request of its own', async () => {
    render(
      <AdAccountSelector brandId="brand_123" selectedAccountId={null} onSelect={mockSelect} />,
    );

    await waitFor(() => {
      expect(mockSelect).toHaveBeenCalledWith('act_1034406624919675');
    });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('never offers a Facebook Page from the Meta group as an ad account', async () => {
    mockUseBrandIntegrations.mockImplementation(() => ({
      ...defaultIntegrationsReturn,
      integrations: {
        facebook: {
          accounts: [
            {
              integrationAccountId: 'integration-page',
              externalAccountId: '112233445566',
              name: 'Practihogar Page',
              type: 'facebook_page',
            },
            ...(defaultIntegrationsReturn.integrations?.facebook.accounts ?? []),
          ],
        },
      },
    }));

    render(
      <AdAccountSelector brandId="brand_123" selectedAccountId={null} onSelect={mockSelect} />,
    );

    await waitFor(() => {
      expect(mockSelect).toHaveBeenCalledWith('act_1034406624919675');
    });
    expect(mockSelect).not.toHaveBeenCalledWith('112233445566');
  });

  it('lists known accounts ahead of the integration summary and auto-selects the first', async () => {
    render(
      <AdAccountSelector
        brandId="brand_123"
        selectedAccountId={null}
        onSelect={mockSelect}
        knownAccounts={[{ id: '9530520017061961', name: 'Parsed Inc (assigned)' }]}
      />,
    );

    await waitFor(() => {
      expect(mockSelect).toHaveBeenCalledWith('9530520017061961');
    });
    expect(mockSelect).not.toHaveBeenCalledWith('act_1034406624919675');
  });

  it('waits, with neither a selection nor the recovery path, while the summary loads', () => {
    mockUseBrandIntegrations.mockImplementation(() => ({
      integrations: null,
      isLoading: true,
      isError: false,
      refresh: mockRefresh,
    }));

    const { queryByRole, getByRole } = render(
      <AdAccountSelector brandId="brand_123" selectedAccountId={null} onSelect={mockSelect} />,
    );

    expect(mockSelect).not.toHaveBeenCalled();
    expect(queryByRole('link', { name: /connect ad account/i })).toBeNull();
    expect(getByRole('combobox').hasAttribute('disabled')).toBe(true);
  });

  // Retry is offered for a failed read only; an answer with no account offers Connect alone
  // (AdAccountSelector.recovery.render.test.tsx, PP-DT-E-scale-header-phone-overlap).
  it('shows a Connect + Retry recovery path when the integration summary fails, and Retry re-reads it', async () => {
    mockUseBrandIntegrations.mockImplementation(() => ({
      integrations: null,
      isLoading: false,
      isError: true,
      refresh: mockRefresh,
    }));

    const { findByRole } = render(
      <AdAccountSelector brandId="brand_123" selectedAccountId={null} onSelect={mockSelect} />,
    );

    const connectLink = await findByRole('link', { name: /connect ad account/i });
    expect(connectLink.getAttribute('href')).toBe(PAID_SETUP_CONNECT_HREF);
    expect(mockSelect).not.toHaveBeenCalled();

    const retryButton = await findByRole('button', { name: 'Retry loading ad accounts' });
    fireEvent.click(retryButton);
    expect(mockRefresh).toHaveBeenCalledTimes(1);
  });

  it('keeps offering the known accounts when the integration summary fails', async () => {
    mockUseBrandIntegrations.mockImplementation(() => ({
      integrations: null,
      isLoading: false,
      isError: true,
      refresh: mockRefresh,
    }));

    const { queryByRole } = render(
      <AdAccountSelector
        brandId="brand_123"
        selectedAccountId={null}
        onSelect={mockSelect}
        knownAccounts={[{ id: 'act_9530520017061961', name: 'Parsed Inc' }]}
      />,
    );

    await waitFor(() => {
      expect(mockSelect).toHaveBeenCalledWith('act_9530520017061961');
    });
    expect(queryByRole('link', { name: /connect ad account/i })).toBeNull();
  });

  // The listed accounts are [act_1034406624919675 (SMB), act_9530520017061961 (Parsed Inc)].
  // Only the second is assigned to the brand.

  it('with assignedAccountIds, auto-selects an ASSIGNED account and skips the unassigned first row', async () => {
    render(
      <AdAccountSelector
        brandId="brand_123"
        selectedAccountId={null}
        onSelect={mockSelect}
        assignedAccountIds={['act_9530520017061961']}
      />,
    );

    await waitFor(() => {
      expect(mockSelect).toHaveBeenCalledWith('act_9530520017061961');
    });
    // Never the unassigned account, even though it is first in the list.
    expect(mockSelect).not.toHaveBeenCalledWith('act_1034406624919675');
  });

  it('matches assigned ids prefix-insensitively (bare vs act_)', async () => {
    render(
      <AdAccountSelector
        brandId="brand_123"
        selectedAccountId={null}
        onSelect={mockSelect}
        assignedAccountIds={['9530520017061961']}
      />,
    );

    await waitFor(() => {
      expect(mockSelect).toHaveBeenCalledWith('act_9530520017061961');
    });
  });

  it('re-selects an assigned account when the current selection is not assigned (server-seeded foreign id)', async () => {
    render(
      <AdAccountSelector
        brandId="brand_123"
        selectedAccountId="act_1034406624919675"
        onSelect={mockSelect}
        assignedAccountIds={['act_9530520017061961']}
      />,
    );

    await waitFor(() => {
      expect(mockSelect).toHaveBeenCalledWith('act_9530520017061961');
    });
  });

  it('with an empty assigned set, shows Connect without Retry instead of the reachable superset', async () => {
    const { findByRole, queryByRole } = render(
      <AdAccountSelector
        brandId="brand_123"
        selectedAccountId={null}
        onSelect={mockSelect}
        assignedAccountIds={[]}
      />,
    );

    const connectLink = await findByRole('link', { name: /connect ad account/i });
    expect(connectLink.getAttribute('href')).toBe(PAID_SETUP_CONNECT_HREF);
    expect(queryByRole('button', { name: 'Retry loading ad accounts' })).toBeNull();
    expect(mockSelect).not.toHaveBeenCalled();
  });

  it('leaves auto-select unchanged when assignedAccountIds is undefined (feature off)', async () => {
    render(
      <AdAccountSelector
        brandId="brand_123"
        selectedAccountId={null}
        onSelect={mockSelect}
        assignedAccountIds={undefined}
      />,
    );

    await waitFor(() => {
      expect(mockSelect).toHaveBeenCalledWith('act_1034406624919675');
    });
  });
});
