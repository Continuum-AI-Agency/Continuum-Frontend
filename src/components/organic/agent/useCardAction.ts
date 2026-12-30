'use client';

import { useCallback, useRef, useState } from 'react';

/** What a card's step answers with: `false` is a refusal, so the card can offer it again. */
export type CardAnswer = void | Promise<unknown>;

/**
 * One click on a card is one request, for every card that starts something.
 *
 * `run` latches before React renders, so a double click sends one step. The latch opens when the
 * step answers, whatever the answer. A step that returns nothing was handed over, and counts as
 * accepted; its card learns the rest from its own data.
 */
export function useCardAction() {
  const inFlight = useRef(false);
  const [pending, setPending] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const run = useCallback((step: () => CardAnswer) => {
    if (inFlight.current) return;
    inFlight.current = true;
    const settle = (answer: unknown) => {
      inFlight.current = false;
      setPending(false);
      setAccepted(answer !== false);
    };
    const answer = step();
    if (!answer) {
      settle(undefined);
      return;
    }
    setPending(true);
    setAccepted(false);
    answer.then(settle, () => settle(false));
  }, []);
  return { pending, accepted, run };
}
