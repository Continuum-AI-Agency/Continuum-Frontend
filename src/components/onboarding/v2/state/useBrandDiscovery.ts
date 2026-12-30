'use client';

import type {
  OnboardingEvidenceFact,
  OnboardingIdentityCandidate,
  OnboardingIntake,
  OnboardingSourceStatus,
} from '@continuum/contracts';
import { useCallback, useMemo, useRef } from 'react';
import { useOnboarding } from '@/components/onboarding/providers/OnboardingContext';
import { cancelOnboardingPreview } from '@/lib/onboarding/agentClient';
import { factsWithCorrections } from '@/lib/onboarding/brandEvidence';
import {
  intakeDocumentsProcessing,
  intakeInputKey,
  readyIntakeDocuments,
} from '@/lib/onboarding/intake';
import { PreviewRequestError } from '@/lib/onboarding/previewErrors';
import {
  namesAnotherBusiness,
  type OnboardingBrand,
  type OnboardingState,
} from '@/lib/onboarding/state';
import {
  addToIntake,
  buildUniversalIntake,
  intakeForCandidate,
  type UniversalIntakeInput,
  type UniversalIntakeResult,
} from '@/lib/onboarding/universalIntake';
import { getSessionUser } from '@/lib/supabase/sessionUser';
import { type AgentPreviewBuckets, bucketsOf, runAgentPreview } from './agentPreview';
import { type JobStatus, useBackgroundJobs } from './BackgroundJobsProvider';

export type BrandDiscovery = {
  status: JobStatus;
  error: string | null;
  /** Something to confirm, correct or act on. False means still reading, never done. */
  usable: boolean;
  /** Known facts, with the customer's corrections already in place of ours. */
  facts: OnboardingEvidenceFact[];
  sources: OnboardingSourceStatus[];
  /** Businesses to choose between. Empty unless the sources name different ones. */
  candidates: OnboardingIdentityCandidate[];
  skippedDocumentIds: string[];
  /** The report's sections as they land. */
  buckets: AgentPreviewBuckets | null;
  /**
   * Saves the draft and starts reading at once. Files alone have nothing to read until one is
   * processed: call `retry` then.
   */
  submit: (input: UniversalIntakeInput) => Promise<UniversalIntakeResult>;
  /** Adds a link, words or files to what was given before, and runs again with all of it. */
  add: (input: UniversalIntakeInput) => Promise<UniversalIntakeResult>;
  /** Picks the saved run up again after a refresh or on another device. */
  resume: () => Promise<void>;
  /** Runs again with the materials and corrections the draft holds now. */
  retry: () => Promise<void>;
  /** Stops the run. Rejects when the Backend could not be told, though nothing more is shown. */
  cancel: () => Promise<void>;
  /** Saves the customer's own values. No analysis replaces them afterwards. */
  correct: (brand: Partial<OnboardingBrand>) => Promise<void>;
  chooseCandidate: (candidate: OnboardingIdentityCandidate) => Promise<void>;
};

const canStart = (state: OnboardingState): boolean =>
  state.intake?.kind !== 'documents' || readyIntakeDocuments(state).length > 0;

/**
 * One brand's discovery, from whatever the customer typed to the finished report. Needs
 * OnboardingProvider and BackgroundJobsProvider above it, and JobPersistor beside it to save
 * what is found.
 */
export function useBrandDiscovery(): BrandDiscovery {
  const { brandId, state, updateState } = useOnboarding();
  const { jobs, start, patch, cancel: stopListening } = useBackgroundJobs();
  const stateRef = useRef(state);
  stateRef.current = state;
  // Counts requests, so work done for an older one is dropped when it finishes late.
  const request = useRef(0);
  const runId = useRef<string | null>(null);

  const follow = useCallback(
    async (snapshot: OnboardingState, inputKey: string, resumeRunId: string | null) => {
      runId.current = resumeRunId;
      await start('agentPreview', async (signal) => {
        // Only a new run is stamped with who asked for it.
        const userId = resumeRunId ? '' : (await getSessionUser())?.id;
        if (userId === undefined) throw new PreviewRequestError('Your session has ended.', 401);
        return runAgentPreview(
          {
            brandId,
            userId,
            brandName: snapshot.intake?.brand_name ?? snapshot.brand.name,
            websiteUrl: snapshot.brand.website ?? '',
            voiceTags: snapshot.brand.brandVoiceTags,
            intake: snapshot.intake,
            documentIds: readyIntakeDocuments(snapshot).map((doc) => doc.id),
            readSources: true,
            inputKey,
            resumeRunId,
            onRunId: (next) => {
              runId.current = next;
              if (!resumeRunId) {
                void updateState(
                  { previewRequest: { inputKey, runId: next } },
                  { notify: false },
                ).catch(() => {});
              }
            },
            onUpdate: (next) => patch('agentPreview', next),
          },
          signal,
        );
      });
    },
    [brandId, patch, start, updateState],
  );

  const analyse = useCallback(
    async (given: OnboardingIntake, origin: 'analysis' | 'customer') => {
      const current = ++request.current;
      stopListening('agentPreview');
      const draft = stateRef.current;
      const moved = namesAnotherBusiness(draft, given);
      const keepsName =
        origin === 'analysis' &&
        !moved &&
        draft.correctedFields.includes('name') &&
        draft.brand.name;
      const intake = keepsName ? { ...given, brand_name: draft.brand.name } : given;
      const website = intake.kind === 'website' ? intake.url : moved ? null : draft.brand.website;
      const snapshot: OnboardingState = { ...draft, intake, brand: { ...draft.brand, website } };
      const inputKey = await intakeInputKey(snapshot);
      if (current !== request.current) return;
      await updateState({
        origin,
        intake,
        preview: null,
        previewRequest: { inputKey, runId: null },
        brand: { name: intake.brand_name, website },
      });
      if (current !== request.current || !canStart(snapshot)) return;
      void follow(snapshot, inputKey, null);
    },
    [follow, stopListening, updateState],
  );

  const analyseBuilt = useCallback(
    async (built: UniversalIntakeResult) => {
      // A guessed name yields to one the customer already corrected; a name they gave does not.
      if (built.ok) await analyse(built.intake, built.nameIsGuess ? 'analysis' : 'customer');
      return built;
    },
    [analyse],
  );

  const submit = useCallback(
    (input: UniversalIntakeInput) => analyseBuilt(buildUniversalIntake(input)),
    [analyseBuilt],
  );

  const add = useCallback(
    (input: UniversalIntakeInput) => analyseBuilt(addToIntake(stateRef.current.intake, input)),
    [analyseBuilt],
  );

  const retry = useCallback(async () => {
    const { intake } = stateRef.current;
    if (intake) await analyse(intake, 'analysis');
  }, [analyse]);

  const resume = useCallback(async () => {
    const snapshot = stateRef.current;
    const saved = snapshot.previewRequest;
    if (!saved || !snapshot.intake) return;
    ++request.current;
    if (saved.runId) await follow(snapshot, saved.inputKey, saved.runId);
    else if (canStart(snapshot) && !intakeDocumentsProcessing(snapshot)) {
      await follow(snapshot, saved.inputKey, null);
    }
  }, [follow]);

  const cancel = useCallback(async () => {
    ++request.current;
    stopListening('agentPreview');
    const running = runId.current ?? stateRef.current.previewRequest?.runId;
    if (running) await cancelOnboardingPreview(running);
  }, [stopListening]);

  const correct = useCallback(
    (brand: Partial<OnboardingBrand>) => updateState({ origin: 'customer', brand }),
    [updateState],
  );

  const chooseCandidate = useCallback(
    async (candidate: OnboardingIdentityCandidate) => {
      const { intake } = stateRef.current;
      if (!intake) return;
      await analyse(intakeForCandidate(intake, candidate), 'customer');
    },
    [analyse],
  );

  const job = jobs.agentPreview;
  const buckets = bucketsOf(job.data);
  const evidence = buckets?.evidence ?? null;
  const facts = useMemo(
    () => (evidence ? factsWithCorrections(evidence, state) : []),
    [evidence, state],
  );

  return {
    status: job.status,
    error: job.error,
    usable: evidence?.usable ?? false,
    facts,
    sources: buckets?.sources ?? [],
    candidates: evidence?.identity.status === 'ambiguous' ? evidence.identity.candidates : [],
    skippedDocumentIds: buckets?.skippedDocumentIds ?? [],
    buckets,
    submit,
    add,
    resume,
    retry,
    cancel,
    correct,
    chooseCandidate,
  };
}
