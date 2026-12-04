import { describe, expect, it } from 'bun:test';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase/types';
import { readBrandBook } from './readBrandBook';

type Row = { status: string | null; assembled: unknown; refreshed_at: string | null } | null;

function clientReturning(result: { data: Row; error: unknown }, seen: string[] = []) {
  const builder = {
    select: (columns: string) => {
      seen.push(`select:${columns}`);
      return builder;
    },
    eq: (column: string, value: string) => {
      seen.push(`eq:${column}=${value}`);
      return builder;
    },
    maybeSingle: async () => result,
  };
  return {
    schema: (name: string) => {
      seen.push(`schema:${name}`);
      return { from: (table: string) => (seen.push(`from:${table}`), builder) };
    },
  } as unknown as SupabaseClient<Database>;
}

describe('readBrandBook', () => {
  it('reads one brand_book row by brand under the caller', async () => {
    const seen: string[] = [];
    await readBrandBook(clientReturning({ data: null, error: null }, seen), 'brand-1');
    expect(seen).toEqual([
      'schema:brand_profiles',
      'from:brand_book',
      'select:status, assembled, refreshed_at',
      'eq:brand_id=brand-1',
    ]);
  });

  it('returns an empty, not-present book when there is no row (not built, or RLS denied)', async () => {
    const book = await readBrandBook(clientReturning({ data: null, error: null }), 'brand-1');
    expect(book).toMatchObject({
      brand_id: 'brand-1',
      status: 'assembling',
      present: false,
      assembled: null,
      composite: null,
      brand_md: null,
      brand_md_is_edited: false,
      documents: [],
    });
  });

  it('hydrates the back-compat fields from assembled.report on a ready book', async () => {
    const assembled = {
      documents: [],
      report: { brand_md: '# Brand', brand_md_is_edited: true },
    };
    const book = await readBrandBook(
      clientReturning({
        data: { status: 'ready', assembled, refreshed_at: '2026-12-01T00:00:00Z' },
        error: null,
      }),
      'brand-1',
    );
    expect(book).toMatchObject({
      status: 'ready',
      present: true,
      refreshed_at: '2026-12-01T00:00:00Z',
      brand_md: '# Brand',
      brand_md_is_edited: true,
      documents: [],
    });
  });

  it('is present only when the status is ready', async () => {
    const book = await readBrandBook(
      clientReturning({
        data: { status: 'assembling', assembled: {}, refreshed_at: null },
        error: null,
      }),
      'brand-1',
    );
    expect(book?.present).toBe(false);
  });

  it('returns null on a read error', async () => {
    const book = await readBrandBook(
      clientReturning({ data: null, error: { message: 'boom' } }),
      'brand-1',
    );
    expect(book).toBeNull();
  });
});
