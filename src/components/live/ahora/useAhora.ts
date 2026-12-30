'use client';

// Ahora's order on the page (design ahora-adaptativo.md §3.3, §3.5). The Backend serves the plan
// with Now (`LiveNowResponse.ahora`); the page HOLDS it for as long as it is open, so nothing moves
// under the reader. Underneath, the same pure function the Backend ran (buildLiveAhoraPlan) runs
// again over the modules on screen as reads land, starting from the held order (the 10-point
// margin keeps it unless something really climbed); what would sit higher is the pill «N novedades
// arriba», and taking it adopts the new order and tells the Backend that order was seen.
//
// The reader's own arrangement (pin, move to the end, take off, bring back) is a POST of its own;
// its answer is the new arrangement, and the page adopts the order it gives at once, because the
// reader asked for that move. The moved slot is ranked again from scratch; every other slot keeps
// the place the reader saw.

import {
  buildLiveAhoraPlan,
  type LiveAhoraPlan,
  type LiveAhoraPrefs,
  type LiveAhoraPrefsOp,
  type LiveNowPause,
  type LiveNowResponse,
} from '@continuum/contracts';
import { useMutation } from '@tanstack/react-query';
import { useCallback, useMemo, useRef, useState } from 'react';
import { liveApi } from '@/lib/live/api';
import { risenSlots } from './layout';
import { useSeedBrandPause } from './paused';

export type Ahora = {
  /** The plan the page holds: its order does not move while the page is open. */
  shown: LiveAhoraPlan;
  /** The plan the modules on screen give now (the held order, unless something climbed). */
  live: LiveAhoraPlan;
  /** What would sit higher in `live`: the pill's count. */
  risen: string[];
  /** Take the new order (the pill). */
  adopt: () => void;
  /** The reader's own arrangement; `onError` hears a refusal. */
  arrange: (change: LiveAhoraPrefsOp, onError?: (error: unknown) => void) => void;
  arranging: boolean;
  /** Paused for non-payment (S5): the brand's paid features wait until it pays. */
  pause: LiveNowPause | null;
};

type Held = { brandId: string; plan: LiveAhoraPlan };
type LocalPrefs = { servedAt: string; prefs: LiveAhoraPrefs };

const signalsOf = (plan: LiveAhoraPlan) =>
  Object.values(plan.slots).flatMap((slot) => slot.signals);

function planFor(
  data: LiveNowResponse,
  served: LiveAhoraPlan,
  prefs: LiveAhoraPrefs,
  lastSeen: readonly string[],
): LiveAhoraPlan {
  return buildLiveAhoraPlan({
    modules: data.modules,
    order: data.canvas.moduleIds,
    now: Date.now(),
    timeZone: served.timeZone,
    prefs,
    lastSeen,
    heldSignals: signalsOf(served),
  });
}

/** Tells the Backend the order the reader now sees; best effort (the next open writes it too). */
function sayOrderSeen(brandId: string, order: readonly string[]) {
  void liveApi.arrangeNow(brandId, { op: 'seen', order: [...order] }).catch(() => undefined);
}

export function useAhora(brandId: string, data: LiveNowResponse | undefined): Ahora | null {
  const served = data && data.canvas.kind === 'now' ? (data.ahora ?? null) : null;
  const [held, setHeld] = useState<Held | null>(served ? { brandId, plan: served } : null);
  // A first plan, or another brand's: hold the one served (a derived reset during render).
  if (served && (!held || held.brandId !== brandId)) setHeld({ brandId, plan: served });
  const shown = held && held.brandId === brandId ? held.plan : served;

  const [local, setLocal] = useState<LocalPrefs | null>(null);
  const prefs = served && local && local.servedAt === served.at ? local.prefs : served?.prefs;

  const live = useMemo(
    () => (data && served && shown && prefs ? planFor(data, served, prefs, shown.order) : null),
    [data, served, shown, prefs],
  );
  const risen = useMemo(() => (shown && live ? risenSlots(shown, live) : []), [shown, live]);

  const latest = useRef({ data, served, shown });
  latest.current = { data, served, shown };

  const adopt = useCallback(() => {
    if (!live) return;
    setHeld({ brandId, plan: live });
    sayOrderSeen(brandId, live.order);
  }, [brandId, live]);

  const mutation = useMutation({
    mutationFn: (change: LiveAhoraPrefsOp) => liveApi.arrangeNow(brandId, change),
    onSuccess: (response, change) => {
      const now = latest.current;
      if (!now.data || !now.served || !now.shown) return;
      setLocal({ servedAt: now.served.at, prefs: response.prefs });
      const moved = 'slot' in change ? change.slot : null;
      const next = planFor(
        now.data,
        now.served,
        response.prefs,
        now.shown.order.filter((id) => id !== moved),
      );
      setHeld({ brandId, plan: next });
      sayOrderSeen(brandId, next.order);
    },
  });

  // Now's answer read the pause with the plan: the frame's banner and Jaina's chat follow it. A
  // client is served no plan, and no pause either.
  useSeedBrandPause(brandId, served ? (data?.pause ?? null) : undefined);

  const { mutate } = mutation;
  const arrange = useCallback(
    (change: LiveAhoraPrefsOp, onError?: (error: unknown) => void) =>
      mutate(change, onError ? { onError } : undefined),
    [mutate],
  );

  if (!served || !shown || !live) return null;
  return {
    shown,
    live,
    risen,
    adopt,
    arrange,
    arranging: mutation.isPending,
    pause: data?.pause ?? null,
  };
}
