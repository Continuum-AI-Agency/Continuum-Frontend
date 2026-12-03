'use client';

// The server read of Now can defer (Backend slow, restarting or erroring), and the page then
// renders Live without knowing whether this brand is in the beta. When a client read later hears
// the Backend refuse Live for the brand (403 live_not_enabled, or 404: no Live routes), the page
// asks the server to render again once, and the server's own read swaps in the classic Home.

import { useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { isLiveNotDeployed, isLiveNotEnabled } from '@/lib/live/api';

export function useRefreshOnLiveRefusal(error: unknown): boolean {
  const router = useRouter();
  const refreshed = useRef(false);
  const refused = isLiveNotEnabled(error) || isLiveNotDeployed(error);

  useEffect(() => {
    if (!refused || refreshed.current) return;
    refreshed.current = true;
    router.refresh();
  }, [refused, router]);

  return refused;
}
