import { afterEach, describe, expect, it, vi } from 'bun:test';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { Button } from '@/components/ui/button';
import { render } from '@/i18n/__tests__/render';
import { AdminActionConfirmation } from './AdminActionConfirmation';

Object.assign(globalThis, {
  MutationObserver: window.MutationObserver,
  ResizeObserver: window.ResizeObserver,
});

describe('AdminActionConfirmation', () => {
  afterEach(cleanup);

  it('requires the exact target email for high-risk actions', () => {
    const confirm = vi.fn();
    render(
      <AdminActionConfirmation
        trigger={<Button>Make admin</Button>}
        title="Grant admin access?"
        description="This takes effect immediately."
        confirmLabel="Make admin"
        targetEmail="member@example.com"
        requireTypedEmail
        onConfirm={confirm}
      />,
    );

    fireEvent.click(screen.getByText('Make admin'));
    const finalAction = screen.getAllByText('Make admin').at(-1) as HTMLButtonElement;
    expect(finalAction.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Type member@example.com to confirm'), {
      target: { value: 'member@example.com' },
    });
    expect(finalAction.disabled).toBe(false);
    fireEvent.click(finalAction);
    expect(confirm).toHaveBeenCalledTimes(1);
  });

  it('opens from a controlled state and reports the close on confirm', () => {
    const confirm = vi.fn();
    const openChange = vi.fn();
    render(
      <AdminActionConfirmation
        open
        onOpenChange={openChange}
        title="Set Easy Fit to Contract?"
        description="Every product on, billed off Stripe."
        confirmLabel="Set Contract"
        onConfirm={confirm}
      />,
    );
    fireEvent.click(screen.getByText('Set Contract'));
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(openChange).toHaveBeenCalledWith(false);
  });

  it('shows a warning as an alert above the description, and none when not given', () => {
    const { rerender } = render(
      <AdminActionConfirmation
        open
        title="Add 30,000 credits ($300.00) to Easy Fit?"
        description="Balance: 0 → 30,000 credits. Reason: launch"
        warning="Large grant: 30,000 credits ($300.00) is 10,000 credits or more. Check the zeros."
        confirmLabel="Add 30,000 credits"
        onConfirm={() => {}}
      />,
    );
    const warning = screen.getByRole('alert');
    expect(warning.textContent).toBe(
      'Large grant: 30,000 credits ($300.00) is 10,000 credits or more. Check the zeros.',
    );
    const description = screen.getByText('Balance: 0 → 30,000 credits. Reason: launch');
    expect(
      warning.compareDocumentPosition(description) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    rerender(
      <AdminActionConfirmation
        open
        title="Add 2,000 credits ($20.00) to Easy Fit?"
        description="Balance: 0 → 2,000 credits. Reason: launch"
        confirmLabel="Add 2,000 credits"
        onConfirm={() => {}}
      />,
    );
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('supports an explicit confirmation without typed input', () => {
    render(
      <AdminActionConfirmation
        trigger={<Button>Impersonate</Button>}
        title="Impersonate this user?"
        description="A sign-in link will be generated."
        confirmLabel="Generate link"
        onConfirm={() => {}}
      />,
    );
    fireEvent.click(screen.getByText('Impersonate'));
    expect(screen.queryByRole('textbox')).toBeNull();
    expect((screen.getByText('Generate link') as HTMLButtonElement).disabled).toBe(false);
  });
});
