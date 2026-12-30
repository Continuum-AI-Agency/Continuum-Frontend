import { afterEach, describe, expect, mock, test } from 'bun:test';
import {
  type CustomField,
  type CustomFieldOptions,
  DEFAULT_CUSTOM_FIELDS,
  type MediaCollection,
} from '@continuum/contracts';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createTranslator, NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { englishMessages } from '@/i18n/__tests__/render';
import { collectionToSuggestion } from '@/lib/agent/media-mentions';
import { structuredFilterChips } from '@/lib/media/filters';
import libraryEs from '../../../../messages/library/es.json';
import libraryPt from '../../../../messages/library/pt-BR.json';

mock.module('next/navigation', () => ({
  usePathname: () => '/library',
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
  useRouter: () => ({
    replace: () => undefined,
    push: () => undefined,
    prefetch: () => undefined,
    back: () => undefined,
    forward: () => undefined,
    refresh: () => undefined,
  }),
}));

// The filter bar asks the member's role; this one has none to report.
const realSupabaseClient = { ...(await import('@/lib/supabase/client')) };
mock.module('@/lib/supabase/client', () => ({
  ...realSupabaseClient,
  createSupabaseBrowserClient: () => ({
    schema: () => ({ rpc: async () => ({ data: null, error: null }) }),
  }),
}));

// Only the write is replaced; every other export stays the real module.
const written: { name?: string; options?: CustomFieldOptions }[] = [];
const realCustomFields = { ...(await import('@/lib/library/customFields')) };
mock.module('@/lib/library/customFields', () => ({
  ...realCustomFields,
  updateCustomField: async (patch: { name?: string; options?: CustomFieldOptions }) => {
    written.push(patch);
  },
}));

const { buildBoardLanes } = await import('../board/boardGrouping');
const { CustomFieldManagerDialog } = await import('../fields/CustomFieldManagerDialog');
const { FieldFilterChips } = await import('../fields/FieldFilterChips');
const { SortByFieldPicker } = await import('../fields/SortByFieldPicker');
const { LibraryFilterBar } = await import('../LibraryFilterBar');
const { interpretedFilterChips } = await import('../MediaSearchBar');
const { CardOptionsMenu } = await import('../views/CardOptionsMenu');
const { LibraryBreadcrumbs } = await import('../views/LibraryBreadcrumbs');
const { displayCustomField } = await import('@/lib/library/seededLabels');

afterEach(() => {
  cleanup();
  written.length = 0;
});

type Locale = 'en' | 'es' | 'pt-BR';
const LIBRARY = { en: englishMessages.library, es: libraryEs, 'pt-BR': libraryPt } as const;
const COPY = {
  en: {
    rating: 'Rating',
    usage: 'Usage rights',
    expiry: 'Rights expiry',
    unlimited: 'Unlimited',
    needsReview: 'Needs my review',
    filter: 'Filter',
    document: 'Document',
  },
  es: {
    rating: 'Calificación',
    usage: 'Derechos de uso',
    expiry: 'Vencimiento de derechos',
    unlimited: 'Ilimitado',
    needsReview: 'Necesita mi revisión',
    filter: LIBRARY.es.filter_638e249f,
    document: 'Documento',
  },
  'pt-BR': {
    rating: 'Avaliação',
    usage: 'Direitos de uso',
    expiry: 'Vencimento dos direitos',
    unlimited: 'Ilimitado',
    needsReview: 'Precisa da minha revisão',
    filter: LIBRARY['pt-BR'].filter_638e249f,
    document: 'Documento',
  },
} as const satisfies Record<Locale, Record<string, string>>;

const BRAND_ID = '00000000-0000-4000-8000-000000000099';
const seededFields: CustomField[] = DEFAULT_CUSTOM_FIELDS.map((seed, index) => ({
  ...seed,
  id: `00000000-0000-4000-8000-00000000000${index}`,
  brandId: BRAND_ID,
  position: index,
  isDefault: true,
  createdAt: '2026-09-01T00:00:00.000Z',
  updatedAt: '2026-09-01T00:00:00.000Z',
}));
const personField: CustomField = {
  ...seededFields[1],
  id: '00000000-0000-4000-8000-000000000008',
  name: 'Usage rights',
  isDefault: false,
};
const needsMyReview = {
  id: '00000000-0000-4000-8000-000000000050',
  brandId: BRAND_ID,
  name: 'Needs my review',
  kind: 'smart',
  parentId: null,
  systemKey: 'view_needs_my_review',
} as unknown as MediaCollection;

const translator = (locale: Locale) =>
  createTranslator({ locale, messages: { library: LIBRARY[locale] }, namespace: 'library' });

function show(locale: Locale, ui: ReactNode) {
  return render(
    <NextIntlClientProvider
      locale={locale}
      timeZone="UTC"
      messages={{ ...englishMessages, library: LIBRARY[locale] }}
      onError={(error) => {
        throw error;
      }}
    >
      {ui}
    </NextIntlClientProvider>,
  );
}

const noop = () => undefined;

for (const locale of ['en', 'es', 'pt-BR'] as const) {
  const copy = COPY[locale];

  describe(`seeded names on Library surfaces in ${locale}`, () => {
    test('filter chips and their options', () => {
      show(locale, <FieldFilterChips fields={seededFields} filters={[]} onChange={noop} />);
      screen.getByRole('button', { name: copy.rating });
      screen.getByRole('button', { name: copy.expiry });
      fireEvent.click(screen.getByRole('button', { name: copy.usage }));
      screen.getByRole('menuitemcheckbox', { name: copy.unlimited });
    });

    test('an active filter names its option', () => {
      show(
        locale,
        <FieldFilterChips
          fields={seededFields}
          filters={[{ fieldId: seededFields[1].id, operator: 'any_of', values: ['unlimited'] }]}
          onChange={noop}
        />,
      );
      screen.getByRole('button', { name: new RegExp(`${copy.usage}.*${copy.unlimited}`) });
    });

    test('the sort picker and the card options', () => {
      show(locale, <SortByFieldPicker fields={seededFields} />);
      fireEvent.click(screen.getByRole('button'));
      for (const name of [copy.rating, copy.usage, copy.expiry]) screen.getByText(name);
      cleanup();
      show(
        locale,
        <CardOptionsMenu
          card={{ fields: ['title'] }}
          customFields={seededFields}
          onChange={noop}
        />,
      );
      fireEvent.click(screen.getByTestId('library-card-options'));
      for (const name of [copy.usage, copy.expiry]) screen.getByText(name);
    });

    test('the breadcrumb of a seeded view, and an @-mention folder', () => {
      show(
        locale,
        <LibraryBreadcrumbs
          collections={[needsMyReview]}
          collectionId={needsMyReview.id}
          onSelectCollection={noop}
          drop={{ overCollectionId: null, onDragOver: noop, onDragLeave: noop, onDrop: noop }}
        />,
      );
      expect(screen.getByTestId('library-breadcrumb').textContent).toBe(copy.needsReview);
      expect(collectionToSuggestion(needsMyReview, 'organic', translator(locale)).label).toBe(
        copy.needsReview,
      );
    });

    test('board lanes', () => {
      const field = displayCustomField(seededFields[1], translator(locale));
      const lanes = buildBoardLanes({
        grouping: { kind: 'custom_field', field },
        assets: [],
        ui: { t: translator(locale), locale },
      });
      expect(lanes.map((lane) => lane.label)).toContain(copy.unlimited);
    });

    test('the Rating filter still finds its field, and format groups are searchable', () => {
      const onStructuredFiltersChange = mock(noop);
      show(
        locale,
        <LibraryFilterBar
          source="all"
          kind="all"
          onSourceChange={noop}
          onKindChange={noop}
          mediaType="all"
          onMediaTypeChange={noop}
          createdWith={[]}
          onCreatedWithChange={noop}
          customFields={seededFields}
          structuredFilters={{}}
          onStructuredFiltersChange={onStructuredFiltersChange}
        />,
      );
      fireEvent.click(screen.getByRole('button', { name: copy.filter }));
      fireEvent.click(screen.getByText('★ 4+'));
      expect(onStructuredFiltersChange).toHaveBeenCalledWith({
        fieldRanges: [{ fieldId: seededFields[0].id, min: 4 }],
      });
      fireEvent.change(screen.getByLabelText(LIBRARY[locale].search_library_filters_4fdb7d91), {
        target: { value: copy.document },
      });
      screen.getByRole('button', { name: copy.document });
    });

    test('the manager shows translated names and writes nothing back until one is edited', async () => {
      show(
        locale,
        <CustomFieldManagerDialog
          brandId={BRAND_ID}
          open
          onOpenChange={noop}
          fields={[seededFields[1]]}
          onChanged={noop}
        />,
      );
      const name = screen.getByDisplayValue(copy.usage);
      const option = screen.getByDisplayValue(copy.unlimited);
      await act(async () => {
        fireEvent.blur(name);
        fireEvent.blur(option);
      });
      expect(written).toEqual([]);

      await act(async () => {
        fireEvent.change(option, { target: { value: 'Anywhere' } });
        fireEvent.blur(option);
      });
      expect(written).toHaveLength(1);
      expect(written[0].options).toEqual([
        { id: 'unlimited', label: 'Anywhere' },
        ...DEFAULT_CUSTOM_FIELDS[1].options.slice(1),
      ]);
    });
  });
}

describe('names a person typed on Library surfaces', () => {
  test('a field with a seeded name but no seed mark is not translated', () => {
    show('es', <FieldFilterChips fields={[personField]} filters={[]} onChange={noop} />);
    fireEvent.click(screen.getByRole('button', { name: 'Usage rights' }));
    screen.getByRole('menuitemcheckbox', { name: 'Unlimited' });
  });
});

describe('filter chips in the viewer language', () => {
  // A chip names the day where the viewer is, so the fixture is a local day too.
  const SEPTEMBER_FIRST = new Date(2026, 8, 1, 12).toISOString();
  const structured = {
    families: ['document' as const],
    ranges: { pageCount: { min: 2 }, createdAt: { after: SEPTEMBER_FIRST } },
    technical: { hasAlpha: true, hasLocation: false },
  };

  test('structured filters', () => {
    const labels = (locale: Locale) =>
      structuredFilterChips(structured, seededFields, {
        locale,
        translate: translator(locale),
      }).map((chip) => chip.label);
    expect(labels('es')).toEqual([
      'Documento',
      '≥ 2 páginas',
      'Agregado desde el 1 sept',
      'Con transparencia',
      'Sin ubicación',
    ]);
    expect(labels('pt-BR')).toEqual([
      'Documento',
      '≥ 2 páginas',
      'Adicionado desde 1 de set.',
      'Com transparência',
      'Sem localização',
    ]);
    expect(labels('en')).toEqual(
      structuredFilterChips(structured, seededFields).map((chip) => chip.label),
    );
  });

  test('filters read out of a typed search', () => {
    const chips = interpretedFilterChips(
      { kind: 'video', tags: ['verano'], reviewStatus: 'in_review', source: 'upload' },
      [],
      'es',
      translator('es'),
    );
    expect(chips.map((chip) => chip.label)).toEqual([
      LIBRARY.es.videos_c9a96394,
      'Con etiqueta verano',
      LIBRARY.es.sourceUpload,
      LIBRARY.es.reviewStatusInReview,
    ]);
  });
});
