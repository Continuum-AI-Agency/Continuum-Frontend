'use client';

import type { CreativeProposal } from '@continuum/contracts';
import { useEffect, useRef, useState } from 'react';

export type AutoReprice = (proposal: CreativeProposal) => void | Promise<void>;

/**
 * Asks once for a fresh price when the saved revision's price expires, so a reviewer comes back
 * to a current estimate instead of a dead button. `eligibleKey` (from `autoRepriceKey`) is null
 * whenever it must not happen: unsaved edits, an open confirmation, a request in flight.
 *
 * One request per expiry, never a loop: after asking, the proposal is not asked for again until
 * one of its revisions has been seen with a live price. A refresh that fails, or comes back
 * already expired, leaves the manual "Update price" for the person. A hidden tab waits until it
 * is visible. Nothing here runs, approves or places anything.
 *
 * Returns the revision key it asked for, so the card can say the price is being updated.
 */
export function useAutoReprice(
  proposal: CreativeProposal,
  eligibleKey: string | null,
  priceIsLive: boolean,
  onAutoReprice: AutoReprice | undefined,
): string | null {
  const [askedKey, setAskedKey] = useState<string | null>(null);
  const spent = useRef(new Set<string>());
  const latest = useRef({ proposal, onAutoReprice });
  const id = proposal.id;

  useEffect(() => {
    latest.current = { proposal, onAutoReprice };
  });

  useEffect(() => {
    if (priceIsLive) spent.current.delete(id);
  }, [id, priceIsLive]);

  useEffect(() => {
    if (!eligibleKey || spent.current.has(id) || !latest.current.onAutoReprice) return;
    const ask = () => {
      const { proposal: current, onAutoReprice: reprice } = latest.current;
      if (document.visibilityState === 'hidden' || !reprice || spent.current.has(id)) return false;
      spent.current.add(id);
      setAskedKey(eligibleKey);
      // The workspace reports a failed refresh as its own notice; the manual button stays.
      void Promise.resolve(reprice(current)).catch(() => undefined);
      return true;
    };
    if (ask()) return;
    const onVisible = () => {
      if (ask()) document.removeEventListener('visibilitychange', onVisible);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [eligibleKey, id]);

  return askedKey;
}
