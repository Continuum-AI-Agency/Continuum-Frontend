'use client';

// The canvas's lede (stage 6): the quiet line between Jaina's brief and the key-figure band. Only
// when Jaina has something open, her suggestions on one line with "+N more"; on the Now canvas,
// Scout's "Qué cambió anoche" above them, unless Ahora draws Now: there Scout's night is part of
// «Anoche» (one place for the night). No box: it reads as part of the page.
//
// No board filter here (owner, 2026-12-25: "no me gusta el concepto de filtrar algo por ese
// módulo; ese campo sale"). A narrower read is asked in the chat (Jaina answers for that platform
// or period), and a module's own window chips switch its period.
//
// It takes one flag and is memoized: a realtime fold re-renders the canvas view, never this. With
// no Backend behind the page (`offline`: the gallery) nothing here fetches; it draws only what the
// cache was seeded with.

import { motion, useReducedMotion } from 'motion/react';
import { memo } from 'react';
import { ScoutOvernight } from '@/components/live/scout/ScoutOvernight';
import { SuggestionsStrip } from '@/components/live/suggestions/SuggestionsStrip';
import { enterDelay, LIVE_DURATION, LIVE_EASE, LIVE_ENTER_RISE } from '../motion/tokens';
import { useLiveContext } from '../shell/LiveContext';

export const CanvasLede = memo(function CanvasLede({ scout = true }: { scout?: boolean }) {
  const reduce = useReducedMotion();
  const { brandId, canvasId: openedCanvasId, offline } = useLiveContext();
  return (
    <motion.div
      animate={{ opacity: 1, y: 0 }}
      className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-2 empty:hidden"
      data-testid="live-canvas-lede"
      initial={reduce ? false : { opacity: 0, y: LIVE_ENTER_RISE }}
      transition={{ duration: LIVE_DURATION.enter, ease: LIVE_EASE.enter, delay: enterDelay(1) }}
    >
      {/* Scout's "Qué cambió anoche" leads the Now canvas only (an opened canvas is a snapshot). */}
      {scout && openedCanvasId === null && !offline ? (
        <ScoutOvernight brandId={brandId} className="order-first mb-4 basis-full" />
      ) : null}
      <SuggestionsStrip brandId={brandId} className="min-w-0 basis-full" enabled={!offline} line />
    </motion.div>
  );
});
