'use client';

// The one <img> the Live modules draw a platform thumbnail with. A link that is missing, known to
// be expired, or fails to load shows `fallback` instead, so a module never shows the browser's
// broken-image glyph and alt text.

import { type ReactNode, useState } from 'react';
import { usableThumbnail } from './thumbnail';

type Props = {
  src: string | null | undefined;
  alt?: string;
  className?: string;
  /** Drawn in the image's place when there is nothing that can load. */
  fallback: ReactNode;
  decoding?: 'async' | 'auto' | 'sync';
  'data-testid'?: string;
};

export function LiveThumbnail({ src, alt = '', className, fallback, ...rest }: Props) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const usable = usableThumbnail(src);
  if (!usable || failedSrc === usable) return <>{fallback}</>;
  return (
    // biome-ignore lint/performance/noImgElement: platform thumbnails are signed, unoptimisable URLs
    <img
      alt={alt}
      className={className}
      data-live-thumbnail=""
      loading="lazy"
      onError={() => setFailedSrc(usable)}
      // A server-rendered thumbnail can fail before React attaches onError: caught here, or the
      // broken-image glyph stays on screen. `decode()` rejects only for an image the browser tried
      // and could not draw, so a finished-but-empty image is asked, never assumed broken.
      ref={(image) => {
        if (image?.complete && image.naturalWidth === 0)
          image.decode().catch(() => setFailedSrc(usable));
      }}
      src={usable}
      {...rest}
    />
  );
}
