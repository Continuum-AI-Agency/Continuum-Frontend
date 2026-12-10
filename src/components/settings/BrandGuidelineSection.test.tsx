import { expect, mock, test } from 'bun:test';

const getLocale = mock(async () => 'es');
mock.module('next-intl', () => ({
  useLocale: () => {
    throw new Error('A locale hook cannot suspend inside an async component');
  },
}));
mock.module('next-intl/server', () => ({
  getLocale,
  getTranslations: async () => (key: string) => key,
}));
mock.module('./RegenerateGuidelineButton', () => ({ RegenerateGuidelineButton: () => null }));
mock.module('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => {
    const query = {
      select: () => query,
      eq: () => query,
      neq: () => query,
      order: () => query,
      limit: () => query,
      maybeSingle: async () => ({ data: null, error: null }),
    };
    return { schema: () => ({ from: () => query }) };
  },
}));

const { BrandGuidelineSection } = await import('./BrandGuidelineSection');

test('the Knowledge server section awaits locale configuration instead of calling a hook', async () => {
  const section = await BrandGuidelineSection({ brandId: 'brand-1' });
  expect(section).toBeTruthy();
  expect(getLocale).toHaveBeenCalledTimes(1);
});
