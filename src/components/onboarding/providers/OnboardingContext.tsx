'use client';

import { unstable_isUnrecognizedActionError } from 'next/navigation';
import { useTranslations } from 'next-intl';
import React, { createContext, useCallback, useContext, useTransition } from 'react';
import {
  mutateOnboardingStateAction,
  resetOnboardingStateAction,
} from '@/app/[locale]/onboarding/actions';
import { useToast } from '@/components/ui/ToastProvider';
import { adoptLiveDocuments } from '@/lib/onboarding/documentRows';
import { createSerializedMutationQueue } from '@/lib/onboarding/mutationQueue';
import type { OnboardingDocument, OnboardingPatch, OnboardingState } from '@/lib/onboarding/state';
import { mergeOnboardingState } from '@/lib/onboarding/state';

import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { getSessionUser } from '@/lib/supabase/sessionUser';

type OnboardingContextValue = {
  brandId: string;
  state: OnboardingState;
  userId: string | null;
  isPending: boolean;
  /** `notify: false` leaves the failure toast to a caller that words its own. */
  updateState: (patch: OnboardingPatch, options?: { notify?: boolean }) => Promise<void>;
  /** The draft as last saved or sent, for work that waited on a save and must not trust its render. */
  latestState: () => OnboardingState;
  resetState: () => Promise<void>;
  reloadState: (next: OnboardingState) => void;
  /** Local only: the server reconciles documents from their rows on every load and save. */
  adoptDocumentStatuses: (live: OnboardingDocument[]) => void;
};

const OnboardingContext = createContext<OnboardingContextValue | null>(null);

type OnboardingProviderProps = {
  brandId: string;
  initialState: OnboardingState;
  children: React.ReactNode;
};

export function OnboardingProvider({ brandId, initialState, children }: OnboardingProviderProps) {
  const tUi = useTranslations('onboarding');

  const [state, setState] = React.useState<OnboardingState>(initialState);
  const stateRef = React.useRef(initialState);
  const mutationQueue = React.useRef(createSerializedMutationQueue());
  const [userId, setUserId] = React.useState<string | null>(null);
  const [pendingCount, setPendingCount] = React.useState(0);
  const [isTransitionPending, startTransition] = useTransition();
  const { show } = useToast();

  React.useEffect(() => {
    const fetchUser = async () => {
      const supabase = createSupabaseBrowserClient();
      const user = await getSessionUser();
      if (user) setUserId(user.id);
    };
    fetchUser();
  }, []);

  const updateState = useCallback(
    (patch: OnboardingPatch, options?: { notify?: boolean }) =>
      mutationQueue.current.enqueue(async () => {
        const previous = stateRef.current;
        const nextOptimistic = mergeOnboardingState(previous, patch);
        stateRef.current = nextOptimistic;
        setPendingCount((count) => count + 1);
        startTransition(() => {
          setState(nextOptimistic);
        });

        try {
          const serverNext = await mutateOnboardingStateAction(brandId, patch);
          stateRef.current = serverNext;
          startTransition(() => {
            setState(serverNext);
          });
        } catch (error) {
          stateRef.current = previous;
          startTransition(() => {
            setState(previous);
          });
          // A tab opened before a deploy posts Server Action ids the new build no longer has, so
          // no retry from it can save. A reload resumes from the last saved step on the new build.
          if (unstable_isUnrecognizedActionError(error)) {
            window.location.reload();
            throw error;
          }
          console.error('Failed to update onboarding state', error);
          if (options?.notify !== false) {
            show({
              title: tUi('m_0a44446762'),
              description: tUi('m_447945d50d'),
              variant: 'error',
            });
          }
          throw error;
        } finally {
          setPendingCount((count) => Math.max(0, count - 1));
        }
      }),
    [brandId, show, tUi],
  );

  const latestState = useCallback(() => stateRef.current, []);

  const resetState = useCallback(
    () =>
      mutationQueue.current.enqueue(async () => {
        const previous = stateRef.current;
        setPendingCount((count) => count + 1);
        try {
          const next = await resetOnboardingStateAction(brandId);
          stateRef.current = next;
          startTransition(() => {
            setState(next);
          });
          show({
            title: tUi('m_c64a0943dc'),
            description: tUi('m_296ddc198a'),
            variant: 'success',
          });
        } catch (error) {
          stateRef.current = previous;
          startTransition(() => {
            setState(previous);
          });
          show({ title: tUi('m_ca42c6fe10'), description: tUi('m_7ea9320aa7'), variant: 'error' });
          throw error;
        } finally {
          setPendingCount((count) => Math.max(0, count - 1));
        }
      }),
    [brandId, show, tUi],
  );

  const reloadState = useCallback((next: OnboardingState) => {
    stateRef.current = next;
    setState(next);
  }, []);

  const adoptDocumentStatuses = useCallback((live: OnboardingDocument[]) => {
    const documents = adoptLiveDocuments(stateRef.current.documents, live);
    if (documents === stateRef.current.documents) return;
    stateRef.current = { ...stateRef.current, documents };
    setState(stateRef.current);
  }, []);

  const isPending = pendingCount > 0 || isTransitionPending;

  return (
    <OnboardingContext.Provider
      value={{
        brandId,
        state,
        userId,
        isPending,
        updateState,
        latestState,
        resetState,
        reloadState,
        adoptDocumentStatuses,
      }}
    >
      {children}
    </OnboardingContext.Provider>
  );
}

export function useOnboarding() {
  const context = useContext(OnboardingContext);
  if (!context) {
    throw new Error('useOnboarding must be used within an OnboardingProvider');
  }
  return context;
}

// Selector hook — prevents re-renders when unsubscribed fields change.
// Note: React context does not suppress re-renders automatically;
// this improves ergonomics and co-locates the selector pattern.
// Full elimination requires context splitting (future work).
export function useOnboardingField<T>(selector: (ctx: OnboardingContextValue) => T): T {
  const tUi = useTranslations('onboarding');

  const context = useContext(OnboardingContext);
  if (!context) {
    throw new Error('useOnboardingField must be used within an OnboardingProvider');
  }
  return selector(context);
}
