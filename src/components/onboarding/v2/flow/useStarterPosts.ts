'use client';

import { useState } from 'react';
import { useOnboarding } from '@/components/onboarding/providers/OnboardingContext';
import { persistOnboardingBrandKit } from '@/lib/onboarding/inspirationsClient';
import { useOnboardingStarter } from '@/lib/onboarding/starterKit';
import { confirmedBusiness, ownsPosts } from '@/lib/onboarding/state';
import { isOutdatedChoice, type StarterDecision } from '../direction';

/**
 * The brand's first posts. Nothing here starts them: only `decide` does, with what the customer
 * chose. A set that was asked for before, on any device, is shown instead of asking again, unless
 * it was made for a business that has since been replaced.
 */
export function useStarterPosts(enabled: boolean) {
  const { brandId, state, updateState, latestState } = useOnboarding();
  const { run, startWithDirection, retry, isError, refetch } = useOnboardingStarter(
    enabled ? brandId : null,
  );
  const [deciding, setDeciding] = useState(false);
  const [refused, setRefused] = useState(false);
  // A prepared run holds supporting work from an earlier visit and still waits for its posts.
  const requested = enabled && run && run.status !== 'prepared' ? run : null;
  const own = requested && ownsPosts(state, requested) ? requested : null;

  const decide = async (choiceId: string, decision: StarterDecision) => {
    setDeciding(true);
    setRefused(false);
    try {
      // Through the serialized queue: the posts are made from corrections that are saved.
      // A skip is not kept: if the start is refused, the photos they had picked are still there.
      await updateState(
        decision.direction.kind === 'skipped'
          ? { emailReportOptIn: state.emailReportOptIn }
          : { chooseDirection: { choiceId, direction: decision.direction } },
      );
      // Another tab may have started over, or their yes was not saved. Then nothing is spent.
      if (confirmedBusiness(latestState())?.id !== choiceId)
        throw new Error('This business is no longer the confirmed one.');
      const { colors, typography, logoPath } = state.brand;
      await persistOnboardingBrandKit({ brandId, colors, typography, logoPath });
      await startWithDirection(state.selectedInspiration, decision, choiceId);
    } catch (error) {
      if (!isOutdatedChoice(error)) {
        setRefused(true);
        // The start may have arrived although its answer did not, or somebody else was first.
        void refetch();
      }
      throw error;
    } finally {
      setDeciding(false);
    }
  };

  return {
    run: own,
    /** The brand's funded posts went to an earlier business, so there are none left to offer. */
    used: requested !== null && own === null,
    /** We know whether posts were asked for before. */
    known: enabled && run !== undefined,
    /** We could not find out. */
    unreadable: enabled && isError && run === undefined,
    deciding,
    /** The last decision was not accepted, and choosing again may not help. */
    refused,
    decide,
    retry,
    reload: () => void refetch(),
  };
}
