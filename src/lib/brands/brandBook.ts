import type { BrandBookResponse } from '@continuum/contracts';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { readBrandBook } from './readBrandBook';

// Durable Brand Book read for Server Components: the materialized brand_book row under the
// caller's RLS (readBrandBook). Never errors for a book that is not built yet; null only on a
// transport error or a schema mismatch.
export async function fetchBrandBook(brandId: string): Promise<BrandBookResponse | null> {
  return readBrandBook(await createSupabaseServerClient(), brandId);
}
