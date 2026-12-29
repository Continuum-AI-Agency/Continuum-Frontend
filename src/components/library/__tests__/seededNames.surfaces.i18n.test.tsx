import { afterEach, describe, expect, mock, test } from 'bun:test';
import {
  type CustomField,
  DEFAULT_CUSTOM_FIELDS,
  libraryBrowseQuerySchema,
  type MediaCollection,
} from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { englishMessages } from '@/i18n/__tests__/render';
import { parseLibrarySection } from '@/lib/media/sections';
import libraryEs from '../../../../messages/library/es.json';
import libraryPt from '../../../../messages/library/pt-BR.json';

const BRAND_ID = '00000000-0000-4000-8000-000000000099';
const browseQuery = libraryBrowseQuerySchema.parse({ brandId: BRAND_ID });
const seededFields: CustomField[] = DEFAULT_CUSTOM_FIELDS.map((seed, index) => ({
  ...seed,
  id: `00000000-0000-4000-8000-00000000000${index}`,
  brandId: BRAND_ID,
  position: index,
  isDefault: true,
  createdAt: '2026-09-01T00:00:00.000Z',
  updatedAt: '2026-09-01T00:00:00.000Z',
}));

const router = {
  replace: () => undefined,
  push: () => undefined,
  prefetch: () => undefined,
  back: () => undefined,
  forward: () => undefined,
  refresh: () => undefined,
};
mock.module('next/navigation', () => ({
  usePathname: () => '/library',
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
  useRouter: () => router,
}));
const realSupabaseClient = { ...(await import('@/lib/supabase/client')) };
mock.module('@/lib/supabase/client', () => ({
  ...realSupabaseClient,
  createSupabaseBrowserClient: () => ({
    schema: () => ({ rpc: async () => ({ data: 'owner', error: null }) }),
  }),
}));
const realRealtime = { ...(await import('@/lib/supabase/realtime')) };
mock.module('@/lib/supabase/realtime', () => ({
  ...realRealtime,
  subscribeToRowBroadcasts: () => () => undefined,
}));
mock.module('../StorageQuotaMeter', () => ({ StorageQuotaMeter: () => null }));
const realCustomFields = { ...(await import('@/lib/library/customFields')) };
mock.module('@/lib/library/customFields', () => ({
  ...realCustomFields,
  listCustomFields: async () => seededFields,
  listAssetFieldValues: async () => [
    { fieldId: seededFields[1].id, value: 'unlimited', updatedAt: '2026-09-01T00:00:00.000Z' },
  ],
}));

const { LibraryBoardView } = await import('../board/LibraryBoardView');
const { AssetFieldsPanel } = await import('../fields/AssetFieldsPanel');
const { LibraryBulkToolbar } = await import('../LibraryBulkToolbar');
const { LibrarySidebar } = await import('../LibrarySidebar');

const realFetch = globalThis.fetch;
afterEach(() => {
  cleanup();
  globalThis.fetch = realFetch;
});

type Locale = 'en' | 'es' | 'pt-BR';
const LIBRARY = { en: englishMessages.library, es: libraryEs, 'pt-BR': libraryPt } as const;
const COPY = {
  en: {
    views: ['Needs my review', 'Assigned to me', 'Approved', 'Forge renders'],
    fields: ['Rating', 'Usage rights', 'Rights expiry'],
    unlimited: 'Unlimited',
  },
  es: {
    views: ['Necesita mi revisión', 'Asignado a mí', 'Aprobado', 'Renderizados de Forge'],
    fields: ['Calificación', 'Derechos de uso', 'Vencimiento de derechos'],
    unlimited: 'Ilimitado',
  },
  'pt-BR': {
    views: ['Precisa da minha revisão', 'Atribuído a mim', 'Aprovado', 'Renderizações do Forge'],
    fields: ['Avaliação', 'Direitos de uso', 'Vencimento dos direitos'],
    unlimited: 'Ilimitado',
  },
} as const satisfies Record<Locale, unknown>;

const collection = (index: number, overrides: Partial<MediaCollection>) =>
  ({
    id: `00000000-0000-4000-8000-0000000001${index}0`,
    brandId: BRAND_ID,
    name: 'Approved',
    kind: 'manual',
    parentId: null,
    systemKey: null,
    visibility: 'brand',
    access: 'open',
    ...overrides,
  }) as unknown as MediaCollection;
const collections = [
  collection(1, { name: 'Needs my review', kind: 'smart', systemKey: 'view_needs_my_review' }),
  collection(2, { name: 'Assigned to me', kind: 'smart', systemKey: 'view_assigned_to_me' }),
  collection(3, { name: 'Approved', kind: 'smart', systemKey: 'view_approved' }),
  collection(4, { name: 'Forge renders', kind: 'smart', systemKey: 'view_forge_renders' }),
  // A person's own collection, spelled like a seeded view.
  collection(5, { name: 'Assigned to me' }),
];

async function show(locale: Locale, ui: ReactNode) {
  globalThis.fetch = mock(async () =>
    Response.json({ items: [], members: [] }),
  ) as unknown as typeof fetch;
  await act(async () => {
    render(
      <NextIntlClientProvider
        locale={locale}
        timeZone="UTC"
        messages={{ ...englishMessages, library: LIBRARY[locale] }}
        onError={(error) => {
          throw error;
        }}
      >
        <QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>
      </NextIntlClientProvider>,
    );
  });
}

const noop = () => undefined;

for (const locale of ['en', 'es', 'pt-BR'] as const) {
  const copy = COPY[locale];
  const text = LIBRARY[locale];

  describe(`seeded names in ${locale}`, () => {
    test('the sidebar lists the views translated and a typed collection as typed', async () => {
      await show(
        locale,
        <LibrarySidebar
          brandId={BRAND_ID}
          collections={collections}
          savedViews={[]}
          currentQuery={browseQuery}
          onSelectSavedView={noop}
          selectedCollectionId={null}
          onSelectCollection={noop}
          selectedMediaType="all"
          selectedSort={browseQuery.sort}
          selectedReviewStatuses={[]}
          selectedTemplateOnly={false}
          section={parseLibrarySection(null)}
          onSelectDestination={noop}
        />,
      );
      for (const name of copy.views) screen.getAllByRole('button', { name });
      screen.getAllByRole('button', { name: 'Assigned to me' });
    });

    test('bulk edit lists the fields', async () => {
      await show(
        locale,
        <LibraryBulkToolbar
          brandId={BRAND_ID}
          assetIds={['00000000-0000-4000-8000-000000000201']}
          collections={collections}
          projects={[]}
          customFields={seededFields}
          currentCollectionId={null}
          onClear={noop}
          onCompleted={noop}
        />,
      );
      await act(async () => {
        fireEvent.click(screen.getByRole('combobox', { name: text.custom_field_6163a41c }));
      });
      for (const name of copy.fields) screen.getByRole('option', { name });
    });

    test('asset details name each field and its value', async () => {
      await show(
        locale,
        <AssetFieldsPanel brandId={BRAND_ID} assetId="00000000-0000-4000-8000-000000000201" />,
      );
      for (const name of copy.fields) expect(screen.getAllByText(name).length).toBeGreaterThan(0);
      expect(screen.getByRole('combobox', { name: copy.fields[1] }).textContent).toContain(
        copy.unlimited,
      );
    });

    test('the board groups by a field and names its lanes', async () => {
      await show(
        locale,
        <LibraryBoardView
          brandId={BRAND_ID}
          filters={{ source: null, kind: null, tags: [], collectionId: null, fieldFilters: [] }}
          customFields={seededFields}
          assetsOverride={[]}
          onOpenDetail={noop}
          groupBy={seededFields[1].id}
          onGroupByChange={noop}
        />,
      );
      screen.getByText(copy.fields[1]);
      screen.getByText(copy.unlimited);
    });
  });
}
