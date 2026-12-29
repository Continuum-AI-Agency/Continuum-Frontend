'use client';

// The glow a part wears once, when a tab's index has just taken the reader to it. Drawn inside the
// part (which must be positioned); nothing at all until that part is the one chosen.

import { ArrivalGlow } from '../motion/ArrivalGlow';
import { useArrival } from './store';

export function ArrivalMark({ target }: { target: string }) {
  const nonce = useArrival(target);
  return nonce === null ? null : <ArrivalGlow key={nonce} testId="live-index-arrival" />;
}
