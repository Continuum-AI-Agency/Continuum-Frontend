import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { AffectedDraft, DisconnectPreview, DisconnectResult } from '@/lib/api/integrations';
import { renderWithConnectionMessages as render } from '@/lib/integrations/__fixtures__/renderWithConnectionMessages.testing';

let preview: DisconnectPreview;
let result: DisconnectResult;
const disconnectMock = mock(async (_id: string) => result);
const showMock = mock((_toast: { title: string; description?: string }) => {});

const integrationsApi = await import('@/lib/api/integrations');
mock.module('@/lib/api/integrations', () => ({
  ...integrationsApi,
  fetchDisconnectPreview: async () => preview,
  disconnectConnection: disconnectMock,
}));
const navigation = await import('next/navigation');
mock.module('next/navigation', () => ({
  ...navigation,
  useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }),
}));
const toast = await import('@/components/ui/ToastProvider');
mock.module('@/components/ui/ToastProvider', () => ({
  ...toast,
  useToast: () => ({ show: showMock }),
}));

const { RemoveConnectionButton } = await import('./RemoveConnectionButton');

const draft = (overrides: Partial<AffectedDraft>): AffectedDraft => ({
  id: 'draft',
  brandId: 'brand-tienda',
  platform: 'instagram',
  status: 'draft',
  scheduledDate: null,
  title: 'Draft',
  relinksTo: null,
  ...overrides,
});

const basePreview: DisconnectPreview = {
  integrationId: 'login-old',
  provider: 'meta',
  label: 'meta — tienda@example.com',
  accountCount: 3,
  brands: [{ id: 'brand-tienda', name: 'Tienda Demo' }],
  queuedPostCount: 0,
  affectedDrafts: [],
  isDuplicateLogin: false,
};

async function openDialog() {
  render(<RemoveConnectionButton integrationId="login-old" integrationLabel="Meta — tienda" />);
  fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
  await screen.findByText(/accounts disappear from Continuum/);
}

beforeEach(() => {
  preview = basePreview;
  result = { brandsRevoked: [], accountsRemoved: 3, postsDetached: 0, draftsRelinked: 0 };
  disconnectMock.mockClear();
  showMock.mockClear();
});
afterEach(cleanup);

describe('RemoveConnectionButton', () => {
  it('lists each affected draft and says which re-link and which stay unlinked', async () => {
    preview = {
      ...basePreview,
      isDuplicateLogin: true,
      affectedDrafts: [
        draft({ id: 'd1', title: 'Christmas earrings', relinksTo: 'login-new' }),
        draft({
          id: 'd2',
          title: null,
          platform: 'facebook',
          scheduledDate: '2026-12-20T15:00:00.000Z',
        }),
      ],
    };
    await openDialog();

    const drafts = screen.getByTestId('affected-drafts');
    expect(drafts.textContent).toContain('2 unpublished drafts use this login:');
    const relinked = drafts.querySelector('[data-draft-id="d1"]') as HTMLElement;
    expect(relinked.textContent).toContain('Christmas earrings');
    expect(relinked.textContent).toContain('Instagram');
    expect(within(relinked).getByText('Re-links')).toBeTruthy();
    const unlinked = drafts.querySelector('[data-draft-id="d2"]') as HTMLElement;
    expect(unlinked.textContent).toContain('Untitled draft');
    expect(unlinked.textContent).toContain('Facebook');
    expect(unlinked.textContent).toContain('Dec 20, 2026');
    expect(within(unlinked).getByText('Stays unlinked')).toBeTruthy();
    expect(drafts.textContent).toContain('1 re-links on its own to another login on the brand.');
    expect(drafts.textContent).toContain('Relinking does not restart');
    expect(drafts.textContent).toContain('1 will have no account until you pick one.');
    expect(screen.getByText(/Another of your logins reaches the same accounts/)).toBeTruthy();
  });

  it('shows ten drafts and counts the rest', async () => {
    preview = {
      ...basePreview,
      affectedDrafts: Array.from({ length: 12 }, (_, i) =>
        draft({ id: `d${i}`, title: `Post ${i}` }),
      ),
    };
    await openDialog();

    const drafts = screen.getByTestId('affected-drafts');
    expect(drafts.querySelectorAll('[data-draft-id]')).toHaveLength(10);
    expect(drafts.textContent).toContain('…and 2 more');
  });

  it('shows no draft block for an older Backend that sends no drafts', async () => {
    await openDialog();
    expect(screen.queryByTestId('affected-drafts')).toBeNull();
    expect(screen.queryByText(/Another of your logins/)).toBeNull();
  });

  it('says how many drafts re-linked after the removal', async () => {
    result = { brandsRevoked: [], accountsRemoved: 3, postsDetached: 0, draftsRelinked: 4 };
    await openDialog();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Remove connection' }));
    });

    await waitFor(() => expect(showMock).toHaveBeenCalled());
    expect(disconnectMock).toHaveBeenCalledWith('login-old');
    expect(showMock.mock.calls[0]?.[0].description).toContain(
      '4 drafts re-linked to your other login.',
    );
  });
});
