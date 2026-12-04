import { afterEach, describe, expect, it, mock } from 'bun:test';
import { ADMIN_CREDIT_LARGE_GRANT_CREDITS, type AdminBrandAccess } from '@continuum/contracts';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';
import { BrandAccessEditor } from './BrandAccessEditor';

Object.assign(globalThis, {
  MutationObserver: window.MutationObserver,
  ResizeObserver: window.ResizeObserver,
});
afterEach(cleanup);

// The admin types credits (the unit every balance is shown in) and confirms one plain summary
// before anything is granted; the edge function still receives USD (credits / 100).
function renderEditor(canvasCredits = 5000) {
  const save = mock(async (_usd: number, _reason: string) => true);
  render(
    <BrandAccessEditor
      brandId="brand-1"
      brandName="Trading Hearts"
      access={{
        billingModel: 'stripe',
        planCode: 'starter',
        plans: [],
        status: 'active',
        products: [],
        canvasCredits,
      } as AdminBrandAccess}
      live
      pending={false}
      onToggleProduct={() => {}}
      onSetContract={() => {}}
      onFullAccess={() => {}}
      onAddCredits={save}
      onSetClient={() => {}}
    />,
  );
  const amount = screen.getByRole('textbox', { name: 'Credits to add' });
  const reason = screen.getByRole('textbox', { name: 'Reason for the credits' });
  const submit = screen.getByRole('button', { name: 'Add credits' }) as HTMLButtonElement;
  const type = (credits: string, why = 'Monthly top-up') => {
    fireEvent.change(amount, { target: { value: credits } });
    fireEvent.change(reason, { target: { value: why } });
  };
  return { save, amount, submit, type };
}

describe('BrandAccessEditor credit grant', () => {
  it('shows the live dollar value of the credits typed, with or without separators', () => {
    const { type } = renderEditor();
    type('2000');
    expect(screen.getByText('2,000 credits = $20.00')).toBeTruthy();
    type('2,000');
    expect(screen.getByText('2,000 credits = $20.00')).toBeTruthy();
  });

  it('grants nothing until the admin confirms the summary, then sends USD', async () => {
    const { save, submit, type } = renderEditor(5000);
    type('2,000', 'Monthly top-up');
    fireEvent.click(submit);
    expect(save).not.toHaveBeenCalled();
    const dialog = screen.getByRole('alertdialog');
    expect(within(dialog).getByText('Add 2,000 credits ($20.00) to Trading Hearts?')).toBeTruthy();
    expect(
      within(dialog).getByText('Balance: 5,000 → 7,000 credits. Reason: Monthly top-up'),
    ).toBeTruthy();
    expect(within(dialog).queryByRole('alert')).toBeNull();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add 2,000 credits' }));
    await Promise.resolve();
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith(20, 'Monthly top-up');
  });

  it('cancelling the summary grants nothing', () => {
    const { save, submit, type } = renderEditor();
    type('2000');
    fireEvent.click(submit);
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancel' }));
    expect(save).not.toHaveBeenCalled();
  });

  it('warns on a large grant at the threshold, not one credit below it', () => {
    expect(ADMIN_CREDIT_LARGE_GRANT_CREDITS).toBe(10_000);
    const { submit, type } = renderEditor(0);
    type('9,999');
    fireEvent.click(submit);
    expect(within(screen.getByRole('alertdialog')).queryByRole('alert')).toBeNull();
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancel' }));
    type('100,000');
    fireEvent.click(submit);
    const dialog = within(screen.getByRole('alertdialog'));
    expect(dialog.getByRole('alert').textContent).toBe(
      'Large grant: 100,000 credits ($1,000.00) is 10,000 credits or more. Check the zeros.',
    );
    expect(dialog.getByText('Balance: 0 → 100,000 credits. Reason: Monthly top-up')).toBeTruthy();
  });

  it('refuses decimals, zero, over-max and a missing reason', () => {
    const { amount, submit, type } = renderEditor();
    for (const bad of ['20.5', '1,00', '0', '100,001', 'abc']) {
      type(bad);
      expect(submit.disabled).toBe(true);
      expect(amount.getAttribute('aria-invalid')).toBe('true');
      expect(screen.getByRole('alert').textContent).toBe(
        'Enter a whole number of credits from 1 to 100,000.',
      );
    }
    type('100,000');
    expect(submit.disabled).toBe(false);
    expect(screen.queryByRole('alert')).toBeNull();
    type('2000', '   ');
    expect(submit.disabled).toBe(true);
  });
});
