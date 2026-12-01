import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';

// Brand settings save themselves: a name on blur or Enter, a language or time zone when it is
// picked. Each one saves only a real change, and a failed save puts the stored value back.

const renameBrandProfileAction = mock(async (_brandId: string, _name: string) => {});
const updateBrandTimezoneAction = mock(
  async (_brandId: string, _timezone: string) =>
    ({ ok: true }) as { ok: true } | { ok: false; reason: 'failed' },
);
const updateBrandContentLanguageAction = mock(async () => ({ ok: true }) as const);
const show = mock((_toast: { variant?: string }) => {});
const updateBrandName = mock((_brandId: string, _name: string) => {});

mock.module('@/app/[locale]/(post-auth)/settings/actions', () => ({
  renameBrandProfileAction,
  updateBrandTimezoneAction,
  updateBrandContentLanguageAction,
}));
mock.module('@/components/providers/ActiveBrandProvider', () => ({
  useActiveBrandContext: () => ({ activeBrandId: 'brand-a', updateBrandName }),
}));
mock.module('@/components/ui/ToastProvider', () => ({ useToast: () => ({ show }) }));
mock.module('@/components/settings/SettingsLogoUploader', () => ({
  SettingsLogoUploader: () => null,
}));
// The real pickers are popovers; a button standing in for "the user picked this zone" keeps
// the test on the save logic.
mock.module('@/components/automations/AutomationBuilder/TimezoneCombobox', () => ({
  TimezoneCombobox: ({ value, onChange }: { value: string; onChange: (next: string) => void }) => (
    <button type="button" data-zone={value} onClick={() => onChange('Europe/Madrid')}>
      pick Madrid
    </button>
  ),
}));

const { BrandIdentitySection } = await import('./BrandIdentitySection');

function renderSection() {
  return render(
    <BrandIdentitySection brandName="Old Name" logoPath={null} canEdit timezone="UTC" />,
  );
}

describe('BrandIdentitySection autosave', () => {
  beforeEach(() => {
    for (const fn of [renameBrandProfileAction, updateBrandTimezoneAction, show, updateBrandName]) {
      fn.mockClear();
    }
  });
  afterEach(cleanup);

  it('renames the brand when the name field loses focus with a new name', async () => {
    renderSection();
    const input = screen.getByDisplayValue('Old Name');
    fireEvent.change(input, { target: { value: '  New Name ' } });
    fireEvent.blur(input);

    await waitFor(() => expect(renameBrandProfileAction).toHaveBeenCalledTimes(1));
    expect(renameBrandProfileAction.mock.calls[0]).toEqual(['brand-a', 'New Name']);
    await waitFor(() => expect(updateBrandName).toHaveBeenCalledWith('brand-a', 'New Name'));
  });

  it('does not save a name that did not change', () => {
    renderSection();
    const input = screen.getByDisplayValue('Old Name');
    fireEvent.change(input, { target: { value: 'Old Name ' } });
    fireEvent.blur(input);

    expect(renameBrandProfileAction).not.toHaveBeenCalled();
  });

  it('puts the stored name back when the name is emptied', () => {
    renderSection();
    const input = screen.getByDisplayValue('Old Name');
    fireEvent.change(input, { target: { value: '   ' } });
    fireEvent.blur(input);

    expect(renameBrandProfileAction).not.toHaveBeenCalled();
    expect(screen.getByDisplayValue('Old Name')).toBeTruthy();
    expect(show.mock.calls[0]?.[0].variant).toBe('error');
  });

  it('puts the stored name back when the rename fails', async () => {
    renameBrandProfileAction.mockImplementationOnce(async () => {
      throw new Error('nope');
    });
    renderSection();
    const input = screen.getByDisplayValue('Old Name');
    fireEvent.change(input, { target: { value: 'New Name' } });
    fireEvent.blur(input);

    await waitFor(() => expect(screen.getByDisplayValue('Old Name')).toBeTruthy());
    expect(updateBrandName).not.toHaveBeenCalled();
    expect(show.mock.calls.at(-1)?.[0].variant).toBe('error');
  });

  it('saves a picked time zone and puts the stored one back when the save fails', async () => {
    updateBrandTimezoneAction.mockImplementationOnce(async () => ({
      ok: false,
      reason: 'failed',
    }));
    renderSection();
    fireEvent.click(screen.getByText('pick Madrid'));

    await waitFor(() =>
      expect(updateBrandTimezoneAction).toHaveBeenCalledWith('brand-a', 'Europe/Madrid'),
    );
    await waitFor(() =>
      expect(screen.getByText('pick Madrid').getAttribute('data-zone')).toBe('UTC'),
    );
    expect(show.mock.calls.at(-1)?.[0].variant).toBe('error');
  });
});
