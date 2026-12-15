import { beforeEach, describe, expect, mock, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';

const getLocale = mock(async () => 'es');
mock.module('next-intl', () => ({
  useLocale: () => {
    throw new Error('A locale hook cannot suspend inside an async component');
  },
}));
mock.module('next-intl/server', () => ({
  getLocale,
  getTranslations: async () => (key: string, values?: Record<string, unknown>) =>
    values ? `${key}${JSON.stringify(values)}` : key,
}));

type RestoreProps = { guidelineId: string; version: number; currentVersion: number };
const restoreButtons: RestoreProps[] = [];
mock.module('./RegenerateGuidelineButton', () => ({
  RegenerateGuidelineButton: () => null,
  RestoreGuidelineVersionButton: (props: RestoreProps) => {
    restoreButtons.push(props);
    return null;
  },
}));

// Each query resolves to what the table holds; the filters a query applied are recorded.
type QueryLog = { table: string; filters: Array<[string, ...unknown[]]> };
let queries: QueryLog[] = [];
let tables: Record<string, { single?: unknown; list?: unknown[]; count?: number }> = {};

mock.module('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    schema: () => ({
      from: (table: string) => {
        const log: QueryLog = { table, filters: [] };
        queries.push(log);
        const filtered = () =>
          log.filters.some(
            ([name, column, value]) => name === 'eq' && column === 'status' && value === 'archived',
          );
        const query = {
          select: () => query,
          order: () => query,
          limit: () => query,
          eq: (...args: unknown[]) => (log.filters.push(['eq', ...args]), query),
          neq: (...args: unknown[]) => (log.filters.push(['neq', ...args]), query),
          is: (...args: unknown[]) => (log.filters.push(['is', ...args]), query),
          not: (...args: unknown[]) => (log.filters.push(['not', ...args]), query),
          maybeSingle: async () => ({ data: tables[table]?.single ?? null, error: null }),
          then: (resolve: (value: unknown) => unknown) =>
            resolve({
              data: filtered() ? (tables[`${table}:archived`]?.list ?? []) : [],
              count: tables[table]?.count ?? 0,
              error: null,
            }),
        };
        return query;
      },
    }),
  }),
}));

const { BrandGuidelineSection } = await import('./BrandGuidelineSection');

const CURRENT = {
  id: '33333333-3333-4333-8333-333333333333',
  purpose: 'general',
  notes: 'Notes',
  status: 'draft',
  version: 3,
  colors: { primary: { hex: '#f8d10a' } },
  logo: {},
  typography: { heading: 'Montserrat' },
  stationery: {},
  style_design: {},
  verbal_identity: {},
  sources: {
    brand_md: {
      used: true,
      origin: 'edited',
      colors: ['#f8d10a', '#002731'],
      fonts: ['Montserrat'],
    },
    brand_report: { used: true },
    documents: { count: 2, names: ['a.pdf', 'b.pdf'] },
    onboarding: { used: false },
    restored_from: null,
  },
  created_at: '2026-12-12T10:00:00Z',
  updated_at: '2026-12-12T10:00:00Z',
};

beforeEach(() => {
  queries = [];
  restoreButtons.length = 0;
  tables = {};
  getLocale.mockClear();
});

describe('BrandGuidelineSection', () => {
  test('awaits locale configuration instead of calling a hook', async () => {
    const section = await BrandGuidelineSection({ brandId: 'brand-1' });
    expect(section).toBeTruthy();
    expect(getLocale).toHaveBeenCalledTimes(1);
  });

  test('says what the current guideline was built from, brand.md first', async () => {
    tables.brand_guidelines = { single: CURRENT };
    const html = renderToStaticMarkup(await BrandGuidelineSection({ brandId: 'brand-1' }));
    expect(html).toContain('guidelineBuiltFrom');
    const line = html.slice(html.indexOf('data-testid="guideline-sources"'));
    expect(line).toContain('guidelineSourceBrandMdEdited');
    expect(line).toContain('#f8d10a, #002731, Montserrat');
    expect(line).toContain('guidelineSourceDocuments{&quot;count&quot;:2}');
    expect(line.indexOf('guidelineSourceBrandMdEdited')).toBeLessThan(
      line.indexOf('guidelineSourceReport'),
    );
    expect(line).not.toContain('guidelineSourceOnboarding');
  });

  test('a version written before sources were recorded says so instead of guessing', async () => {
    tables.brand_guidelines = { single: { ...CURRENT, sources: null } };
    const html = renderToStaticMarkup(await BrandGuidelineSection({ brandId: 'brand-1' }));
    expect(html).toContain('guidelineSourcesUnknown');
  });

  test('lists archived versions with a restore control each', async () => {
    tables.brand_guidelines = { single: CURRENT };
    tables['brand_guidelines:archived'] = {
      list: [
        {
          id: '22222222-2222-4222-8222-222222222222',
          version: 2,
          colors: { primary: { hex: '#5A1A2B' } },
          sources: null,
          created_at: '2026-12-10T10:00:00Z',
        },
      ],
    };
    const html = renderToStaticMarkup(await BrandGuidelineSection({ brandId: 'brand-1' }));
    expect(html).toContain('guidelineVersionsTitle');
    expect(html).toContain('title="#5a1a2b"');
    expect(restoreButtons).toEqual([
      expect.objectContaining({
        guidelineId: '22222222-2222-4222-8222-222222222222',
        version: 2,
        currentVersion: 3,
      }),
    ]);
  });

  test('blocks regeneration only on curated documents still processing, like the generator', async () => {
    await BrandGuidelineSection({ brandId: 'brand-1' });
    const docs = queries.find((query) => query.table === 'brand_documents');
    expect(docs?.filters).toEqual([
      ['eq', 'brand_id', 'brand-1'],
      ['eq', 'retention', 'permanent'],
      ['is', 'archived_at', null],
      ['not', 'progress_step', 'in', '("ready","error")'],
    ]);
  });
});
