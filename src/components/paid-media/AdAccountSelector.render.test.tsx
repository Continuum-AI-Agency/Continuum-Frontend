import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import { cleanup, waitFor } from '@testing-library/react';
import type React from 'react';
import { render } from '@/i18n/__tests__/render';

import { AdAccountSelector, brandShortName } from './AdAccountSelector';

// The integration summary (/api/brand-integrations) is the request that held the label on
// "Loading accounts..." on beta. These tests keep it pending, or failed, and assert the
// picker renders from the accounts the page already knows.

type IntegrationsState = {
  integrations: unknown;
  isLoading: boolean;
  isError: boolean;
  refresh: () => Promise<void>;
};

const pendingIntegrations: IntegrationsState = {
  integrations: undefined,
  isLoading: true,
  isError: false,
  refresh: () => Promise.resolve(),
};
const mockUseBrandIntegrations = mock((): IntegrationsState => pendingIntegrations);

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

const AGENCIA_KNOWN = [
  { id: 'act_7000000000001004', name: 'Persona Dos New' },
  { id: 'act_7000000000001017', name: 'AGENCIADEMO MKT' },
];
const AGENCIA_ASSIGNED = AGENCIA_KNOWN.map((account) => account.id);

describe('AdAccountSelector with known accounts', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    mockUseBrandIntegrations.mockImplementation(() => pendingIntegrations);
    // The timeline lookup never answers: nothing here may wait on it.
    global.fetch = mock(() => new Promise<Response>(() => {}));
  });

  afterEach(() => {
    global.fetch = originalFetch;
    cleanup();
  });

  it('dresses the trigger as the brand chip: initials, brand, account and platform marks', () => {
    const { getByRole, getByTestId } = render(
      <AdAccountSelector
        brandId="brand-agencia"
        selectedAccountId="act_7000000000001017"
        onSelect={() => {}}
        knownAccounts={AGENCIA_KNOWN}
        assignedAccountIds={AGENCIA_ASSIGNED}
        chip={{ brandName: 'Home AgenciaDemo', platforms: ['meta', 'google_ads'] }}
      />,
    );

    const trigger = getByRole('combobox');
    expect(trigger.getAttribute('data-testid')).toBe('ad-account-chip');
    expect(trigger.textContent).toContain('HA');
    expect(trigger.textContent).toContain('Home AgenciaDemo');
    expect(trigger.textContent).toContain('AGENCIADEMO MKT');
    const marks = getByTestId('ad-account-chip-platforms');
    expect(
      [...marks.querySelectorAll('[data-platform]')].map((mark) =>
        mark.getAttribute('data-platform'),
      ),
    ).toEqual(['meta', 'google_ads']);
    expect(marks.getAttribute('title')).toBe('Meta, Google');
    expect(trigger.getAttribute('title')).toBe('Home AgenciaDemo · AGENCIADEMO MKT · Meta, Google');
  });

  it('names the brand without its tagline and keeps the full name in the tooltip', () => {
    const { getByRole, getByTestId } = render(
      <AdAccountSelector
        brandId="brand-marcauno"
        selectedAccountId="act_7000000000001017"
        onSelect={() => {}}
        knownAccounts={AGENCIA_KNOWN}
        assignedAccountIds={AGENCIA_ASSIGNED}
        chip={{
          brandName: 'Marca Uno – La manera de hacer ejercicio de manera divertida',
          platforms: ['meta'],
        }}
      />,
    );

    expect(getByTestId('ad-account-chip-brand').textContent).toBe('Marca Uno');
    expect(getByTestId('ad-account-chip-account').textContent).toBe('AGENCIADEMO MKT');
    expect(getByRole('combobox').getAttribute('title')).toBe(
      'Marca Uno – La manera de hacer ejercicio de manera divertida · AGENCIADEMO MKT · Meta',
    );
    expect(getByRole('combobox').textContent).toContain('MU');
  });

  it('collapses to the avatar and chevron in a narrow bar: every label waits on the bar width', () => {
    const { getByTestId } = render(
      <AdAccountSelector
        brandId="brand-agencia"
        selectedAccountId="act_7000000000001017"
        onSelect={() => {}}
        knownAccounts={AGENCIA_KNOWN}
        assignedAccountIds={AGENCIA_ASSIGNED}
        chip={{ brandName: 'Home AgenciaDemo', platforms: ['meta'] }}
      />,
    );

    for (const part of ['brand', 'account', 'platforms']) {
      const { className } = getByTestId(`ad-account-chip-${part}`);
      expect(className).toContain('hidden');
      expect(className).toMatch(/@\[\d+rem\]\/scale-bar:inline/);
    }
  });

  it('says how many accounts the chip offers while none is picked', () => {
    const { getByTestId } = render(
      <AdAccountSelector
        brandId="brand-agencia"
        selectedAccountId={null}
        onSelect={() => {}}
        onAutoSelect={() => {}}
        knownAccounts={AGENCIA_KNOWN}
        assignedAccountIds={AGENCIA_ASSIGNED}
        chip={{ brandName: 'Home AgenciaDemo', platforms: [] }}
      />,
    );

    expect(getByTestId('ad-account-chip-account').textContent).toBe('2 accounts');
  });

  it('shows the selected known account while the integration summary is still loading', () => {
    const { getByRole } = render(
      <AdAccountSelector
        brandId="brand-agencia"
        selectedAccountId="act_7000000000001017"
        onSelect={() => {}}
        knownAccounts={AGENCIA_KNOWN}
        assignedAccountIds={AGENCIA_ASSIGNED}
      />,
    );

    const trigger = getByRole('combobox');
    expect(trigger.textContent).toContain('AGENCIADEMO MKT');
    expect(trigger.textContent).not.toContain('Loading accounts');
    expect(trigger.hasAttribute('disabled')).toBe(false);
  });

  it('auto-selects the preferred account through onAutoSelect, never as a person pick', async () => {
    const onSelect = mock((_id: string) => {});
    const onAutoSelect = mock((_id: string) => {});
    render(
      <AdAccountSelector
        brandId="brand-agencia"
        selectedAccountId={null}
        onSelect={onSelect}
        onAutoSelect={onAutoSelect}
        knownAccounts={AGENCIA_KNOWN}
        assignedAccountIds={AGENCIA_ASSIGNED}
        preferredAccountId="7000000000001017"
      />,
    );

    await waitFor(() => expect(onAutoSelect).toHaveBeenCalledWith('act_7000000000001017'));
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('falls back to the first known account when the preferred one is not offered', async () => {
    const onAutoSelect = mock((_id: string) => {});
    render(
      <AdAccountSelector
        brandId="brand-agencia"
        selectedAccountId={null}
        onSelect={() => {}}
        onAutoSelect={onAutoSelect}
        knownAccounts={AGENCIA_KNOWN}
        preferredAccountId="act_not_assigned"
      />,
    );

    await waitFor(() => expect(onAutoSelect).toHaveBeenCalledWith('act_7000000000001004'));
  });

  it('keeps the picker when the integration summary fails but accounts are known', () => {
    mockUseBrandIntegrations.mockImplementation(() => ({
      ...pendingIntegrations,
      isLoading: false,
      isError: true,
    }));
    const { getByRole, queryByText } = render(
      <AdAccountSelector
        brandId="brand-agencia"
        selectedAccountId="act_7000000000001004"
        onSelect={() => {}}
        knownAccounts={AGENCIA_KNOWN}
      />,
    );

    expect(getByRole('combobox').textContent).toContain('Persona Dos New');
    expect(queryByText('Connect ad account')).toBeNull();
  });

  it('without known accounts still reads "Loading accounts..." until something names one', () => {
    const { getByRole } = render(
      <AdAccountSelector brandId="brand-agencia" selectedAccountId={null} onSelect={() => {}} />,
    );

    const trigger = getByRole('combobox');
    expect(trigger.textContent).toContain('Loading accounts');
    expect(trigger.hasAttribute('disabled')).toBe(true);
  });
});

describe('brandShortName', () => {
  it('cuts a tagline at the first dash or bar separator', () => {
    expect(brandShortName('Marca Uno – La manera de hacer ejercicio')).toBe('Marca Uno');
    expect(brandShortName('Marca Uno — Gym')).toBe('Marca Uno');
    expect(brandShortName('Home AgenciaDemo - Bienes raíces')).toBe('Home AgenciaDemo');
    expect(brandShortName('Acme | Store')).toBe('Acme');
  });

  it('keeps names whose dash belongs to the name', () => {
    expect(brandShortName('Coca-Cola')).toBe('Coca-Cola');
    expect(brandShortName('  Home AgenciaDemo ')).toBe('Home AgenciaDemo');
    expect(brandShortName('| only')).toBe('| only');
  });
});
