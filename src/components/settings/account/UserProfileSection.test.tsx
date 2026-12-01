import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';

// The display name saves itself on blur or Enter: only a real change, and a failure puts
// the stored name back.

const updateUser = mock(async (_attrs: unknown) => ({ error: null as Error | null }));
const show = mock((_toast: { variant?: string }) => {});
const refresh = mock(async () => {});

mock.module('@/lib/supabase/client', () => ({
  createSupabaseBrowserClient: () => ({ auth: { updateUser }, storage: { from: () => ({}) } }),
}));
mock.module('@/hooks/useCurrentUserAvatar', () => ({
  useCurrentUserAvatar: () => ({
    user: { id: 'user-1' },
    avatarUrl: null,
    initials: 'BA',
    refresh,
  }),
}));
mock.module('@/components/current-user-avatar', () => ({ CurrentUserAvatar: () => null }));
mock.module('@/components/i18n/LanguageSelector', () => ({ LanguageSelector: () => null }));
mock.module('@/components/ui/ToastProvider', () => ({ useToast: () => ({ show }) }));
mock.module('@/i18n/navigation', () => ({ useRouter: () => ({ refresh: () => {} }) }));

const { UserProfileSection } = await import('./UserProfileSection');

describe('UserProfileSection name autosave', () => {
  beforeEach(() => {
    updateUser.mockClear();
    show.mockClear();
  });
  afterEach(cleanup);

  it('saves a new name when the field loses focus', async () => {
    render(<UserProfileSection email="a@b.co" name="Old" />);
    const input = screen.getByDisplayValue('Old');
    fireEvent.change(input, { target: { value: ' New ' } });
    fireEvent.blur(input);

    await waitFor(() => expect(updateUser).toHaveBeenCalledWith({ data: { full_name: 'New' } }));
  });

  it('does not save an unchanged or emptied name', () => {
    render(<UserProfileSection email="a@b.co" name="Old" />);
    const input = screen.getByDisplayValue('Old');
    fireEvent.change(input, { target: { value: 'Old ' } });
    fireEvent.blur(input);
    fireEvent.change(input, { target: { value: '  ' } });
    fireEvent.blur(input);

    expect(updateUser).not.toHaveBeenCalled();
    expect(screen.getByDisplayValue('Old')).toBeTruthy();
  });

  it('puts the stored name back when the save fails', async () => {
    updateUser.mockImplementationOnce(async () => ({ error: new Error('nope') }));
    render(<UserProfileSection email="a@b.co" name="Old" />);
    const input = screen.getByDisplayValue('Old');
    fireEvent.change(input, { target: { value: 'New' } });
    fireEvent.blur(input);

    await waitFor(() => expect(screen.getByDisplayValue('Old')).toBeTruthy());
    expect(show.mock.calls.at(-1)?.[0].variant).toBe('error');
  });
});
