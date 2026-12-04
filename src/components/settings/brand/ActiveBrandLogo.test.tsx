import { afterEach, describe, expect, mock, test } from 'bun:test';
import type { BrandBookResponse } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, screen, waitFor } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';

// Settings › Brand Intelligence shows the logo generation reads: the brand tokens' storage_path,
// which the Backend's one logo writer keeps in step with brand_profiles.logo_path.

const createSignedAssetUrl = mock(async (path: string) => `https://signed.test/${path}`);
mock.module('@/lib/creative-assets/storageClient', () => ({ createSignedAssetUrl }));

const { ActiveBrandLogo } = await import('./ActiveBrandLogo');

const bookWithLogo = (storagePath: string | null) =>
  ({
    present: true,
    brand_tokens: {
      schema_version: 1,
      logo: storagePath ? { storage_path: storagePath, treatment_default: 'logo' } : null,
    },
  }) as unknown as BrandBookResponse;

function renderLogo(brandBook: BrandBookResponse | null) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <ActiveBrandLogo brandBook={brandBook} />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  createSignedAssetUrl.mockClear();
});

describe('ActiveBrandLogo', () => {
  test('signs and shows the storage path generation reads', async () => {
    renderLogo(bookWithLogo('brand-1/branding/logo-abc.png'));

    const img = await screen.findByRole('img', { name: 'Brand logo' });
    expect(img.getAttribute('src')).toBe('https://signed.test/brand-1/branding/logo-abc.png');
    expect(createSignedAssetUrl).toHaveBeenCalledWith('brand-1/branding/logo-abc.png', 3600);
    expect(screen.getByText('The logo generation uses for this brand.')).toBeTruthy();
  });

  test("shows a scraped website logo URL as-is, since storage cannot sign it", async () => {
    renderLogo(bookWithLogo('https://acme.test/logo.svg'));

    const img = await screen.findByRole('img', { name: 'Brand logo' });
    expect(img.getAttribute('src')).toBe('https://acme.test/logo.svg');
    expect(createSignedAssetUrl).not.toHaveBeenCalled();
  });

  test('says so when the brand has no logo', async () => {
    renderLogo(bookWithLogo(null));

    expect(
      screen.getByText(
        'No logo is set, so generation uses none. Upload one in General or set one from the Library.',
      ),
    ).toBeTruthy();
    expect(screen.queryByRole('img')).toBeNull();
    await waitFor(() => expect(createSignedAssetUrl).not.toHaveBeenCalled());
  });

  test('renders nothing before the brand has a Brand Book', () => {
    const { container } = renderLogo(null);
    expect(container.textContent).toBe('');
  });
});
