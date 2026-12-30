'use client';

import { useEffect, useState } from 'react';
import { createSignedAssetUrl } from '@/lib/creative-assets/storageClient';

const isWebUrl = (path: string) => /^https?:\/\//i.test(path);

/** The picture behind a logo path. A stored logo needs a signed URL; one on the web is used as is. */
export function useLogoUrl(logoPath: string | null): string | null {
  const [signed, setSigned] = useState<{ path: string; url: string } | null>(null);

  useEffect(() => {
    if (!logoPath || isWebUrl(logoPath)) return;
    let current = true;
    createSignedAssetUrl(logoPath, 3600).then(
      (url) => {
        if (current && url) setSigned({ path: logoPath, url });
      },
      // Without a picture the name stands alone.
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [logoPath]);

  if (!logoPath) return null;
  if (isWebUrl(logoPath)) return logoPath;
  return signed?.path === logoPath ? signed.url : null;
}
