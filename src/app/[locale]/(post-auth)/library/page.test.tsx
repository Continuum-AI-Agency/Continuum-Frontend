/**
 * /library degrades per read instead of failing whole. The page is an async server function, so
 * the async content under its Suspense boundary is called directly with its seams replaced.
 * `mock.module` is not hoisted, so the page is imported dynamically after the seams register.
 */
import { beforeEach, describe, expect, it, mock } from 'bun:test';
import type { ReactElement } from 'react';

const BRAND_ID = '0f3a3d1e-6b7e-4f52-9e0a-2c9a1d5b7f11';
const logged: Array<{ message: string; context: Record<string, unknown> }> = [];
let savedViews: () => Promise<unknown[]> = async () => [];
let browsePage: () => Promise<unknown> = async () => ({ items: [], nextCursor: null });

mock.module('@/lib/brands/active-brand-context', () => ({
  getActiveBrandContext: async () => ({
    activeBrandId: BRAND_ID,
    permissions: [],
    brandSummaries: [],
    brandAccess: { billingLive: false, products: [], entitlements: null, legacyTier: 0 },
  }),
}));
mock.module('@/lib/supabase/server', () => ({ createSupabaseServerClient: async () => ({}) }));
mock.module('@/lib/media/browse.server.ts', () => ({ fetchLibraryBrowsePage: () => browsePage() }));
mock.module('@/lib/media/fetchers.server.ts', () => ({
  fetchMediaAssets: async () => [],
  fetchMediaCollections: async () => [],
}));
mock.module('@/lib/media/saved-views.server.ts', () => ({
  fetchLibrarySavedViews: () => savedViews(),
}));
mock.module('@/lib/ai-studio/brandStyle.server.ts', () => ({ fetchBrandStyle: async () => null }));
mock.module('@/components/library/views/viewPreferences', () => ({
  readLibraryViewPreferences: async () => ({}),
}));
mock.module('@/components/library/LibraryViewer', () => ({ LibraryViewer: () => null }));
mock.module('@/lib/observability/logger', () => ({
  log: {
    error: (message: string, _error: unknown, context: Record<string, unknown>) =>
      logged.push({ message, context }),
  },
}));

const LibraryPage = (await import('./page')).default;

/** The async LibraryContent element under the page's Suspense boundary, rendered one level. */
async function renderContent(): Promise<ReactElement<Record<string, unknown>>> {
  const page = (await LibraryPage({ searchParams: Promise.resolve({}) })) as ReactElement<{
    children: ReactElement<{ children: ReactElement }>;
  }>;
  const content = page.props.children.props.children as ReactElement<object> & {
    type: (props: object) => Promise<ReactElement<Record<string, unknown>>>;
  };
  return content.type(content.props);
}

describe('/library', () => {
  beforeEach(() => {
    logged.length = 0;
    savedViews = async () => [];
    browsePage = async () => ({ items: [], nextCursor: null });
  });

  it('renders the grid with no saved views when that read fails, and logs it with context', async () => {
    savedViews = async () => {
      throw Object.assign(new Error('Library saved views failed'), { cause: { code: '42501' } });
    };

    const viewer = await renderContent();

    expect(viewer.props.initialSavedViews).toEqual([]);
    expect(logged).toEqual([
      {
        message: 'upstream fetch failed',
        context: {
          'http.route': '/library',
          'brand.id': BRAND_ID,
          upstream: 'library_saved_views',
          'upstream.status': '42501',
        },
      },
    ]);
  });

  it('logs a failed browse read with its context, then lets the error boundary take it', async () => {
    browsePage = async () => {
      throw new Error('Library browse failed');
    };

    await expect(renderContent()).rejects.toThrow('Library browse failed');
    expect(logged.map((entry) => entry.context.upstream)).toEqual(['library_browse']);
  });
});
