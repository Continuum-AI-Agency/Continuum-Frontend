// What the accounts row says connecting is good for, from what the customer already gave us.
// Faked: the saved draft, the brand's linked accounts and the connection panel.

import { afterEach, beforeEach, expect, mock, test } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';
import type { OnboardingState } from '@/lib/onboarding/state';
import { buildUniversalIntake } from '@/lib/onboarding/universalIntake';
import en from '../../../../../messages/competitor/en.json';

let intake: OnboardingState['intake'];
let accounts: { assignedIds: string[]; isLoading: boolean; isError: boolean };

mock.module('@/components/onboarding/providers/OnboardingContext', () => ({
  useOnboarding: () => ({ brandId: 'brand', state: { intake } }),
}));
mock.module('@/hooks/useBrandAssignedAccountIds', () => ({
  useBrandAssignedAccountIds: () => ({ ...accounts, refresh: async () => {} }),
}));
mock.module('./IntegrationsScreen', () => ({ IntegrationsScreen: () => 'Connection panel' }));
const { ConnectAccounts } = await import('./ConnectAccounts');

beforeEach(() => {
  intake = null;
  accounts = { assignedIds: [], isLoading: false, isError: false };
});
afterEach(cleanup);

const given = (text: string) => {
  const built = buildUniversalIntake({ text, fallbackName: 'Untitled brand' });
  if (!built.ok) throw new Error(built.reason);
  intake = built.intake;
};
const show = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ConnectAccounts />
    </QueryClientProvider>,
  );
const instagram = (handle: string) => en.accountsBenefitInstagram.replace('{handle}', handle);
const benefits = () => screen.queryAllByText(/first posts/).map(({ textContent }) => textContent);

test('with nothing given it names no profile, and connecting stays optional', () => {
  show();
  expect(benefits()).toEqual([en.accountsBenefitNone]);
  expect(screen.getByRole('button', { name: /Connect accounts.*Optional/ })).toBeTruthy();
});

test('a website or a description is not taken for a social profile', () => {
  given('https://cafeluna.com We roast coffee in Lima.');
  show();
  expect(benefits()).toEqual([en.accountsBenefitNone]);
});

test('the Instagram they gave is named, also when a website leads', () => {
  given('@cafeluna');
  show();
  expect(benefits()).toEqual([instagram('cafeluna')]);
  cleanup();

  given('https://cafeluna.com https://www.instagram.com/cafeluna/');
  expect(intake?.kind).toBe('website');
  show();
  expect(benefits()).toEqual([instagram('cafeluna')]);
});

test('a Facebook Page alone points at its Instagram; next to one, the Instagram is named', () => {
  given('https://www.facebook.com/cafeluna');
  show();
  expect(benefits()).toEqual([en.accountsBenefitFacebook]);
  cleanup();

  given('https://cafeluna.com https://www.facebook.com/cafeluna @cafeluna');
  show();
  expect(benefits()).toEqual([instagram('cafeluna')]);
});

test('nothing is promised once accounts are connected, or while we do not know', () => {
  given('@cafeluna');
  for (const known of [{ assignedIds: ['account'] }, { isLoading: true }, { isError: true }]) {
    accounts = { assignedIds: [], isLoading: false, isError: false, ...known };
    show();
    expect(benefits()).toEqual([]);
    cleanup();
  }
});

test('the open panel replaces the explanation', () => {
  show();
  fireEvent.click(screen.getByRole('button', { name: /Connect accounts/ }));
  expect(screen.getByText('Connection panel')).toBeTruthy();
  expect(benefits()).toEqual([]);
});
