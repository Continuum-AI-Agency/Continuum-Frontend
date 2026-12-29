'use client';

// The canvas's arrival glow: a brief violet ring around a part that just arrived, lit, then gone.
// A module that lands as the latest answer wears it (LiveGrid), and so does the part a tab's index
// took the reader to (../index ArrivalMark). Its parent must be positioned.

import { motion } from 'motion/react';
import { LIVE_EASE, LIVE_GLOW } from './tokens';

export function ArrivalGlow({ testId = 'live-cell-glow' }: { testId?: string }) {
  return (
    <motion.span
      aria-hidden="true"
      className="pointer-events-none absolute -inset-2 rounded-[calc(var(--live-radius-lg)+6px)] shadow-[0_0_0_1.5px_var(--live-primary),0_0_28px_4px_color-mix(in_oklab,var(--live-primary)_30%,transparent)]"
      data-testid={testId}
      initial={{ opacity: 0 }}
      animate={{ opacity: [0, 1, 1, 0] }}
      transition={{
        duration: LIVE_GLOW.hold * 2 + LIVE_GLOW.fade,
        times: [0, 0.2, 0.45, 1],
        ease: LIVE_EASE.glide,
      }}
    />
  );
}
