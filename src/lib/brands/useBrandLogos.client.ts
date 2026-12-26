'use client';

import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import {
  BRAND_LOGOS_MAX_IDS,
  BRAND_LOGOS_ROUTE,
  brandLogosResponseSchema,
} from '@/lib/brands/brand-logos';
import type { BrandSummary } from '@/lib/repositories/brandProfile';

async function fetchBrandLogos(brandIds: string[]): Promise<Record<string, string>> {
  const pages: string[][] = [];
  for (let at = 0; at < brandIds.length; at += BRAND_LOGOS_MAX_IDS) {
    pages.push(brandIds.slice(at, at + BRAND_LOGOS_MAX_IDS));
  }
  const answers = await Promise.all(
    pages.map(async (page) => {
      const response = await fetch(BRAND_LOGOS_ROUTE, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ brandIds: page }),
      });
      if (!response.ok) throw new Error(`Brand logos failed (HTTP ${response.status})`);
      return brandLogosResponseSchema.parse(await response.json()).logos;
    }),
  );
  return Object.assign({}, ...answers);
}

/**
 * The brands with their logos filled in. The shell signs only the active brand's, so a menu that
 * lists them all passes `open` and loads the rest the first time it opens; until then, and when
 * the load fails, a brand without a URL shows its placeholder.
 */
export function useBrandLogos(brands: BrandSummary[], open: boolean): BrandSummary[] {
  const withLogo = brands.filter((brand) => brand.logoPath);
  const { data: logos } = useQuery({
    // Every brand with a logo, not only those missing a URL: the key holds still when a switch
    // moves the one the shell signed. The path is in it so a new logo is a new read.
    queryKey: ['brand-logos', withLogo.map((brand) => [brand.id, brand.logoPath])],
    queryFn: () => fetchBrandLogos(withLogo.map((brand) => brand.id)),
    enabled: open && withLogo.some((brand) => !brand.logoUrl),
    // The URLs live a week.
    staleTime: 24 * 60 * 60 * 1000,
  });
  return useMemo(
    () =>
      logos
        ? brands.map((brand) => ({ ...brand, logoUrl: brand.logoUrl ?? logos[brand.id] ?? null }))
        : brands,
    [brands, logos],
  );
}
