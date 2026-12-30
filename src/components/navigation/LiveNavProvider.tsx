'use client';

// Whether the active brand has Live, for the nav that names /dashboard. The post-auth layout starts
// the same Backend read the dashboard page renders from and hands it here unawaited, so no page
// waits on it: the entry reads Home until the answer settles, then Live for a brand in the beta.
// A brand switch drops the previous brand's answer instead of carrying its "Live" over.
//
// Beside it, until when the old Inicio stays in the menu (the Live rollout switch, rollout.ts):
// read once per request, also unawaited; null until it settles and whenever it is not offered.

import { createContext, type ReactNode, useContext, useEffect, useState } from 'react';

type LiveNav = { hasLive: boolean; classicHomeUntil: string | null };

const LiveNavContext = createContext<LiveNav>({ hasLive: false, classicHomeUntil: null });

type SettledAnswer = { brandId: string; hasLive: boolean };

const NOT_OFFERED: Promise<string | null> = Promise.resolve(null);

export function LiveNavProvider({
  brandId,
  liveAccess,
  classicHome = NOT_OFFERED,
  children,
}: {
  brandId: string;
  liveAccess: Promise<boolean>;
  classicHome?: Promise<string | null>;
  children: ReactNode;
}) {
  const [answer, setAnswer] = useState<SettledAnswer | null>(null);
  const [classicHomeUntil, setClassicHomeUntil] = useState<string | null>(null);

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

  useEffect(() => {
    let current = true;
    classicHome.then(
      (until) => {
        if (current) setClassicHomeUntil(until);
      },
      () => {
        if (current) setClassicHomeUntil(null);
      },
    );
    return () => {
      current = false;
    };
  }, [classicHome]);

  const hasLive = answer?.brandId === brandId && answer.hasLive;
  return (
    <LiveNavContext.Provider value={{ hasLive, classicHomeUntil }}>
      {children}
    </LiveNavContext.Provider>
  );
}

/** True once the Backend has said Live is on for the active brand. Outside the shell: false. */
export function useHasLive(): boolean {
  return useContext(LiveNavContext).hasLive;
}

/** Until when the old Inicio stays in the menu (ISO), or null when it is not offered. */
export function useClassicHomeUntil(): string | null {
  return useContext(LiveNavContext).classicHomeUntil;
}
