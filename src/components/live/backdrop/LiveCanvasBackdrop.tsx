'use client';

// The backdrop layer inside the Live canvas. The server renders the default; the inline script
// right after the layer stamps the stored choice before first paint; after hydration React owns the
// attribute and follows every choice from the header menu at once. suppressHydrationWarning covers
// the one attribute the boot script may have changed ahead of React.
//
// The script exists only in the server's HTML: hydration keeps it (the server snapshot says so) and
// the commit right after drops it, spent. A layer the browser mounts itself (a client navigation, a
// remount) never carries it: React does not run a script it creates and logs an error for it, and
// the store already reads the stored choice there, so nothing flashes.

import { useHydrated } from '@/hooks/useHydrated';
import { LIVE_BACKDROP_LAYER } from '../shell/frame';
import { LIVE_BACKDROP_BOOT_SCRIPT, useLiveBackdrop } from './liveBackdrop';

export function LiveCanvasBackdrop() {
  const backdrop = useLiveBackdrop();
  const serverMarkup = !useHydrated();
  return (
    <>
      <div
        aria-hidden="true"
        className={LIVE_BACKDROP_LAYER}
        data-live-backdrop={backdrop}
        data-testid="live-canvas-backdrop"
        suppressHydrationWarning
      />
      {serverMarkup ? (
        // biome-ignore lint/security/noDangerouslySetInnerHtml: a fixed, self-authored boot script; it stops the backdrop flashing the default before hydration.
        <script dangerouslySetInnerHTML={{ __html: LIVE_BACKDROP_BOOT_SCRIPT }} />
      ) : null}
    </>
  );
}
