// The language menu against the real uploader, in the real shell: a language change rebuilds the
// page, so it waits for files that are on their way, or failed and are kept for a retry.

import { afterEach, beforeEach, expect, mock, spyOn, test } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import * as horizonSession from '@/components/horizon/horizonSession';
import { ToastProvider } from '@/components/ui/ToastProvider';
import { render } from '@/i18n/__tests__/render';
import { createDefaultOnboardingState } from '@/lib/onboarding/state';
import * as supabase from '@/lib/supabase/client';
import * as realtime from '@/lib/supabase/realtime';

mock.module('posthog-js', () => ({ default: { capture() {} } }));
mock.module('next/font/local', () => ({
  default: () => ({ className: 'font', style: { fontFamily: 'font' } }),
}));
mock.module('next/navigation', () => ({
  useRouter: () => ({ push() {}, refresh() {}, replace() {}, prefetch() {}, back() {} }),
  usePathname: () => '/onboarding',
  useSearchParams: () => new URLSearchParams(),
  unstable_isUnrecognizedActionError: () => false,
}));
mock.module('@/i18n/actions', () => ({ setUiLocaleAction: async () => ({ success: true }) }));
mock.module('@/i18n/navigation', () => ({ useRouter: () => ({ refresh() {} }) }));
mock.module('./OnboardingBrandSwitcher', () => ({ OnboardingBrandSwitcher: () => null }));
mock.module('./screens/IntegrationsScreen', () => ({ IntegrationsScreen: () => null }));
mock.module('./screens/CatalogScreen', () => ({ CatalogScreen: () => null }));
mock.module('./screens/InvitesScreen', () => ({ InvitesScreen: () => null }));
mock.module('@/components/design-system/DesignSystemCard', () => ({
  DesignSystemCard: () => null,
}));
let settle: { done: () => void; fail: () => void };
mock.module('@/lib/documents/uploadBrandDocument', () => ({
  uploadBrandDocument: () =>
    new Promise((resolve, reject) => {
      settle = { done: () => resolve({}), fail: () => reject(new Error('offline')) };
    }),
}));
mock.module('@/lib/library/uploadMediaAsset', () => ({
  uploadMediaAsset: () =>
    new Promise((resolve, reject) => {
      settle = {
        done: () => resolve({ assetId: 'asset-1' }),
        fail: () => reject(new Error('offline')),
      };
    }),
}));
let driveBusy: (busy: boolean) => void = () => {};
const drive = await import('@/components/integrations/google-drive');
mock.module('@/components/integrations/google-drive', () => ({
  ...drive,
  GoogleDriveImportButton: ({ onBusyChange }: { onBusyChange?: (busy: boolean) => void }) => {
    if (onBusyChange) driveBusy = onBusyChange;
    return null;
  },
}));
const { OnboardingExperience } = await import('./OnboardingExperience');

beforeEach(() => {
  spyOn(horizonSession, 'openHorizonSession').mockReturnValue({ setActive() {}, dispose() {} });
  spyOn(realtime, 'subscribeToRowBroadcasts').mockReturnValue(() => {});
  const rows = Object.assign(Promise.resolve({ data: [], error: null }), {
    select: () => rows,
    eq: () => rows,
    order: () => rows,
  });
  spyOn(supabase, 'createSupabaseBrowserClient').mockReturnValue({
    auth: { getSession: async () => ({ data: { session: null } }) },
    schema: () => ({ from: () => rows }),
  } as unknown as ReturnType<typeof supabase.createSupabaseBrowserClient>);
  spyOn(globalThis, 'fetch').mockImplementation(
    (async () => new Response('null', { status: 404 })) as unknown as typeof fetch,
  );
});
afterEach(() => {
  cleanup();
  mock.restore();
});

const openMenu = () =>
  fireEvent.click(screen.getByRole('button', { name: 'Change language (EN)' }));
const REASON = /^Send or remove your files/;

/** A saved brand's workspace, with one file picked in its Files list and the menu open. */
async function upload(name = 'guide.pdf', type = 'application/pdf') {
  const base = createDefaultOnboardingState();
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <ToastProvider>
        <OnboardingExperience
          brandId="00000000-0000-4000-8000-0000000000b2"
          initialState={{ ...base, step: 5, brand: { ...base.brand, name: 'Café Luna' } }}
          accountId="user-1"
          accountEmail={null}
          planRequired={false}
          staff={false}
        />
      </ToastProvider>
    </QueryClientProvider>,
  );
  openMenu();
  expect(await screen.findByRole('radio', { name: 'Español' })).toBeTruthy();
  const inputs = Array.from(document.querySelectorAll<HTMLInputElement>('input[type="file"]'));
  await act(async () => {
    fireEvent.change(inputs.at(-1) as HTMLInputElement, {
      target: { files: [new File(['guide'], name, { type })] },
    });
  });
  expect(await screen.findByText(REASON)).toBeTruthy();
  expect(screen.queryByRole('radio')).toBeNull();
}

test('the language waits for an upload and is back when it is done', async () => {
  await upload();
  await act(async () => settle.done());
  expect(await screen.findByRole('radio', { name: 'Español' })).toBeTruthy();
});

test('a failed upload still holds its file, until it is discarded', async () => {
  await upload();
  await act(async () => settle.fail());
  const discard = await screen.findByRole('button', { name: 'Remove guide.pdf', hidden: true });
  expect(screen.queryByRole('radio')).toBeNull();
  fireEvent.click(discard);
  // Pressing outside the menu closed it.
  await waitFor(() => expect(screen.queryByText(REASON)).toBeNull());
  await waitFor(() => expect(screen.queryByRole('radio')).toBeNull());
  openMenu();
  await waitFor(() => expect(screen.getByRole('radio', { name: 'Español' })).toBeTruthy());
});

test('an image on its way to the Library, which has no row, counts too', async () => {
  await upload('photo.png', 'image/png');
  await act(async () => settle.done());
  expect(await screen.findByRole('radio', { name: 'Español' })).toBeTruthy();
});

test('the language waits for a Drive import', async () => {
  await upload();
  await act(async () => settle.done());
  expect(await screen.findByRole('radio', { name: 'Español' })).toBeTruthy();
  act(() => driveBusy(true));
  expect(await screen.findByText(REASON)).toBeTruthy();
  act(() => driveBusy(false));
  expect(await screen.findByRole('radio', { name: 'Español' })).toBeTruthy();
});
