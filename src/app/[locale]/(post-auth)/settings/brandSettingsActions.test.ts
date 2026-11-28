import { beforeEach, describe, expect, it, mock } from 'bun:test';

const writes: Array<Record<string, unknown>> = [];
let matchedRow: { id: string } | null = { id: 'brand-1' };

mock.module('next/cache', () => ({ revalidatePath: () => undefined, updateTag: () => undefined }));
mock.module('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    schema: () => ({
      from: () => ({
        update: (payload: Record<string, unknown>) => {
          writes.push(payload);
          const query = {
            eq: () => query,
            select: () => query,
            maybeSingle: async () => ({ data: matchedRow, error: null }),
          };
          return query;
        },
      }),
    }),
  }),
}));

const { updateBrandContentLanguageAction, updateBrandTimezoneAction } = await import('./actions');

describe('brand settings actions', () => {
  beforeEach(() => {
    writes.length = 0;
    matchedRow = { id: 'brand-1' };
  });

  it('stores a chosen zone as given', async () => {
    await expect(updateBrandTimezoneAction('brand-1', 'America/Bogota')).resolves.toEqual({
      ok: true,
    });
    expect(writes).toEqual([{ timezone: 'America/Bogota' }]);
  });

  // 'UTC' is the column default the Backend fills from the next chat's browser zone.
  it('stores a deliberate UTC as Etc/UTC so chat learning never overwrites it', async () => {
    await updateBrandTimezoneAction('brand-1', 'UTC');
    expect(writes).toEqual([{ timezone: 'Etc/UTC' }]);
  });

  it('refuses an unknown zone without writing', async () => {
    await expect(updateBrandTimezoneAction('brand-1', 'America/Cali')).resolves.toEqual({
      ok: false,
      reason: 'unknown_timezone',
    });
    expect(writes).toEqual([]);
  });

  // A thrown message would not survive: production replaces a Server Action's error text.
  it('reports a write RLS matched to no row as not allowed, never as saved', async () => {
    matchedRow = null;
    await expect(
      updateBrandContentLanguageAction('brand-1', 'Español (Colombia)'),
    ).resolves.toEqual({ ok: false, reason: 'not_allowed' });
    await expect(updateBrandTimezoneAction('brand-1', 'America/Bogota')).resolves.toEqual({
      ok: false,
      reason: 'not_allowed',
    });
  });

  it('keeps a language name with its nuance and refuses anything that is not one', async () => {
    await expect(
      updateBrandContentLanguageAction('brand-1', 'Spanish (Argentina, voseo)'),
    ).resolves.toEqual({ ok: true });
    await expect(updateBrandContentLanguageAction('brand-1', '')).resolves.toEqual({ ok: true });
    expect(writes).toEqual([
      { content_language: 'Spanish (Argentina, voseo)' },
      { content_language: null },
    ]);
    for (const junk of ['123', '<b>es</b>', 'Spanish 2024', 'x']) {
      await expect(updateBrandContentLanguageAction('brand-1', junk)).resolves.toEqual({
        ok: false,
        reason: 'invalid_language',
      });
    }
    expect(writes).toHaveLength(2);
  });

  it('accepts every language the picker offers', async () => {
    const { contentLanguageOptions } = await import(
      '@/components/settings/brand/ContentLanguageCombobox'
    );
    for (const option of contentLanguageOptions('en')) {
      await expect(updateBrandContentLanguageAction('brand-1', option.value)).resolves.toEqual({
        ok: true,
      });
    }
  });

  // The stored value goes to the copywriter: it must not change with the saver's UI language.
  it('stores a picked language by its English name whatever the UI language', async () => {
    const { contentLanguageOptions } = await import(
      '@/components/settings/brand/ContentLanguageCombobox'
    );
    const colombia = (locale: string) => contentLanguageOptions(locale)[0];
    expect(colombia('es')).toEqual({ value: 'Spanish (Colombia)', label: 'Español (Colombia)' });
    expect(colombia('pt-BR').value).toBe('Spanish (Colombia)');
    expect(colombia('en')).toEqual({ value: 'Spanish (Colombia)', label: 'Spanish (Colombia)' });
  });
});
