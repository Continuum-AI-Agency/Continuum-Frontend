'use client';

// The piece a variation starts from, small. The proposal stores no link: the file is signed from the
// Library by the exact version the proposal was reviewed at. Without a pin (an older proposal) or
// without the file, a plain icon stands in.

import type { CreativeBase } from '@continuum/contracts';
import { useQuery } from '@tanstack/react-query';
import { WandSparkles } from '@/components/icons';
import { signedAssetUrlQueryKey, signLibraryAssetPreview } from '@/lib/ai-studio/elements';

/** The base's signed link, or null while there is none to show. */
export function useCreativeBaseUrl(
  brandId: string,
  base: Pick<CreativeBase, 'assetId' | 'versionId'> | undefined,
): string | null {
  const { assetId = '', versionId } = base ?? {};
  const signed = useQuery({
    queryKey: [...signedAssetUrlQueryKey(brandId, assetId), versionId ?? null],
    queryFn: () => signLibraryAssetPreview(brandId, assetId, versionId),
    enabled: Boolean(assetId),
    staleTime: 30 * 60_000,
    retry: false,
  });
  return signed.data ?? null;
}

export function BaseThumb({
  url,
  media = 'image',
}: {
  url: string | null;
  media?: CreativeBase['media'];
}) {
  if (!url) return <WandSparkles aria-hidden="true" />;
  const props = {
    src: url,
    className: 'block size-full object-cover',
    'data-testid': 'creative-base-thumb',
  };
  return media === 'video' ? (
    <video {...props} muted playsInline preload="metadata" aria-hidden="true" tabIndex={-1} />
  ) : (
    // biome-ignore lint/performance/noImgElement: short-lived signed storage URLs, not optimizable assets
    <img {...props} alt="" />
  );
}
