import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { ToastProvider } from '@/components/ui/ToastProvider';
import { render } from '@/i18n/__tests__/render';

const push = mock((href: string) => {
  window.history.replaceState(null, '', href);
  const section = document.getElementById('settings-section');
  if (section) section.innerHTML = '<h1>Members</h1><h2>Invitations</h2>';
});
const realNavigation = await import('next/navigation');
mock.module('next/navigation', () => ({ ...realNavigation, useRouter: () => ({ push }) }));

const { SettingsSearch } = await import('./SettingsSearch');

const search = (query: string) =>
  fireEvent.change(screen.getByPlaceholderText('Search settings'), { target: { value: query } });
const results = () => screen.queryAllByRole('option').map((option) => option.textContent);

beforeEach(() => {
  push.mockClear();
  window.history.replaceState(null, '', '/settings/general');
});
afterEach(cleanup);

const view = (hasBrand = true) =>
  render(
    <ToastProvider>
      <SettingsSearch active="general" hasBrand={hasBrand}>
        <p>section list</p>
      </SettingsSearch>
      <div id="settings-section" />
    </ToastProvider>,
  );

describe('SettingsSearch', () => {
  it('swaps the section list for settings whose words match, not scattered letters', () => {
    view();
    expect(screen.getByText('section list')).toBeTruthy();
    search('invite');
    expect(screen.queryByText('section list')).toBeNull();
    expect(results()).toEqual(['MembersMembers', 'InvitationsMembers']);
    search('zzz');
    expect(screen.getByText('No settings match.')).toBeTruthy();
  });

  it('puts a setting named by the query above one that only mentions it', () => {
    view();
    search('logo');
    expect(results()[0]).toBe('Brand identityGeneral');
    search('notifications');
    expect(results()[0]).toBe('NotificationsProfile');
  });

  it('opens the page and moves focus to the setting', async () => {
    view();
    search('invitations');
    fireEvent.click(screen.getByRole('option', { name: /^Invitations/ }));
    expect(push).toHaveBeenCalledWith('/settings/members');
    await waitFor(() => expect(document.activeElement?.textContent).toBe('Invitations'));
    expect(screen.getByText('section list')).toBeTruthy();
  });

  it('offers no brand settings without a brand', () => {
    view(false);
    search('invite');
    expect(results()).toEqual([]);
  });
});