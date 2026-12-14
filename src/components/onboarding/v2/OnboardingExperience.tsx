'use client';

import type { OnboardingIntake, OnboardingSourceResponse } from '@continuum/contracts';
import { Loader2 } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import {
  approveAndLaunchOnboardingAction,
  approveOnboardingAndStartAnalysisAction,
  completeOnboardingAction,
} from '@/app/[locale]/onboarding/actions';
import {
  OnboardingProvider,
  useOnboarding,
} from '@/components/onboarding/providers/OnboardingContext';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/ToastProvider';
import { useBrandAssignedAccountIds } from '@/hooks/useBrandAssignedAccountIds';
import { useUiErrorMessage } from '@/i18n/errors';
import { fetchPreviewLatest, fetchPreviewSnapshot } from '@/lib/onboarding/agentClient';
import { resolveSafeBrandName } from '@/lib/onboarding/brandName';
import { persistOnboardingBrandKit } from '@/lib/onboarding/inspirationsClient';
import {
  intakeDocumentsProcessing,
  intakeInputKey,
  intakeSourceUrl,
  readyIntakeDocuments,
} from '@/lib/onboarding/intake';
import { PLAN_SCREEN, resumeScreenFor, type ScreenIndex } from '@/lib/onboarding/resumeScreen';
import { useBrandProfileRevealCache } from '@/lib/onboarding/revealCache';
import { prepareOnboardingStarter } from '@/lib/onboarding/starterKit';
import type { OnboardingState } from '@/lib/onboarding/state';
import { timing, trackOnboardingEvent } from '@/lib/onboarding/telemetry';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { getSessionUser } from '@/lib/supabase/sessionUser';
import { AnalysisErrorContext } from './dna/CardSurface';
import { OnboardingBrandSwitcher } from './OnboardingBrandSwitcher';
import { OnboardingShell, type ShellPillId } from './OnboardingShell';
import type { StepperState } from './OnboardingStepper';
import { BrandDnaScreen } from './screens/BrandDnaScreen';
import { CatalogScreen } from './screens/CatalogScreen';
import {
  CompetitorInspirationsScreen,
  type SelectedInspiration,
} from './screens/CompetitorInspirationsScreen';
import { DocumentsScreen } from './screens/DocumentsScreen';
import { InspirationGenerationScreen } from './screens/InspirationGenerationScreen';
import { IntegrationsScreen } from './screens/IntegrationsScreen';
import { InvitesScreen } from './screens/InvitesScreen';
import { PlanScreen } from './screens/PlanScreen';
import { UrlScreen } from './screens/UrlScreen';
import { hasSeenWelcome, WelcomeScreen } from './screens/WelcomeScreen';
import {
  type AgentPreviewBuckets,
  resultsAfterRejectedRun,
  runAgentPreview,
  seedBucketsFromSnapshot,
} from './state/agentPreview';
import { BackgroundJobsProvider, useBackgroundJobs } from './state/BackgroundJobsProvider';
import { JobPersistor } from './state/JobPersistor';
import { readOnboardingSource } from './state/jobRunners';
import { useStepNavigation } from './state/useStepNavigation';

const TOTAL_STEPS = 6;

// The job holds either the live buckets or an outcome that wraps them.
function bucketsOf(data: unknown): AgentPreviewBuckets | null {
  if (!data || typeof data !== 'object') return null;
  return 'buckets' in data
    ? (data as { buckets: AgentPreviewBuckets }).buckets
    : (data as AgentPreviewBuckets);
}

// Post-Brand-DNA "Competitor Inspirations → brand-guided generations" finale.
// On by default: only disabled when the flag is explicitly "false" (then Brand
// DNA keeps the classic launch → dashboard flow).
const INSPIRATIONS_ENABLED = process.env.NEXT_PUBLIC_ONBOARDING_INSPIRATIONS_ENABLED !== 'false';

const swipeVariants = {
  enter: (dir: number) => ({ x: dir * 56, opacity: 0 }),
  center: { x: 0, opacity: 1 },
  exit: (dir: number) => ({ x: dir * -56, opacity: 0 }),
};

type OnboardingExperienceProps = {
  brandId: string;
  initialState: OnboardingState;
  defaultUrl: string | null;
  /**
   * Billing is live, so onboarding ends on "Choose your plan" and completes only once the brand
   * has a product. False while PostgREST does not expose `billing`: onboarding completes exactly
   * as it did before billing (billing-cutover).
   */
  planRequired: boolean;
  /** Continuum staff may skip "Choose your plan"; the completion action re-verifies server-side. */
  staff: boolean;
};

export function OnboardingExperience(props: OnboardingExperienceProps) {
  return (
    <OnboardingProvider brandId={props.brandId} initialState={props.initialState}>
      <BackgroundJobsProvider>
        <JobPersistor />
        <ExperienceInner {...props} />
      </BackgroundJobsProvider>
    </OnboardingProvider>
  );
}

function ExperienceInner({
  initialState,
  defaultUrl,
  planRequired,
  staff,
}: OnboardingExperienceProps) {
  const uiErrorMessage = useUiErrorMessage();

  const tUi = useTranslations('onboarding');

  const router = useRouter();
  const { show } = useToast();
  const totalSteps = planRequired ? TOTAL_STEPS + 1 : TOTAL_STEPS;
  const {
    screen,
    direction: directionRef,
    navigate,
    startOver,
  } = useStepNavigation(resumeScreenFor(initialState, planRequired));
  const [welcomeVisible, setWelcomeVisible] = useState(false);

  useEffect(() => {
    if (resumeScreenFor(initialState, planRequired) === 0 && !hasSeenWelcome()) {
      setWelcomeVisible(true);
    }
  }, [initialState, planRequired]);
  const [domain, setDomain] = useState<string>(initialState.brand.website ?? defaultUrl ?? '');
  const { start, patch, jobs, reset } = useBackgroundJobs();
  const { brandId, resetState, state, updateState } = useOnboarding();
  const [sourceError, setSourceError] = useState<string | null>(null);
  // Brand files dropped on the first screen, handed to the documents step's uploader.
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const sourceRef = useRef<{ url: string; value: OnboardingSourceResponse } | null>(null);
  const analysisGenerationRef = useRef(0);
  const lastStartedKeyRef = useRef<string | null>(null);
  const emailReportOptInRef = useRef(state.emailReportOptIn ?? true);

  const { assignedIds: assignedAccountIds } = useBrandAssignedAccountIds(brandId);
  const [launching, startLaunch] = useTransition();
  const [resetting, startReset] = useTransition();
  const prewarmedRef = useRef(false);
  const launchInFlightRef = useRef(false);
  const launchKeyRef = useRef<string | null>(null);
  const selectedInspiration: SelectedInspiration | null = state.selectedInspiration;

  const ensureLaunchKey = () => {
    if (!launchKeyRef.current) {
      launchKeyRef.current =
        typeof globalThis.crypto?.randomUUID === 'function'
          ? globalThis.crypto.randomUUID()
          : `${brandId}-${Date.now().toString(36)}`;
    }
    return launchKeyRef.current;
  };

  const handleStartOver = () => {
    analysisGenerationRef.current += 1;
    lastStartedKeyRef.current = null;
    sourceRef.current = null;
    startReset(async () => {
      reset();
      prewarmedRef.current = false;
      launchInFlightRef.current = false;
      launchKeyRef.current = null;
      useBrandProfileRevealCache.getState().invalidateBrand(brandId);
      try {
        await resetState();
      } catch (error) {
        show({
          title: tUi('m_152b98be3a'),
          description: error instanceof Error ? uiErrorMessage(error) : tUi('m_83a6fd7b78'),
          variant: 'error',
        });
        return;
      }
      setDomain(defaultUrl ?? '');
      startOver();
    });
  };

  const [confirmingLaunchWithoutAccounts, setConfirmingLaunchWithoutAccounts] = useState(false);
  const handleLaunch = (launchWithoutAccounts = false) => {
    if (launchInFlightRef.current) return;

    const legacySelectedCount = countSelectedAccounts(state);
    const integrationCount = Math.max(assignedAccountIds.length, legacySelectedCount);
    if (integrationCount === 0 && !launchWithoutAccounts) {
      setConfirmingLaunchWithoutAccounts(true);
      return;
    }
    trackOnboardingEvent('onboarding_launch_clicked', {
      integration_count: integrationCount,
      confirmed: true,
    });

    launchInFlightRef.current = true;
    if (!launchKeyRef.current) {
      launchKeyRef.current =
        typeof globalThis.crypto?.randomUUID === 'function'
          ? globalThis.crypto.randomUUID()
          : `${brandId}-${Date.now().toString(36)}`;
    }

    const launchTimer = timing();
    startLaunch(async () => {
      if (planRequired) {
        // Approve and start the analysis now; completion waits for a plan on the next screen.
        try {
          const approved = await approveOnboardingAndStartAnalysisAction(brandId, {
            idempotencyKey: launchKeyRef.current ?? undefined,
          });
          if (!approved.success) throw new Error(approved.error);
          await navigate(PLAN_SCREEN);
        } catch (error) {
          show({
            title: tUi('m_e6c7d3d651'),
            description: error instanceof Error ? uiErrorMessage(error) : tUi('m_83a6fd7b78'),
            variant: 'error',
          });
        }
        launchInFlightRef.current = false;
        return;
      }
      try {
        const launched = await approveAndLaunchOnboardingAction(brandId, {
          idempotencyKey: launchKeyRef.current ?? undefined,
        });
        if (!launched.success) throw new Error(launched.error);
        useBrandProfileRevealCache.getState().invalidateBrand(brandId);
        trackOnboardingEvent('onboarding_launch_succeeded', {
          duration_ms: launchTimer.sinceStart(),
          integration_count: integrationCount,
        });
        router.push('/dashboard');
      } catch (error) {
        launchInFlightRef.current = false;
        trackOnboardingEvent('onboarding_launch_failed', {
          duration_ms: launchTimer.sinceStart(),
          message: error instanceof Error ? uiErrorMessage(error) : tUi('m_e5fd9aa24c'),
        });
        show({
          title: tUi('m_b9b4bbde58'),
          description: error instanceof Error ? uiErrorMessage(error) : tUi('m_83a6fd7b78'),
          variant: 'error',
        });
      }
    });
  };

  // Flag-on path: leaving Brand DNA approves the profile + kicks the background
  // strategic analysis (so competitor analysis is computing), then advances to
  // the inspirations screen. Onboarding is NOT marked complete until the finale.
  //
  // Competitor organic posts come from Meta Business Discovery, which requires the
  // brand's own Instagram account to be connected. Without it the inspirations
  // screen has no organic data to show, so we skip it gracefully and go straight
  // to the brand-guided generation screen (which only needs the brand guidelines).
  // Held while a design system is being read — see DocumentsScreen for why.
  const [designSystemBusy, setDesignSystemBusy] = useState(false);
  // Same contract, one step later: a catalog import in flight holds Continue, because
  // advancing mid-import unmounts the only place the per-row report is shown.
  const [catalogBusy, setCatalogBusy] = useState(false);

  const handleContinueToInspirations = () => {
    const integrationCount = Math.max(assignedAccountIds.length, countSelectedAccounts(state));
    trackOnboardingEvent('onboarding_launch_clicked', {
      integration_count: integrationCount,
      confirmed: true,
    });
    const idempotencyKey = ensureLaunchKey();
    const skipInspirations = !hasConnectedInstagram(state);
    startLaunch(async () => {
      try {
        const approved = await approveOnboardingAndStartAnalysisAction(brandId, { idempotencyKey });
        if (!approved.success) throw new Error(approved.error);
        if (skipInspirations) {
          trackOnboardingEvent('onboarding_inspirations_skipped', {
            reason: 'no_connected_instagram',
          });
        }
        await navigate(skipInspirations ? 7 : 6);
      } catch (error) {
        show({
          title: tUi('m_e6c7d3d651'),
          description: error instanceof Error ? uiErrorMessage(error) : tUi('m_83a6fd7b78'),
          variant: 'error',
        });
      }
    });
  };

  // With billing live, the finale leads to "Choose your plan" instead of completing.
  const handleContinueToPlan = () => {
    startLaunch(async () => {
      try {
        await updateState({ emailReportOptIn: emailReportOptInRef.current });
        await navigate(PLAN_SCREEN);
      } catch (error) {
        show({
          title: tUi('m_e6c7d3d651'),
          description: error instanceof Error ? uiErrorMessage(error) : tUi('m_83a6fd7b78'),
          variant: 'error',
        });
      }
    });
  };

  // Flag-on path: the finale's final CTA only completes onboarding + routes; the
  // approve/analysis already ran when leaving Brand DNA.
  const handleFinishToDashboard = (staffSkip = false) => {
    const launchTimer = timing();
    startLaunch(async () => {
      try {
        // Drain any in-flight switch mutation through the serialized queue before
        // completion. Otherwise a fast toggle + Finish click can persist completedAt
        // while the previous email preference is still in flight.
        await updateState({ emailReportOptIn: emailReportOptInRef.current });
        const completed = await completeOnboardingAction(
          brandId,
          staffSkip ? { staffSkip: true } : undefined,
        );
        if (!completed.success) throw new Error(completed.error);
        useBrandProfileRevealCache.getState().invalidateBrand(brandId);
        trackOnboardingEvent('onboarding_launch_succeeded', {
          duration_ms: launchTimer.sinceStart(),
          integration_count: Math.max(assignedAccountIds.length, countSelectedAccounts(state)),
        });
        router.push('/dashboard');
      } catch (error) {
        trackOnboardingEvent('onboarding_launch_failed', {
          duration_ms: launchTimer.sinceStart(),
          message: error instanceof Error ? uiErrorMessage(error) : tUi('m_e5fd9aa24c'),
        });
        show({
          title: tUi('m_b9b4bbde58'),
          description: error instanceof Error ? uiErrorMessage(error) : tUi('m_83a6fd7b78'),
          variant: 'error',
        });
      }
    });
  };

  // Leaving Brand DNA approves the profile, and the Backend refuses (409) while the preview still
  // runs. A click during the preview waits for it and then continues on its own.
  const [continueQueued, setContinueQueued] = useState(false);
  const previewStatus = jobs.agentPreview.status;
  const leaveDnaRef = useRef(handleContinueToInspirations);
  leaveDnaRef.current = INSPIRATIONS_ENABLED ? handleContinueToInspirations : handleLaunch;
  const handleLeaveDna = () => {
    if (previewStatus === 'running') setContinueQueued(true);
    else leaveDnaRef.current();
  };
  useEffect(() => {
    if (!continueQueued) return;
    if (screen !== 5) {
      setContinueQueued(false);
      return;
    }
    if (previewStatus === 'running') return;
    setContinueQueued(false);
    if (previewStatus === 'done') {
      leaveDnaRef.current();
      return;
    }
    show({
      title: tUi('brand_dna_didn_t_finish_f492b57'),
      description: tUi('retry_the_analysis_above_then_continue_cf7a88c'),
      variant: 'error',
    });
  }, [continueQueued, previewStatus, screen, show, tUi]);

  const analyzeIntake = async (snapshot: OnboardingState, force = false): Promise<boolean> => {
    const intake = snapshot.intake;
    if (!intake || intakeDocumentsProcessing(snapshot)) return false;
    if (intake.kind === 'documents' && !readyIntakeDocuments(snapshot).length) return false;
    const initialGeneration = analysisGenerationRef.current;
    const existingKey = await intakeInputKey(snapshot);
    if (initialGeneration !== analysisGenerationRef.current) return false;
    // After a reload, a preview for this exact input already has a run, which the Brand DNA screen
    // resumes by id. Re-reading the source here only risks a failed read sending the user back to
    // the first step.
    if (
      !force &&
      lastStartedKeyRef.current === null &&
      snapshot.previewRequest?.runId &&
      snapshot.previewRequest.inputKey === existingKey
    )
      return true;
    if (
      !force &&
      lastStartedKeyRef.current === existingKey &&
      (jobs.scrape.status === 'running' || ['running', 'done'].includes(jobs.agentPreview.status))
    )
      return true;
    lastStartedKeyRef.current = existingKey;
    const generation = ++analysisGenerationRef.current;
    setSourceError(null);
    useBrandProfileRevealCache.getState().invalidateBrand(brandId);
    const userId = (await getSessionUser())?.id;
    if (!userId || generation !== analysisGenerationRef.current) return false;
    let source: OnboardingSourceResponse | null = null;
    const sourceUrl = intakeSourceUrl(intake);
    if (sourceUrl) {
      if (sourceRef.current?.url === sourceUrl.url && !force) {
        source = sourceRef.current.value;
      } else {
        let sourceFailure: string | null = null;
        source = await start('scrape', async (signal) => {
          try {
            return await readOnboardingSource(brandId, sourceUrl.url, signal);
          } catch (error) {
            sourceFailure = error instanceof Error ? uiErrorMessage(error) : tUi('m_5da20ba082');
            throw error;
          }
        });
        if (generation !== analysisGenerationRef.current) return false;
        if (!source && sourceUrl.required) {
          setSourceError(sourceFailure ?? tUi('m_a1e04bb0d2'));
          await navigate(0);
          return false;
        }
        if (source) sourceRef.current = { url: sourceUrl.url, value: source };
      }
    }
    const scrape = source?.kind === 'web' ? source.scrape : null;
    const brandName =
      intake.kind === 'website'
        ? resolveSafeBrandName({
            scrapeTitle: scrape?.title,
            fallbackName: intake.brand_name,
            url: intake.url ?? '',
          })
        : intake.brand_name;
    const nextIntake = { ...intake, brand_name: brandName };
    const nextState: OnboardingState = {
      ...snapshot,
      intake: nextIntake,
      brand: { ...snapshot.brand, name: brandName, website: scrape?.url ?? snapshot.brand.website },
    };
    const inputKey = await intakeInputKey(nextState);
    if (generation !== analysisGenerationRef.current) return false;
    if (scrape) setDomain(scrape.url);
    await updateState({
      intake: nextIntake,
      brand: { name: brandName, ...(scrape ? { website: scrape.url } : {}) },
      previewRequest: { inputKey, runId: null },
    });
    if (generation !== analysisGenerationRef.current) return false;
    lastStartedKeyRef.current = inputKey;
    trackOnboardingEvent('onboarding_agent_preview_started', { source_kind: intake.kind });
    const previousBuckets = bucketsOf(jobs.agentPreview.data);
    let previewRejected = false;
    void start('agentPreview', (signal) =>
      runAgentPreview(
        {
          brandId,
          userId,
          brandName,
          websiteUrl: nextState.brand.website ?? '',
          voiceTags: snapshot.brand.brandVoiceTags ?? [],
          intake: nextIntake,
          description: intake.description,
          instagramProfile: source?.kind === 'instagram' ? source.instagram_profile : null,
          facebookProfile: source?.kind === 'facebook' ? source.facebook_profile : null,
          documentIds: readyIntakeDocuments(snapshot).map((doc) => doc.id),
          scrape,
          inputKey,
          onRunId: (runId) => {
            if (generation === analysisGenerationRef.current)
              void updateState({ previewRequest: { inputKey, runId } });
          },
          onUpdate: (next) => {
            if (generation === analysisGenerationRef.current) patch('agentPreview', next);
          },
        },
        signal,
      ).catch((error: unknown) => {
        if (!signal.aborted) previewRejected = true;
        throw error;
      }),
    ).then((outcome) => {
      if (generation !== analysisGenerationRef.current) return;
      if (!outcome && previewRejected) {
        // The request was refused or failed before any results: keep what the person had.
        void resultsAfterRejectedRun(previousBuckets, brandId).then((kept) => {
          if (generation === analysisGenerationRef.current) patch('agentPreview', kept);
        });
      }
      if (outcome) {
        useBrandProfileRevealCache.getState().write(brandId, inputKey, {
          buckets: outcome.buckets,
          scrape,
          runId: outcome.runId,
          inputHash: inputKey,
        });
        trackOnboardingEvent('onboarding_agent_preview_completed', {
          source_kind: intake.kind,
          has_voice: Boolean(outcome.buckets.voice),
          has_audience: Boolean(outcome.buckets.audience),
          has_business: Boolean(outcome.buckets.business),
        });
      } else trackOnboardingEvent('onboarding_agent_preview_failed', { source_kind: intake.kind });
    });
    return true;
  };

  const handleIntakeSubmit = async (intake: OnboardingIntake) => {
    ++analysisGenerationRef.current;
    reset();
    lastStartedKeyRef.current = null;
    sourceRef.current = null;
    prewarmedRef.current = false;
    setSourceError(null);
    const website = state.brand.website;
    setDomain(intake.kind === 'website' ? (intake.url ?? '') : (website ?? ''));
    await updateState({
      intake,
      preview: null,
      previewRequest: null,
      brand: { name: intake.brand_name },
    });
    if (!(await navigate(1))) return;
    if (intake.kind !== 'documents')
      await analyzeIntake({
        ...state,
        intake,
        brand: { ...state.brand, name: intake.brand_name, website },
      });
  };

  const handleDocumentsContinue = async () => {
    if (state.intake && !(await analyzeIntake(state))) return;
    await navigate(2);
  };

  const handleScrapeRetry = () => {
    if (state.intake) void handleIntakeSubmit(state.intake);
    else if (domain)
      void handleIntakeSubmit({
        kind: 'website',
        url: domain,
        brand_name: state.brand.name || tUi('m_187a8ec637'),
        description: null,
      });
  };

  const handleAgentRerun = () => {
    prewarmedRef.current = false;
    const intake =
      state.intake ??
      (domain
        ? {
            kind: 'website' as const,
            url: domain,
            brand_name: state.brand.name || tUi('m_187a8ec637'),
            description: null,
          }
        : null);
    if (intake) void analyzeIntake({ ...state, intake }, true);
  };

  const steps = useMemo(
    () => [
      {
        id: 'website' as const,
        label: tUi('m_db92cb9d1f'),
        description: tUi('m_61d994c267'),
        state: stepState(screen, 0),
      },
      {
        id: 'documents' as const,
        label: tUi('m_687c82861c'),
        description: tUi('m_3c74052167'),
        state: stepState(screen, 1),
      },
      {
        id: 'catalog' as const,
        label: tUi('m_fe0a091fdb'),
        description: tUi('m_31607627b6'),
        state: stepState(screen, 2),
      },
      {
        id: 'integrations' as const,
        label: tUi('m_7499c1cc20'),
        description: tUi('m_4a92e5a916'),
        state: stepState(screen, 3),
      },
      {
        id: 'invites' as const,
        label: tUi('m_0f45901e5b'),
        description: tUi('m_0550f98fc1'),
        state: stepState(screen, 4),
      },
      {
        id: 'dna' as const,
        label: tUi('m_087bbcc244'),
        description: tUi('m_d00209567a'),
        state: stepState(screen, 5),
      },
      ...(planRequired
        ? [
            {
              id: 'plan' as const,
              label: tUi('m_12a7bc47d4'),
              description: tUi('m_4c4784f5f3'),
              // The finale (screens 6–7) still belongs to Brand DNA; only the plan screen lights this.
              state: (screen === PLAN_SCREEN ? 'active' : 'pending') as StepperState,
            },
          ]
        : []),
    ],
    [screen, planRequired, tUi],
  );

  const onStepClick = (id: ShellPillId) => {
    if (id === 'website') void navigate(0);
    if (id === 'documents' && screen >= 1) void navigate(1);
    if (id === 'catalog' && screen >= 2) void navigate(2);
    if (id === 'integrations' && screen >= 3) void navigate(3);
    if (id === 'invites' && screen >= 4) void navigate(4);
    if (id === 'dna' && screen >= 5) void navigate(5);
  };

  const { hint, actions } = useBottomBar({
    screen,
    navigate,
    onChangeUrl: () => void navigate(0),
    onDocumentsContinue: handleDocumentsContinue,
    onLeaveDna: handleLeaveDna,
    continueQueued,
    planRequired,
    designSystemBusy,
    catalogBusy,
    inspirationsEnabled: INSPIRATIONS_ENABLED,
    launching,
  });

  const agentRaw = jobs.agentPreview.data;
  const agentBuckets = bucketsOf(agentRaw);
  const readinessLoading = jobs.agentPreview.status === 'running';
  const analysisError = jobs.agentPreview.status === 'error' ? jobs.agentPreview.error : null;

  useEffect(() => {
    trackOnboardingEvent('onboarding_step_viewed', { screen });
  }, [screen]);

  useEffect(() => {
    if (screen !== 5) return;
    if (state.intake) {
      let cancelled = false;
      void (async () => {
        if (intakeDocumentsProcessing(state)) return;
        const inputKey = await intakeInputKey(state);
        if (cancelled || lastStartedKeyRef.current === inputKey) return;
        const saved = state.previewRequest;
        const cached = useBrandProfileRevealCache.getState().read(brandId, inputKey);
        if (cached && saved?.inputKey === inputKey) {
          lastStartedKeyRef.current = inputKey;
          await start('agentPreview', () =>
            Promise.resolve({ runId: cached.runId, buckets: cached.buckets, inputKey }),
          );
          return;
        }
        if (saved?.inputKey === inputKey && saved.runId) {
          lastStartedKeyRef.current = inputKey;
          const generation = ++analysisGenerationRef.current;
          await start('agentPreview', (signal) =>
            runAgentPreview(
              {
                brandId,
                userId: '',
                brandName: state.brand.name,
                websiteUrl: domain,
                voiceTags: state.brand.brandVoiceTags,
                intake: state.intake,
                inputKey,
                resumeRunId: saved.runId,
                onUpdate: (next) => {
                  if (generation === analysisGenerationRef.current) patch('agentPreview', next);
                },
              },
              signal,
            ),
          );
          return;
        }
        if (!cancelled) await analyzeIntake(state);
      })();
      return () => {
        cancelled = true;
      };
    }
    if (jobs.agentPreview.status !== 'idle') return;
    if (!domain) return;

    let cancelled = false;
    void (async () => {
      const cached = useBrandProfileRevealCache.getState().read(brandId, domain);
      if (cached) {
        trackOnboardingEvent('onboarding_reveal_cache_hit', {
          brand_id: brandId,
          cached_age_ms: Date.now() - cached.cachedAt,
        });
        if (cancelled) return;
        if (cached.scrape) {
          void start('scrape', () => Promise.resolve(cached.scrape!));
        }
        await start('agentPreview', () =>
          Promise.resolve({ runId: cached.runId, buckets: cached.buckets }),
        );
        return;
      }
      trackOnboardingEvent('onboarding_reveal_cache_miss', { brand_id: brandId });

      let latest: Awaited<ReturnType<typeof fetchPreviewLatest>> = null;
      try {
        latest = await fetchPreviewLatest(brandId);
      } catch (error) {
        console.warn('[onboarding] fetchPreviewLatest failed', error);
        return;
      }
      if (cancelled || !latest) return;

      if (latest.status === 'running') {
        trackOnboardingEvent('onboarding_step_viewed', { screen: 5, resumed: true });
        await start('agentPreview', (signal) =>
          runAgentPreview(
            {
              brandId,
              userId: state.members[0]?.id ?? '',
              brandName: state.brand.name || tUi('m_992d3dcc44'),
              websiteUrl: domain,
              voiceTags: state.brand.brandVoiceTags ?? [],
              scrape: null,
              resumeRunId: latest!.run_id,
              onUpdate: (next) => patch('agentPreview', next),
            },
            signal,
          ),
        );
        return;
      }

      if (latest.status === 'completed' || latest.status === 'partial') {
        try {
          const snapshot = await fetchPreviewSnapshot(latest.run_id);
          if (cancelled || !snapshot?.result) return;
          // Seed via the shared merge so the scorer-lane outputs (per-section
          // audit scores + readiness) on the persisted snapshot are surfaced —
          // a manual field copy here used to drop audits entirely.
          const buckets = seedBucketsFromSnapshot(snapshot.result);
          await start('agentPreview', () => Promise.resolve({ runId: latest!.run_id, buckets }));
        } catch (error) {
          console.warn('[onboarding] fetchPreviewSnapshot failed', error);
        }
        return;
      }

      if (latest.status === 'failed') {
        let errorMessage: string | undefined;
        try {
          const snapshot = await fetchPreviewSnapshot(latest.run_id);
          errorMessage = snapshot?.error?.message;
        } catch (error) {
          console.warn('[onboarding] fetchPreviewSnapshot failed', error);
        }
        if (cancelled) return;
        trackOnboardingEvent('onboarding_agent_preview_failed', {
          brand_id: brandId,
          run_id: latest.run_id,
          resumed: true,
          message: errorMessage ?? tUi('m_a90ae1361b'),
        });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    screen,
    jobs.agentPreview.status,
    domain,
    brandId,
    start,
    patch,
    state.brand.brandVoiceTags,
    state.brand.name,
    state.members,
    state.intake,
    state.documents,
    state.previewRequest,
    tUi,
  ]);

  useEffect(() => {
    if (jobs.agentPreview.status !== 'done') return;
    if (!state.catalogCompleted) return;
    if (prewarmedRef.current) return;
    prewarmedRef.current = true;
    router.prefetch('/dashboard');
    // Prepare Elements after catalog selection; creatives wait for inspiration selection.
    if (INSPIRATIONS_ENABLED) {
      const kit = {
        colors: state.brand.colors ?? [],
        typography: state.brand.typography ?? { primary: null, secondary: null },
        logoPath: state.brand.logoPath ?? null,
      };
      void (async () => {
        try {
          await persistOnboardingBrandKit({ brandId, ...kit });
          await prepareOnboardingStarter(brandId);
        } catch (error) {
          console.warn('[onboarding] creative prewarm failed', error);
        }
      })();
    }
  }, [jobs.agentPreview.status, brandId, router, state.brand, state.catalogCompleted]);

  return (
    <OnboardingShell
      steps={steps}
      onStepClick={onStepClick}
      bottomHint={hint}
      bottomActions={actions}
      onStartOver={handleStartOver}
      startOverDisabled={resetting || launching}
      headerRight={<OnboardingBrandSwitcher currentBrandName={state.brand.name} />}
    >
      <ConfirmDialog
        open={confirmingLaunchWithoutAccounts}
        onOpenChange={setConfirmingLaunchWithoutAccounts}
        title={tUi('m_3669008365')}
        description={tUi('m_84a1a9968b')}
        cancelLabel={tUi('m_77dfd2135f')}
        confirmLabel={tUi('m_134a76bbb1')}
        onConfirm={() => handleLaunch(true)}
        onCancel={() =>
          trackOnboardingEvent('onboarding_launch_clicked', {
            integration_count: 0,
            confirmed: false,
          })
        }
      />
      <AnimatePresence mode="wait" custom={directionRef.current}>
        <motion.div
          key={screen}
          custom={directionRef.current}
          variants={swipeVariants}
          initial="enter"
          animate="center"
          exit="exit"
          transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
          className="flex flex-1 flex-col"
        >
          {screen === 0 ? (
            <UrlScreen
              defaultUrl={domain || defaultUrl}
              defaultIntake={state.intake}
              defaultBrandName={state.brand.name}
              onSubmit={(intake, files) => {
                setPendingFiles(files ?? []);
                return handleIntakeSubmit(intake);
              }}
              error={sourceError}
              onRetry={handleScrapeRetry}
              retrying={jobs.scrape.status === 'running'}
            />
          ) : screen === 1 ? (
            <DocumentsScreen
              totalSteps={totalSteps}
              brandId={brandId}
              onDesignSystemBusyChange={setDesignSystemBusy}
              initialFiles={pendingFiles}
              onInitialFilesTaken={() => setPendingFiles([])}
            />
          ) : screen === 2 ? (
            <CatalogScreen totalSteps={totalSteps} onBusyChange={setCatalogBusy} />
          ) : screen === 3 ? (
            <IntegrationsScreen onAdvance={() => void navigate(4)} />
          ) : screen === 4 ? (
            <InvitesScreen totalSteps={totalSteps} />
          ) : screen === 5 ? (
            <AnalysisErrorContext.Provider value={analysisError}>
              <BrandDnaScreen
                agentBuckets={agentBuckets}
                readinessLoading={readinessLoading}
                analysisError={analysisError}
                onRetry={handleAgentRerun}
              />
            </AnalysisErrorContext.Provider>
          ) : screen === 6 ? (
            <CompetitorInspirationsScreen
              brandId={brandId}
              selected={selectedInspiration}
              onSelect={(selection) => void updateState({ selectedInspiration: selection })}
              onContinue={() => void navigate(7)}
              onBack={() => void navigate(5)}
            />
          ) : screen === 7 ? (
            <InspirationGenerationScreen
              brandId={brandId}
              onFinish={planRequired ? handleContinueToPlan : () => handleFinishToDashboard()}
              finishLabel={planRequired ? 'Choose your plan →' : undefined}
              finishing={launching}
              onBack={() => void navigate(hasConnectedInstagram(state) ? 6 : 5)}
              emailReportOptIn={state.emailReportOptIn ?? true}
              onEmailReportOptInChange={(value) => {
                emailReportOptInRef.current = value;
                void updateState({ emailReportOptIn: value });
              }}
              selectedInspiration={selectedInspiration}
            />
          ) : (
            <PlanScreen
              brandId={brandId}
              onBack={() => void navigate(INSPIRATIONS_ENABLED ? 7 : 5)}
              onComplete={() => handleFinishToDashboard()}
              onStaffSkip={staff ? () => handleFinishToDashboard(true) : undefined}
              completing={launching}
            />
          )}
        </motion.div>
      </AnimatePresence>
      {welcomeVisible ? <WelcomeScreen onDismiss={() => setWelcomeVisible(false)} /> : null}
    </OnboardingShell>
  );
}

// The brand has a usable Instagram connection (enables Meta Business Discovery
// for competitor organic posts) if the IG connection is marked connected, has any
// resolved accounts, or carries assigned Meta integration ids. IG OAuths through
// Meta, so selectableAssetsMerge tracks those integration ids under "instagram".
function hasConnectedInstagram(state: OnboardingState): boolean {
  const ig = state.connections.instagram;
  if (!ig) return false;
  return ig.connected || ig.accounts.length > 0 || ig.integrationIds.length > 0;
}

function countSelectedAccounts(state: OnboardingState): number {
  let count = 0;
  for (const conn of Object.values(state.connections)) {
    for (const account of conn.accounts ?? []) {
      if (account.selected) count += 1;
    }
  }
  return count;
}

function stepState(screen: ScreenIndex, pillIndex: 0 | 1 | 2 | 3 | 4 | 5): StepperState {
  if (pillIndex < screen) return 'done';
  if (pillIndex === screen) return 'active';
  return 'pending';
}

function useBottomBar({
  screen,
  navigate,
  onChangeUrl,
  onDocumentsContinue,
  onLeaveDna,
  continueQueued,
  inspirationsEnabled,
  planRequired,
  launching,
  designSystemBusy,
  catalogBusy,
}: {
  screen: ScreenIndex;
  navigate: (next: ScreenIndex) => Promise<boolean>;
  onChangeUrl: () => void;
  onDocumentsContinue: () => Promise<void>;
  /** Approves Brand DNA and moves on; waits for a running preview first. */
  onLeaveDna: () => void;
  continueQueued: boolean;
  inspirationsEnabled: boolean;
  planRequired: boolean;
  launching: boolean;
  designSystemBusy: boolean;
  catalogBusy: boolean;
}) {
  const tUi = useTranslations('onboarding');

  const { jobs } = useBackgroundJobs();
  const { state } = useOnboarding();
  const documentsBusy = designSystemBusy || intakeDocumentsProcessing(state);
  const needsDocuments =
    state.intake?.kind === 'documents' && readyIntakeDocuments(state).length === 0;
  const dnaReady = jobs.agentPreview.status === 'done';

  if (screen === 0) {
    return { hint: '', actions: null };
  }
  if (screen === 1) {
    return {
      hint: documentsBusy ? tUi('m_cc50cce5b7') : tUi('m_2b9e84eb68'),
      actions: (
        <>
          <Button variant="outline" size="sm" onClick={onChangeUrl}>
            {tUi('m_6f272a275f')}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void onDocumentsContinue()}
            disabled={documentsBusy || needsDocuments}
          >
            {tUi('m_6fc09607ae')}
          </Button>
          <Button
            variant="default"
            size="sm"
            onClick={() => void onDocumentsContinue()}
            disabled={documentsBusy || needsDocuments}
          >
            {documentsBusy ? tUi('m_9a0ed46ccd') : tUi('m_6c447f2c76')}
          </Button>
        </>
      ),
    };
  }
  if (screen === 2) {
    return {
      hint: catalogBusy ? tUi('m_654588f9e7') : tUi('m_791fce8034'),
      actions: (
        <>
          <Button variant="outline" size="sm" onClick={() => void navigate(1)}>
            {tUi('m_c32ae9f4a7')}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            data-testid="catalog-skip"
            onClick={() => void navigate(3)}
            disabled={catalogBusy}
          >
            {tUi('m_6fc09607ae')}
          </Button>
          <Button
            variant="default"
            size="sm"
            data-testid="catalog-continue"
            onClick={() => void navigate(3)}
            disabled={catalogBusy}
          >
            {catalogBusy ? tUi('m_820599da89') : tUi('m_6c447f2c76')}
          </Button>
        </>
      ),
    };
  }
  if (screen === 3) {
    return {
      hint: '',
      actions: (
        <>
          <Button variant="outline" size="sm" onClick={() => void navigate(2)}>
            {tUi('m_c32ae9f4a7')}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => void navigate(4)}>
            {tUi('m_6fc09607ae')}
          </Button>
          <Button variant="default" size="sm" onClick={() => void navigate(4)}>
            {tUi('m_6c447f2c76')}
          </Button>
        </>
      ),
    };
  }
  if (screen === 4) {
    return {
      hint: tUi('m_6d55061579'),
      actions: (
        <>
          <Button variant="outline" size="sm" onClick={() => void navigate(3)}>
            {tUi('m_c32ae9f4a7')}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => void navigate(5)}>
            {tUi('m_6fc09607ae')}
          </Button>
          <Button variant="default" size="sm" onClick={() => void navigate(5)}>
            {dnaReady ? tUi('m_d1f7ce816e') : tUi('m_6c447f2c76')}
          </Button>
        </>
      ),
    };
  }
  if (screen === 5) {
    const idleLabel = inspirationsEnabled
      ? tUi('m_6c447f2c76')
      : planRequired
        ? tUi('m_0a33189eb8')
        : tUi('m_d3e6a40b88');
    return {
      hint: continueQueued ? tUi('continuing_as_soon_as_your_brand_dna_is_ready_c6b981c') : '',
      actions: (
        <Button
          variant={inspirationsEnabled ? 'default' : 'success'}
          size="sm"
          onClick={onLeaveDna}
          disabled={launching || continueQueued}
          aria-busy={launching || continueQueued}
        >
          {continueQueued ? (
            <>
              <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden />
              {tUi('finishing_your_brand_dna_9c46865')}
            </>
          ) : launching ? (
            inspirationsEnabled ? (
              tUi('m_0b1d6c0b1a')
            ) : (
              tUi('m_1eddefabbe')
            )
          ) : (
            idleLabel
          )}
        </Button>
      ),
    };
  }
  // Screens 6 (inspirations), 7 (generation) and 8 (plan) render their own footer CTAs.
  return { hint: '', actions: null };
}
