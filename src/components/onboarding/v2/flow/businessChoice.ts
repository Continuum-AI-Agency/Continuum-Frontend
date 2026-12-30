'use client';

// The customer's yes to "is this you?" and the photos they are choosing. Both are saved with the
// draft, so a refresh or another device goes on from here. The rules are in lib/onboarding/state.

import type { StarterDirection } from '@continuum/contracts';
import { useCallback, useMemo, useRef, useState } from 'react';
import { useOnboarding } from '@/components/onboarding/providers/OnboardingContext';
import { businessKey, confirmedBusiness } from '@/lib/onboarding/state';

type Picked = { choiceId: string; direction: StarterDirection | null };

export function useBusinessChoice() {
  const { state, updateState } = useOnboarding();
  const current = confirmedBusiness(state);
  const choiceId = current?.id ?? null;
  const business = businessKey(state);

  /** Shown at once: a second photo is picked before the first one is saved. */
  const [picked, setPicked] = useState<Picked | null>(null);
  const unsaved = useRef<Picked | null>(null);
  const saving = useRef(false);

  const choose = useCallback(
    async (direction: StarterDirection | null) => {
      if (!choiceId) return;
      const next = { choiceId, direction };
      setPicked(next);
      unsaved.current = next;
      if (saving.current) return;
      saving.current = true;
      try {
        // One save at a time, and only the last of the picks made during it.
        while (unsaved.current) {
          const chooseDirection = unsaved.current;
          unsaved.current = null;
          await updateState({ chooseDirection });
        }
      } catch {
        // The failure was shown. The pick stays on screen and is sent with the start.
      } finally {
        saving.current = false;
      }
    },
    [choiceId, updateState],
  );

  const confirm = useCallback(
    () =>
      updateState({ confirmBusiness: { choiceId: crypto.randomUUID(), business } }).catch(() => {
        // The failure was shown, and the question is back.
      }),
    [business, updateState],
  );

  const direction =
    picked && picked.choiceId === choiceId ? picked.direction : (current?.direction ?? null);
  return useMemo(
    () => ({ id: choiceId, confirmed: choiceId !== null, direction, confirm, choose }),
    [choiceId, direction, confirm, choose],
  );
}
