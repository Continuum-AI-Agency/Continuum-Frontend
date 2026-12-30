import { afterEach, expect, mock, test } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';
import { starterReferencesQueryKey } from '@/lib/onboarding/starterDirection';

mock.module('@/components/onboarding/providers/OnboardingContext', () => ({
  useOnboarding: () => ({ brandId: 'brand', state: { documents: [], invites: [] } }),
}));
mock.module('@/hooks/useBrandAssignedAccountIds', () => ({
  useBrandAssignedAccountIds: () => ({ assignedIds: [], isLoading: false }),
}));
mock.module('./DocumentsScreen', () => ({ DocumentsScreen: () => null }));
mock.module('./InvitesScreen', () => ({ InvitesScreen: () => null }));
mock.module('./IntegrationsScreen', () => ({ IntegrationsScreen: () => null }));
mock.module('./CatalogScreen', () => ({
  CatalogScreen: ({ onBusyChange }: { onBusyChange: (busy: boolean) => void }) => (
    <>
      <button type="button" onClick={() => onBusyChange(true)}>
        Upload
      </button>
      <button type="button" onClick={() => onBusyChange(false)}>
        Finish
      </button>
    </>
  ),
}));
const { BrandMaterials } = await import('./BrandMaterials');

afterEach(cleanup);

test('finishing a file transfer or closing after a product upload refreshes only this brand’s photo choices', async () => {
  const client = new QueryClient();
  const key = starterReferencesQueryKey('brand');
  const other = starterReferencesQueryKey('other');
  client.setQueryData(key, []);
  client.setQueryData(other, []);
  const view = (uploading: boolean) => (
    <QueryClientProvider client={client}>
      <BrandMaterials
        uploading={uploading}
        initialFiles={[]}
        onInitialFilesTaken={() => {}}
        onDesignSystemBusyChange={() => {}}
        onWorkBusyChange={() => {}}
        offerTeam={false}
      />
    </QueryClientProvider>
  );
  const { rerender } = render(view(false));
  rerender(view(true));
  expect(screen.getByText('Uploading…')).toBeTruthy();
  expect(client.getQueryState(key)?.isInvalidated).toBe(false);
  rerender(view(false));
  expect(client.getQueryState(key)?.isInvalidated).toBe(true);
  expect(client.getQueryState(other)?.isInvalidated).toBe(false);
  client.setQueryData(key, []);
  fireEvent.click(screen.getByRole('button', { name: /Products/ }));
  const panel = within(await screen.findByRole('region', { name: 'Products' }));
  const close = screen.getByRole('button', { name: /Products/ });
  fireEvent.click(panel.getByText('Upload'));
  fireEvent.click(close);
  expect(client.getQueryState(key)?.isInvalidated).toBe(false);
  fireEvent.click(panel.getByText('Finish'));
  fireEvent.click(close);
  expect(client.getQueryState(key)?.isInvalidated).toBe(true);
  expect(client.getQueryState(other)?.isInvalidated).toBe(false);
});
