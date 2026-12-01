'use client';

// Client-side Brand Book read for the AI Studio canvas. Mirrors the server-side
// fetchBrandBook (src/lib/brands/brandBook.ts) but uses the browser Supabase
// client so canvas node menus can show which brand-book pieces exist and disable
// the ones the brand has not built yet. An absent/assembling book returns present:false.

import type { BrandBookResponse } from '@continuum/contracts';
import { useQuery } from '@tanstack/react-query';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { readBrandBook } from './readBrandBook';

export const brandBookQueryKey = (brandId?: string) => ['brand-book', brandId] as const;

/** Exported for the callers that need the book OUTSIDE React — the canvas resolves a brand's
 *  type mid-run, where a hook is not available and a second fetcher would be a second answer. */
export async function fetchBrandBookClient(brandId: string): Promise<BrandBookResponse | null> {
  return readBrandBook(createSupabaseBrowserClient(), brandId);
}

export function useBrandBook(brandId?: string) {
  const query = useQuery({
    queryKey: brandBookQueryKey(brandId),
    queryFn: () => (brandId ? fetchBrandBookClient(brandId) : Promise.resolve(null)),
    enabled: Boolean(brandId),
    staleTime: 5 * 60_000,
  });

  return {
    brandBook: query.data ?? null,
    brandTokens: query.data?.brand_tokens ?? null,
    isLoading: query.isLoading,
    isError: query.isError,
  };
}
