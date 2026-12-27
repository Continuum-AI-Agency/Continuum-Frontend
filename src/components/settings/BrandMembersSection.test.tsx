import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';

// Settings → Members: removing someone cuts their access at once, so it asks first, and a
// role change or removal is recorded as a settings change.

const removeMemberAction = mock(async () => {});
const changeMemberRoleAction = mock(async () => {});
const trackSettingsChange = mock((_change: string, _props?: unknown) => {});

mock.module('@/app/[locale]/(post-auth)/settings/actions', () => ({
  removeMemberAction,
  changeMemberRoleAction,
}));
mock.module('@/lib/settings/telemetry', () => ({ trackSettingsChange }));
mock.module('@/components/ui/ToastProvider', () => ({ useToast: () => ({ show: () => {} }) }));

const { BrandMembersSection } = await import('./BrandMembersSection');

const members = [
  { id: 'u-owner', email: 'owner@brand.test', role: 'owner' },
  { id: 'u-op', email: 'op@brand.test', role: 'operator' },
];

beforeEach(() => {
  for (const fn of [removeMemberAction, changeMemberRoleAction, trackSettingsChange])
    fn.mockClear();
});
afterEach(cleanup);

describe('BrandMembersSection', () => {
  it('removes a member only after the confirmation, and records it', async () => {
    render(<BrandMembersSection brandId="brand-a" members={members} canEdit />);

    fireEvent.click(screen.getAllByRole('button', { name: 'Remove' })[0] as HTMLElement);
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog.textContent).toContain('Remove op@brand.test?');
    expect(removeMemberAction).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove' }));

    await waitFor(() => expect(removeMemberAction).toHaveBeenCalledTimes(1));
    expect(removeMemberAction.mock.calls[0]).toEqual(['brand-a', 'u-op', 'op@brand.test']);
    await waitFor(() => expect(trackSettingsChange).toHaveBeenCalledWith('member_removed'));
  });

  it('keeps the member when the confirmation is cancelled', async () => {
    render(<BrandMembersSection brandId="brand-a" members={members} canEdit />);

    fireEvent.click(screen.getAllByRole('button', { name: 'Remove' })[0] as HTMLElement);
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Cancel' }),
    );

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(removeMemberAction).not.toHaveBeenCalled();
    expect(trackSettingsChange).not.toHaveBeenCalled();
  });

  it('offers no removal to someone who cannot edit', () => {
    render(<BrandMembersSection brandId="brand-a" members={members} canEdit={false} />);
    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull();
  });
});
