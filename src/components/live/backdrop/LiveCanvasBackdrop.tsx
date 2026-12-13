'use client';

// The backdrop layer inside the Live canvas. The server renders the default; the inline script
// right after the layer stamps the stored choice before first paint; after hydration React owns the
// attribute and follows every choice from the header menu at once. suppressHydrationWarning covers
// the one attribute the boot script may have changed ahead of React.

import { LIVE_BACKDROP_LAYER } from '../shell/frame';
import { LIVE_BACKDROP_BOOT_SCRIPT, useLiveBackdrop } from './liveBackdrop';

export function LiveCanvasBackdrop() {
  const backdrop = useLiveBackdrop();
  return (
    <>
      <div
        aria-hidden="true"
        className={LIVE_BACKDROP_LAYER}
        data-live-backdrop={backdrop}
        data-testid="live-canvas-backdrop"
        suppressHydrationWarning
      />
      {/* biome-ignore lint/security/noDangerouslySetInnerHtml: a fixed, self-authored boot script; it stops the backdrop flashing the default before hydration. */}
      <script dangerouslySetInnerHTML={{ __html: LIVE_BACKDROP_BOOT_SCRIPT }} />
    </>
  );
}
