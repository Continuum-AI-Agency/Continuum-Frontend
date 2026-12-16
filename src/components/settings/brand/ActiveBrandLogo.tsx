'use client';

// The logo generation reads is the brand tokens' storage_path. The Backend's one logo writer
// (Settings upload, Library "Set as brand logo", MCP) sets it with brand_profiles.logo_path, and
// every brand.md save takes it from logo_path, so this is also the logo Settings › General shows.
// Before a Brand Book exists generation reads logo_path directly, which the brand header shows.

import type { BrandBookResponse } from '@continuum/contracts';
import { useQuery } from '@tanstack/react-query';
import Image from 'next/image';
import { useTranslations } from 'next-intl';
import { isExternalLogoUrl } from '@/lib/brands/external-logo-url';
import { createSignedAssetUrl } from '@/lib/creative-assets/storageClient';

export function ActiveBrandLogo({ brandBook }: { brandBook: BrandBookResponse | null }) {
  const tUi = useTranslations('settings');
  const storagePath = brandBook?.brand_tokens?.logo?.storage_path ?? null;
  const { data: logoUrl } = useQuery({
    queryKey: ['brand-logo-url', storagePath],
    queryFn: () =>
      storagePath && isExternalLogoUrl(storagePath)
        ? storagePath
        : createSignedAssetUrl(storagePath ?? '', 3600),
    enabled: Boolean(storagePath),
    staleTime: 30 * 60_000,
  });

  if (!brandBook?.present) return null;

  return (
    <div className="flex items-center gap-3 rounded-lg border border-white/10 bg-black/20 px-4 py-3">
      <span className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted">
        {storagePath && logoUrl ? (
          <Image
            src={logoUrl}
            alt={tUi('brandIntelLogoLabel')}
            width={48}
            height={48}
            className="h-full w-full object-contain"
            unoptimized
          />
        ) : null}
      </span>
      <div className="min-w-0">
        <p className="text-sm font-medium">{tUi('brandIntelLogoLabel')}</p>
        <p className="text-xs leading-relaxed text-muted-foreground">
          {storagePath ? tUi('brandIntelLogoActive') : tUi('brandIntelLogoEmpty')}
        </p>
      </div>
    </div>
  );
}
