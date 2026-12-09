'use client';

// Whether the active brand has Live, for the nav that names /dashboard. The post-auth layout starts
// the same Backend read the dashboard page renders from and hands it here unawaited, so no page
// waits on it: the entry reads Home until the answer settles, then Live for a brand in the beta.
// A brand switch drops the previous brand's answer instead of carrying its "Live" over.

import { createContext, type ReactNode, useContext, useEffect, useState } from 'react';

const LiveNavContext = createContext(false);

type SettledAnswer = { brandId: string; hasLive: boolean };

export function LiveNavProvider({
  brandId,
  liveAccess,
  children,
}: {
  brandId: string;
  liveAccess: Promise<boolean>;
  children: ReactNode;
}) {
  const [answer, setAnswer] = useState<SettledAnswer | null>(null);

  useEffect(() => {
    let current = true;
    liveAccess.then(
      (hasLive) => {
        if (current) setAnswer({ brandId, hasLive });
      },
      () => {
        if (current) setAnswer({ brandId, hasLive: false });
      },
    );
    return () => {
      current = false;
    };
  }, [brandId, liveAccess]);

  const hasLive = answer?.brandId === brandId && answer.hasLive;
  return <LiveNavContext.Provider value={hasLive}>{children}</LiveNavContext.Provider>;
}

/** True once the Backend has said Live is on for the active brand. Outside the shell: false. */
export function useHasLive(): boolean {
  return useContext(LiveNavContext);
}
