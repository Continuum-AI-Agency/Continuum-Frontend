'use client';

// Real-user speed measurement for Live (stage 1 of Live 1.0). Renders nothing. While mounted it
// keeps a Live visit open, listens to the Core Web Vitals (loaded after idle), keeps a fresh
// bearer for the beacon, and flushes the batch when the page is hidden or Live unmounts. The
// canvas's own mark comes from useLiveCanvasReady (src/lib/liveVitals), called by the canvas.

import { useParams, usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { getBrowserAccessToken } from '@/lib/auth/getBrowserAccessToken';
import {
  endLiveVisit,
  ensureLiveVisit,
  flushLiveVitals,
  flushLiveVitalsOnLeave,
  listenToWebVitals,
  livePageOf,
  setLiveVitalsIdentity,
  setLiveVitalsToken,
} from '@/lib/liveVitals';
import { routeTemplate } from '@/lib/observability/webVitals';

/** Supabase access tokens live an hour; refreshing well inside that keeps a late beacon valid. */
const TOKEN_REFRESH_MS = 10 * 60 * 1000;

let pendingEnd: ReturnType<typeof setTimeout> | null = null;

export function LiveVitals({ brandId }: { brandId: string }) {
  const pathname = usePathname();
  const params = useParams();

  useEffect(() => {
    setLiveVitalsIdentity({
      brandId,
      page: livePageOf(
        routeTemplate(pathname, (params ?? {}) as Record<string, string | string[]>),
      ),
    });
  }, [brandId, pathname, params]);

  useEffect(() => {
    // A remount right after an unmount (React's dev double-invoke, a fast re-render of the shell)
    // is the same visit: the end waits one task and is cancelled by the next mount.
    if (pendingEnd !== null) clearTimeout(pendingEnd);
    pendingEnd = null;
    ensureLiveVisit();
    listenToWebVitals();

    let alive = true;
    const refreshToken = () => {
      void getBrowserAccessToken().then((token) => {
        if (!alive) return;
        // Metrics that arrived before the token wait in the batch for the next flush.
        setLiveVitalsToken(token);
      });
    };
    refreshToken();
    const tokenTimer = setInterval(refreshToken, TOKEN_REFRESH_MS);

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushLiveVitals();
      else refreshToken();
    };
    // Leaving the page: a canvas still loading is sent as the wait it was (not settled).
    const onPageHide = () => flushLiveVitalsOnLeave();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);

    return () => {
      alive = false;
      clearInterval(tokenTimer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
      pendingEnd = setTimeout(() => {
        pendingEnd = null;
        endLiveVisit();
      }, 0);
    };
  }, []);

  return null;
}
