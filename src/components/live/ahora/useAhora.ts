'use client';

// Ahora's order on the page (design ahora-adaptativo.md §3.3, §3.5). The Backend serves the plan
// with Now (`LiveNowResponse.ahora`); the page HOLDS it for as long as it is open, so nothing moves
// under the reader. Underneath, the same pure function the Backend ran (buildLiveAhoraPlan) runs
// again over the modules on screen as reads land, starting from the held order (the 10-point
// margin keeps it unless something really climbed); what would sit higher is the pill «N novedades
// arriba», and taking it adopts the new order and tells the Backend that order was seen.
//
// One exception, the first seconds of a visit: a plan served while some of its slots still wait on
// their FIRST read (a module Now has just added stands «reading», ranked last with no score) is
// not an order anybody has seen yet. While those reads land, up to AHORA_SETTLE_MS after the page
// took the plan, the page takes the order they give at once, without a pill, ranking those slots
// from scratch; after that, the pill as always. Scout's night («Anoche» is one place for what ran
// on its own and what Scout found) is one of those first reads.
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
  type LiveAhoraSignal,
  type LiveNowPause,
  type LiveNowResponse,
  liveAhoraClock,
  liveAhoraNightSignals,
  liveAhoraReading,
  liveAhoraSeenOrder,
  type ScoutFinding,
} from '@continuum/contracts';
import { useMutation } from '@tanstack/react-query';
import { useLocale } from 'next-intl';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { liveApi } from '@/lib/live/api';
import { useScoutOvernight } from '../scout/api';
import { useLiveCanvasLocale } from '../shell/LiveLocaleProvider';
import { risenSlots } from './layout';
import { useSeedBrandPause } from './paused';

/** How long the first reads of a visit may settle the order without a pill (Live's 6 s target). */
export const AHORA_SETTLE_MS = 6_000;

/** What Scout found overnight, for «Anoche»: the findings no row of Now already shows. */
export type AhoraScoutNight = {
  findings: ScoutFinding[];
  /** Scout's night was read and found nothing to add: «Anoche»'s line says so too. */
  quiet: boolean;
};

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
  /** Scout's night, drawn inside «Anoche»; null while it is read (or where nothing reads it). */
  scoutNight?: AhoraScoutNight | null;
};

type Held = {
  brandId: string;
  plan: LiveAhoraPlan;
  /** When the page took it (ms). */
  at: number;
  /** Its first reads may still settle the order without a pill (see the header). */
  settling: boolean;
};
type LocalPrefs = { servedAt: string; prefs: LiveAhoraPrefs };

const signalsOf = (plan: LiveAhoraPlan) =>
  Object.values(plan.slots).flatMap((slot) => slot.signals);

function planFor(
  data: LiveNowResponse,
  served: LiveAhoraPlan,
  prefs: LiveAhoraPrefs,
  held: LiveAhoraPlan,
  lastSeen: readonly string[],
  extraSignals: readonly LiveAhoraSignal[],
): LiveAhoraPlan {
  return buildLiveAhoraPlan({
    modules: data.modules,
    order: data.canvas.moduleIds,
    now: Date.now(),
    timeZone: served.timeZone,
    prefs,
    lastSeen,
    heldSignals: signalsOf(served),
    heldQuiet: held.quiet,
    extraSignals,
  });
}

/** Tells the Backend the order the reader now sees; best effort (the next open writes it too). */
function sayOrderSeen(brandId: string, order: readonly string[]) {
  void liveApi.arrangeNow(brandId, { op: 'seen', order: [...order] }).catch(() => undefined);
}

/** Scout's findings of the night that no module of Now shows already (its alerts wait on you). */
function scoutNightOf(
  findings: readonly ScoutFinding[] | undefined,
  data: LiveNowResponse | undefined,
): ScoutFinding[] {
  if (!findings || !data) return [];
  const onNow = new Set(data.modules.map((module) => module.id));
  return findings.filter((finding) => !finding.moduleId || !onNow.has(finding.moduleId));
}

export function useAhora(brandId: string, data: LiveNowResponse | undefined): Ahora | null {
  const served = data && data.canvas.kind === 'now' ? (data.ahora ?? null) : null;
  const pageLocale = useLocale();
  const locale = useLiveCanvasLocale(pageLocale.toLowerCase().startsWith('es') ? 'es' : 'en');
  const scout = useScoutOvernight(brandId, locale, Boolean(served));
  const scoutRead = scout.isSuccess && !scout.data.unread;
  const scoutWaits = scout.isPending && scout.fetchStatus !== 'idle';

  const holdFirst = (plan: LiveAhoraPlan): Held => ({
    brandId,
    plan,
    at: Date.now(),
    settling: liveAhoraReading(plan).length > 0 || scoutWaits,
  });
  const [held, setHeld] = useState<Held | null>(served ? holdFirst(served) : null);
  // A first plan, or another brand's: hold the one served (a derived reset during render).
  if (served && (!held || held.brandId !== brandId)) setHeld(holdFirst(served));
  const current = held && held.brandId === brandId ? held : null;
  const shown = current ? current.plan : served;

  const [local, setLocal] = useState<LocalPrefs | null>(null);
  const prefs = served && local && local.servedAt === served.at ? local.prefs : served?.prefs;

  const night = useMemo(
    () => scoutNightOf(scout.data?.findings, data),
    [scout.data?.findings, data],
  );
  const nightSignals = useMemo(
    () =>
      served && night.length > 0
        ? liveAhoraNightSignals(
            night.map((finding) => ({ id: finding.id, at: finding.firedAt })),
            liveAhoraClock(Date.now(), served.timeZone),
            'scout',
          )
        : [],
    [served, night],
  );

  const live = useMemo(
    () =>
      data && served && shown && prefs
        ? planFor(data, served, prefs, shown, shown.order, nightSignals)
        : null,
    [data, served, shown, prefs, nightSignals],
  );
  const settling = Boolean(current?.settling);
  const risen = useMemo(
    () => (shown && live && !settling ? risenSlots(shown, live) : []),
    [shown, live, settling],
  );

  // The first reads settle the order: once every slot that waited on its first read has it (and
  // Scout's night is in), or when the settling time is up, the page takes the order they give,
  // ranking those slots from scratch, and that is the order seen.
  // The hold (by when it was taken) whose settling time is up.
  const [expired, setExpired] = useState<number | null>(null);
  useEffect(() => {
    if (!current?.settling || !data || !served || !prefs) return;
    const left = current.at + AHORA_SETTLE_MS - Date.now();
    const waiting = liveAhoraReading(current.plan);
    const landed = live ? waiting.filter((id) => live.slots[id]?.standing !== 'reading') : [];
    const done = landed.length === waiting.length && !scoutWaits;
    if (!done && expired !== current.at) {
      if (left > 0) {
        const timer = setTimeout(() => setExpired(current.at), left);
        return () => clearTimeout(timer);
      }
      // Woken after the time was up by something else (the page was asleep): what landed since
      // is news like any other, for the pill.
      setHeld({ ...current, settling: false });
      return undefined;
    }
    const next = planFor(
      data,
      served,
      prefs,
      current.plan,
      liveAhoraSeenOrder(current.plan),
      nightSignals,
    );
    setHeld({ ...current, plan: next, settling: false });
    const seen = liveAhoraSeenOrder(next);
    const before = liveAhoraSeenOrder(current.plan);
    if (seen.length !== before.length || seen.some((id, index) => id !== before[index]))
      sayOrderSeen(brandId, seen);
    return undefined;
  }, [current, data, served, prefs, live, scoutWaits, nightSignals, brandId, expired]);

  const latest = useRef({ data, served, shown, nightSignals });
  latest.current = { data, served, shown, nightSignals };

  const adopt = useCallback(() => {
    if (!live) return;
    setHeld({ brandId, plan: live, at: Date.now(), settling: false });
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
        now.shown,
        now.shown.order.filter((id) => id !== moved),
        now.nightSignals,
      );
      setHeld({ brandId, plan: next, at: Date.now(), settling: false });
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

  const scoutNight = useMemo<AhoraScoutNight | null>(
    () => (scoutRead ? { findings: night, quiet: night.length === 0 } : null),
    [scoutRead, night],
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
    scoutNight,
  };
}
