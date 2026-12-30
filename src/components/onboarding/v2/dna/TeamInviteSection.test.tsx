import { afterEach, expect, mock, test } from 'bun:test';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';

const invite = mock(async (_brand: string, _email: string, _role: string) => ({
  inviteId: 'invite-1',
  link: 'https://example.com/invite/token',
  emailSent: true,
}));
const updateState = mock(async () => {});
const revoke = mock(async (_brand: string, _id: string) => {});
let invites: Array<{ id: string; email: string; role: string; token: string; createdAt: string; expiresAt: null }> = [];
mock.module('@/app/[locale]/(post-auth)/settings/actions', () => ({
  createMagicLinkAction: invite,
  revokeInviteAction: revoke,
}));
mock.module('@/components/onboarding/providers/OnboardingContext', () => ({
  useOnboarding: () => ({ brandId: 'brand-1', state: { invites }, updateState }),
}));
mock.module('@/lib/onboarding/telemetry', () => ({ trackOnboardingEvent: mock(() => {}) }));
mock.module('@/components/ui/ToastProvider', () => ({
  useToast: () => ({ show: mock(() => {}) }),
}));
const { TeamInviteSection } = await import('./TeamInviteSection');

afterEach(() => {
  cleanup();
  invite.mockClear();
  revoke.mockClear();
  updateState.mockClear();
  invites = [];
});

test('invites with the selected role after opening role options', async () => {
  render(<TeamInviteSection />);
  const roleToggle = screen.getByRole('button', { expanded: false });
  fireEvent.click(roleToggle);
  const roles = screen.getAllByRole('radio');
  expect(roles).toHaveLength(3);
  fireEvent.click(roles[0]);
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'person@example.com' } });
  fireEvent.submit(screen.getByRole('textbox').closest('form')!);
  await waitFor(() =>
    expect(invite).toHaveBeenCalledWith('brand-1', 'person@example.com', 'admin'),
  );
  expect(updateState).toHaveBeenCalled();
});

test('offers a manual link when the invite exists but mail did not send', async () => {
  invite.mockResolvedValueOnce({
    inviteId: 'invite-2',
    link: 'https://example.com/invite/manual',
    emailSent: false,
  });
  render(<TeamInviteSection />);
  const input = screen.getByRole('textbox');
  fireEvent.change(input, { target: { value: 'guest@example.com' } });
  fireEvent.submit(input.closest('form')!);
  expect(await screen.findByRole('button', { name: 'Copy link' })).toBeTruthy();
  expect(screen.getByText(/Share the link with/).textContent).toContain('guest@example.com');
});


test('revokes an existing invitation before removing it from the draft', async () => {
  invites = [{ id: 'invite-3', email: 'guest@example.com', role: 'viewer', token: 'token', createdAt: '2026-12-30', expiresAt: null }];
  render(<TeamInviteSection />);
  fireEvent.click(screen.getByRole('button', { name: /Revoke invite.*guest@example.com/i }));
  await waitFor(() => expect(revoke).toHaveBeenCalledWith('brand-1', 'invite-3'));
  expect(updateState).toHaveBeenCalledWith({ invites: [] });
});
