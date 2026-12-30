'use client';

import { motion } from 'motion/react';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useId, useRef, useState, useTransition } from 'react';
import {
  approveAndLaunchOnboardingAction,
  approveOnboardingAndStartAnalysisAction,
  completeOnboardingAction,
  fetchOnboardingStateAction,
} from '@/app/[locale]/onboarding/actions';
import { LanguageSelector } from '@/components/i18n/LanguageSelector';
import { ArrowLeft, Languages } from '@/components/icons';
import {
  changedDocuments,
  type DriveQueueItem,
  GoogleDriveImportButton,
} from '@/components/integrations/google-drive';
import {
  OnboardingProvider,
  useOnboarding,
} from '@/components/onboarding/providers/OnboardingContext';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/components/ui/ToastProvider';
import { useUiErrorMessage } from '@/i18n/errors';
import { fetchPreviewLatest } from '@/lib/onboarding/agentClient';
import {
  intakeDocumentsProcessing,
  intakeInputKey,
  readyIntakeDocuments,
} from '@/lib/onboarding/intake';
import { PLAN_SCREEN, resumeScreenFor } from '@/lib/onboarding/resumeScreen';
import type { OnboardingState } from '@/lib/onboarding/state';
import { timing, trackOnboardingEvent } from '@/lib/onboarding/telemetry';
import type { UniversalIntakeInput, UniversalIntakeResult } from '@/lib/onboarding/universalIntake';
import { cn } from '@/lib/utils';
import { knownBrandName } from './brandName';
import { StarterDirectionPicker } from './direction';
import { clearDrafts, DraftProvider, draftScope } from './drafts';
import { useBusinessChoice } from './flow/businessChoice';
import { CreativeGuide } from './flow/CreativeGuide';
import { FlowActions, hasFlowActions } from './flow/FlowActions';
import { usePostsOutcome } from './flow/postsOutcome';
import { useStarterPosts } from './flow/useStarterPosts';
import { OnboardingBrandSwitcher } from './OnboardingBrandSwitcher';
import { OnboardingShell } from './OnboardingShell';
import { StarterCreations, useStarterCreations } from './StarterKitResults';
import { BrandMaterials } from './screens/BrandMaterials';
import { BrandReviewScreen } from './screens/BrandReviewScreen';
import { ConnectAccounts } from './screens/ConnectAccounts';
import { PlanScreen } from './screens/PlanScreen';
import { STAGE_HEADING, UrlScreen } from './screens/UrlScreen';
import { runAgentPreview } from './state/agentPreview';
import { BackgroundJobsProvider, useBackgroundJobs } from './state/BackgroundJobsProvider';
import { JobPersistor } from './state/JobPersistor';
import { type BrandDiscovery, useBrandDiscovery } from './state/useBrandDiscovery';
import { useStepNavigation } from './state/useStepNavigation';

/** The saved step a brand sits on while its workspace is open. Never shown to the customer. */
const WORKSPACE_STEP = 5;

/** The drafts of the brand's own fields. A note or a link being typed holds nothing up. */
const BRAND_DRAFTS = ['name', 'overview', 'audience'];

/** In px, because our rem is smaller than 16px. Below lg every button is at least a fingertip. */
const TOUCH_TARGETS =
  'max-lg:[&_:is([data-slot=button],[data-slot$=-trigger])]:min-h-[44px] max-lg:[&_:is([data-slot=button],[data-slot$=-trigger])]:min-w-[44px]';

type OnboardingExperienceProps = {
  brandId: string;
  initialState: OnboardingState;
  /** Whose drafts this tab may show, and the address a new brand is named after. */
  accountId: string;
  accountEmail: string | null;
  /** Billing is live and the brand holds no product yet, so checkout comes before going in. */
  planRequired: boolean;
  /** Continuum staff may skip checkout; the completion action re-verifies server-side. */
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
  accountId,
  accountEmail,
  planRequired,
  staff,
}: OnboardingExperienceProps) {
  const tUi = useTranslations('onboarding');
  const uiErrorMessage = useUiErrorMessage();
  const router = useRouter();
  const { show } = useToast();
  const { brandId, state, updateState, resetState, reloadState, isPending } = useOnboarding();
  const { reset } = useBackgroundJobs();
  const { screen, navigate, startOver } = useStepNavigation(
    notStarted(initialState) ? 0 : resumeScreenFor(initialState, planRequired),
  );
  const stage = screen === 0 ? 'intake' : screen === PLAN_SCREEN ? 'plan' : 'workspace';

  const discovery = useBrandDiscovery();
  const fallbackName = tUi('m_992d3dcc44');
  const name = knownBrandName(state, accountEmail);
  // Naming the business settles which one it is, also when none of the ones found is theirs.
  const candidates = state.correctedFields.includes('name') ? [] : discovery.candidates;
  const documentsProcessing = intakeDocumentsProcessing(state);

  const { documentsRead, incorporating } = useDocumentsInRun(discovery, stage !== 'intake');
  const starter = useStarterPosts(stage !== 'intake');
  const creations = useStarterCreations(starter.run);
  const posts = usePostsOutcome(starter.run, creations);

  // Measure from an actual user action. A resumed workspace has no local start time.
  const searchTimer = useRef<ReturnType<typeof timing> | null>(null);
  const postTimer = useRef<ReturnType<typeof timing> | null>(null);
  const firstLoaded = useRef(false);
  useEffect(() => {
    if (stage !== 'workspace' || !discovery.usable || !searchTimer.current) return;
    trackOnboardingEvent('onboarding_first_finding', {
      duration_ms: searchTimer.current.sinceStart(),
    });
    searchTimer.current = null;
  }, [stage, discovery.usable]);
  useEffect(() => {
    if (!posts?.loaded || !postTimer.current) return;
    const duration_ms = postTimer.current.sinceStart();
    if (!firstLoaded.current) {
      firstLoaded.current = true;
      trackOnboardingEvent('onboarding_first_post_loaded', { duration_ms });
    }
    if (posts.loaded === posts.total) {
      postTimer.current = null;
      trackOnboardingEvent('onboarding_all_posts_loaded', { duration_ms });
    }
  }, [posts?.loaded, posts?.total]);

  const scope = draftScope(accountId, brandId);
  const [unsaved, handleUnsaved] = useFlags();
  const [holdingFiles, handleHoldingFiles] = useFlags();

  const choice = useBusinessChoice();
  const [reviewing, setReviewing] = useState(false);
  const [lookingBack, setLookingBack] = useState(false);
  const editing = BRAND_DRAFTS.some((field) => unsaved.has(field));
  // Photos are offered only for a business they said is theirs, as it is saved.
  const view = starter.run
    ? 'posts'
    : choice.confirmed &&
        candidates.length === 0 &&
        starter.known &&
        !starter.used &&
        !lookingBack &&
        !editing
      ? 'direction'
      : 'confirm';
  const place = stage === 'workspace' ? view : stage;

  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [designSystemBusy, setDesignSystemBusy] = useState(false);
  const [driveBusy, setDriveBusy] = useState(false);
  const [syncingDrive, setSyncingDrive] = useState(false);
  const [workBusy, setWorkBusy] = useState(false);
  const [entering, startEntering] = useTransition();
  const [resetting, startReset] = useTransition();
  const [enterQueued, setEnterQueued] = useState(false);
  const emailReportOptInRef = useRef(state.emailReportOptIn ?? true);
  const launchKeyRef = useRef<string | null>(null);

  useEffect(() => {
    trackOnboardingEvent('onboarding_step_viewed', { screen, view: place });
  }, [screen, place]);

  // What comes next takes focus, since the control that led there is gone.
  const panelRef = useRef<HTMLDivElement>(null);
  const postsRef = useRef<HTMLDivElement>(null);
  const shownPlace = useRef(place);
  useEffect(() => {
    const from = shownPlace.current;
    if (from === place) return;
    shownPlace.current = place;
    // A saved run can be found while they already type. Then nothing takes them away from it.
    const active = document.activeElement;
    if (active?.matches('input, textarea') && !active.closest('[hidden]')) return;
    if (from === 'direction' && place === 'posts') {
      postsRef.current?.focus();
      return;
    }
    Array.from(panelRef.current?.querySelectorAll('h1') ?? [])
      .find((heading) => !heading.closest('[hidden]'))
      ?.focus();
  }, [place]);

  const sayUnused = (result: UniversalIntakeResult) => {
    if (result.ok && result.unusedLinks.length > 0) {
      show({
        title: tUi('xpUnusedLinksTitle'),
        description: tUi('xpUnusedLinksBody', { links: result.unusedLinks.join(', ') }),
        variant: 'info',
      });
    }
  };

  const handleStart = async (input: UniversalIntakeInput, files: File[]) => {
    searchTimer.current = timing();
    postTimer.current = null;
    setPendingFiles(files);
    documentsRead();
    const result = await discovery.submit(input);
    if (result.ok) {
      sayUnused(result);
      void navigate(WORKSPACE_STEP);
    }
    return result;
  };

  const handleAdd = async (input: UniversalIntakeInput) => {
    documentsRead();
    const result = await discovery.add(input);
    sayUnused(result);
    return result;
  };

  const handleDriveFinished = useCallback(
    (items: readonly DriveQueueItem[]) => {
      if (!changedDocuments(items)) return;
      setSyncingDrive(true);
      fetchOnboardingStateAction(brandId)
        .then(reloadState)
        .catch((error: unknown) =>
          console.warn('[onboarding] reload after Drive import failed', error),
        )
        .finally(() => setSyncingDrive(false));
    },
    [brandId, reloadState],
  );

  const fail = (title: string, error: unknown) =>
    show({
      title,
      description: error instanceof Error ? uiErrorMessage(error) : tUi('m_83a6fd7b78'),
      variant: 'error',
    });

  const handleStartOver = () => {
    startReset(async () => {
      // Best effort: the run is dropped here either way, and the reset replaces its draft.
      await discovery.cancel().catch(() => {});
      reset();
      setEnterQueued(false);
      launchKeyRef.current = null;
      try {
        await resetState();
      } catch (error) {
        fail(tUi('m_152b98be3a'), error);
        return;
      }
      clearDrafts(scope);
      setLookingBack(false);
      startOver();
    });
  };

  /** Runs what takes the customer into the product, and reports it. */
  const launch = (run: () => Promise<{ success: true } | { success: false; error: string }>) => {
    const launchTimer = timing();
    startEntering(async () => {
      try {
        // Through the serialized queue, so a switch flipped just before is saved first.
        await updateState({ emailReportOptIn: emailReportOptInRef.current });
        const launched = await run();
        if (!launched.success) throw new Error(launched.error);
        trackOnboardingEvent('onboarding_launch_succeeded', {
          duration_ms: launchTimer.sinceStart(),
        });
        router.push(
          posts?.loaded || posts?.outcome === 'slow' ? '/dashboard/starter-kit' : '/dashboard',
        );
      } catch (error) {
        trackOnboardingEvent('onboarding_launch_failed', {
          duration_ms: launchTimer.sinceStart(),
          message: error instanceof Error ? uiErrorMessage(error) : tUi('m_e5fd9aa24c'),
        });
        fail(tUi('m_b9b4bbde58'), error);
      }
    });
  };

  const enter = () => {
    launchKeyRef.current ??= crypto.randomUUID();
    const options = { idempotencyKey: launchKeyRef.current };
    trackOnboardingEvent('onboarding_launch_clicked', {
      confirmed: choice.confirmed || starter.run !== null,
      posts: posts?.outcome ?? 'none',
      posts_loaded: posts?.loaded ?? 0,
    });
    if (!planRequired) {
      launch(() => approveAndLaunchOnboardingAction(brandId, options));
      return;
    }
    startEntering(async () => {
      try {
        await updateState({ emailReportOptIn: emailReportOptInRef.current });
        const approved = await approveOnboardingAndStartAnalysisAction(brandId, options);
        if (!approved.success) throw new Error(approved.error);
        await navigate(PLAN_SCREEN);
      } catch (error) {
        fail(tUi('m_e6c7d3d651'), error);
      }
    });
  };

  // The Backend refuses to approve a brand it is still reading, so a click then waits its turn.
  const reading =
    pendingFiles.length > 0 ||
    workBusy ||
    driveBusy ||
    syncingDrive ||
    incorporating ||
    discovery.status === 'running' ||
    documentsProcessing ||
    designSystemBusy;
  const enterRef = useRef(enter);
  enterRef.current = enter;
  useEffect(() => {
    if (!enterQueued || reading) return;
    setEnterQueued(false);
    // After a failed read they decide: the alert offers a retry, and the button still works.
    // The reading may also have ended in a question about which business this is.
    if (stage === 'workspace' && discovery.status !== 'error' && candidates.length === 0)
      enterRef.current();
  }, [enterQueued, reading, stage, discovery.status, candidates.length]);

  const working = enterQueued || entering;
  const known = discovery.usable || Boolean(state.brand.overview);
  const nothingToRead =
    !state.intake ||
    (state.intake.kind === 'documents' && readyIntakeDocuments(state).length === 0);
  const readingOver =
    discovery.status === 'done' || (discovery.status === 'idle' && nothingToRead && !reading);
  // Nobody is held here by something of ours that did not work, or by having nothing to read.
  const postsUsed = starter.used && choice.confirmed && candidates.length === 0;
  const canSkipPosts =
    !starter.run &&
    (postsUsed ||
      starter.unreadable ||
      starter.refused ||
      discovery.status === 'error' ||
      (readingOver && !known));
  const flow = {
    planRequired,
    posts,
    canSkipPosts,
    onChoosePhotos:
      view === 'confirm' &&
      lookingBack &&
      choice.confirmed &&
      candidates.length === 0 &&
      !starter.used
        ? () => setLookingBack(false)
        : undefined,
    notice: enterQueued
      ? tUi('xpQueued')
      : postsUsed
        ? tUi('xpFlowPostsUsed')
        : view === 'confirm' && choice.confirmed && !lookingBack && editing && !isPending
          ? tUi('xpGuideUnsaved')
          : null,
    entering: working,
  };

  return (
    <DraftProvider scope={scope} onUnsaved={handleUnsaved} onHoldingFiles={handleHoldingFiles}>
      <OnboardingShell
        stage={stage}
        active={reading || posts?.outcome === 'making'}
        brand={{
          name: name ?? '',
          logoPath: state.brand.logoPath,
          colors: state.brand.colors,
          typography: state.brand.typography,
          facts: discovery.facts,
          sources: discovery.sources,
        }}
        saving={isPending}
        // Before the first answer nothing of theirs is stored, so there is nothing to call saved.
        saved={stage !== 'intake' && unsaved.size === 0}
        headerRight={
          <div className={cn('flex min-w-0 items-center gap-2 lg:gap-3', TOUCH_TARGETS)}>
            <LanguageMenu
              locked={
                holdingFiles.size > 0 ||
                pendingFiles.length > 0 ||
                designSystemBusy ||
                driveBusy ||
                syncingDrive
              }
            />
            <OnboardingBrandSwitcher currentBrandName={name ?? fallbackName} />
          </div>
        }
        onStartOver={stage === 'intake' ? undefined : handleStartOver}
        startOverDisabled={resetting || working}
        creations={
          starter.run ? (
            // biome-ignore lint/a11y/useSemanticElements: a fieldset is for form controls
            <div
              ref={postsRef}
              role="group"
              aria-label={tUi('xpCreationsTitle')}
              tabIndex={-1}
              className="outline-none"
            >
              <StarterCreations run={starter.run} view={creations} onRetry={starter.retry} />
            </div>
          ) : starter.unreadable ? (
            <div role="alert" className="space-y-2 text-sm text-foreground">
              <p>{tUi('m_8d61ae21c9')}</p>
              <Button variant="outline" size="sm" onClick={starter.reload}>
                {tUi('m_042c862e44')}
              </Button>
            </div>
          ) : undefined
        }
        actions={
          stage === 'workspace' && hasFlowActions(flow) ? (
            <div className={cn('w-full', TOUCH_TARGETS)}>
              <FlowActions
                {...flow}
                disabled={resetting || starter.deciding}
                onSeePosts={() => postsRef.current?.focus()}
                onEnter={() => (reading ? setEnterQueued(true) : enter())}
              />
            </div>
          ) : undefined
        }
      >
        <motion.div
          ref={panelRef}
          key={stage}
          className={TOUCH_TARGETS}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.2 }}
        >
          {stage === 'intake' ? (
            <UrlScreen
              defaultIntake={state.intake}
              fallbackName={fallbackName}
              documentCount={state.documents.filter((doc) => !doc.archivedAt).length}
              importing={driveBusy || syncingDrive}
              sources={
                <GoogleDriveImportButton
                  brandId={brandId}
                  documents={state.documents}
                  variant="ghost"
                  size="xs"
                  onFinished={handleDriveFinished}
                  onBusyChange={setDriveBusy}
                />
              }
              onSubmit={handleStart}
            >
              <div className="border-y border-border">
                <ConnectAccounts />
              </div>
            </UrlScreen>
          ) : stage === 'workspace' ? (
            <div className="flex min-w-0 flex-col gap-5" data-flow={view}>
              {/* Kept while they choose: it holds what they typed, and the way back to it. */}
              <div hidden={view === 'direction'} className={cn(view === 'posts' && 'order-last')}>
                {view === 'posts' && (
                  <button
                    type="button"
                    className="flex w-full items-center gap-2 border-t border-border py-3 text-sm text-muted-foreground hover:text-foreground"
                    aria-expanded={reviewing}
                    onClick={() => setReviewing(!reviewing)}
                  >
                    <ArrowLeft className="size-3.5" aria-hidden />
                    {tUi('xpFlowBack')}
                  </button>
                )}
                <div hidden={view === 'posts' && !reviewing}>
                  <BrandReviewScreen
                    discovery={discovery}
                    name={name}
                    fallbackName={fallbackName}
                    candidates={candidates}
                    onAdd={handleAdd}
                    confirmed={choice.confirmed || starter.run !== null}
                    onConfirm={() => {
                      setLookingBack(false);
                      void choice.confirm();
                    }}
                  />
                </div>
              </div>
              {view === 'direction' ? (
                <div className="space-y-8">
                  <div className="space-y-3">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="-ml-2.5"
                      disabled={starter.deciding || working}
                      onClick={() => setLookingBack(true)}
                    >
                      <ArrowLeft aria-hidden />
                      {tUi('xpFlowBack')}
                    </Button>
                    <h1 tabIndex={-1} className={cn(STAGE_HEADING, 'break-words outline-none')}>
                      {tUi('xpFlowPostsTitle')}
                    </h1>
                  </div>
                  <StarterDirectionPicker
                    brandId={brandId}
                    waiting={
                      syncingDrive ||
                      pendingFiles.length > 0 ||
                      workBusy ||
                      driveBusy ||
                      designSystemBusy ||
                      documentsProcessing ||
                      incorporating
                    }
                    referencesRevision={[
                      documentsKey(state),
                      discovery.status === 'done' ? state.previewRequest?.inputKey : '',
                    ]
                      .filter(Boolean)
                      .join(':')}
                    value={choice.direction}
                    onChange={(direction) => void choice.choose(direction)}
                    onDecide={async (decision) => {
                      if (!choice.id) return;
                      firstLoaded.current = false;
                      postTimer.current = timing();
                      await starter.decide(choice.id, decision);
                    }}
                  />
                </div>
              ) : null}
              {starter.run && posts && (
                <CreativeGuide run={starter.run} view={creations} outcome={posts.outcome} />
              )}
              <BrandMaterials
                initialFiles={pendingFiles}
                onInitialFilesTaken={() => setPendingFiles([])}
                onDesignSystemBusyChange={setDesignSystemBusy}
                uploading={workBusy}
                onWorkBusyChange={setWorkBusy}
                offerTeam={canSkipPosts || (posts?.loaded ?? 0) > 0}
              />
              <div
                hidden={!canSkipPosts && (!posts || posts.outcome === 'making')}
                className="flex items-center justify-between gap-4"
              >
                <Label htmlFor="onboarding-email-report">{tUi('m_43ad41c1ac')}</Label>
                <Switch
                  id="onboarding-email-report"
                  checked={state.emailReportOptIn ?? true}
                  onCheckedChange={(value) => {
                    emailReportOptInRef.current = value;
                    void updateState({ emailReportOptIn: value }).catch(() => {});
                  }}
                />
              </div>
            </div>
          ) : (
            <PlanScreen
              brandId={brandId}
              onBack={() => void navigate(WORKSPACE_STEP)}
              onComplete={() => launch(() => completeOnboardingAction(brandId))}
              onStaffSkip={
                staff
                  ? () => launch(() => completeOnboardingAction(brandId, { staffSkip: true }))
                  : undefined
              }
              completing={entering}
            />
          )}
        </motion.div>
      </OnboardingShell>
    </DraftProvider>
  );
}

/** Which of several named things are true right now. */
function useFlags() {
  const [flags, setFlags] = useState<ReadonlySet<string>>(() => new Set());
  const setFlag = useCallback((name: string, on: boolean) => {
    setFlags((current) => {
      if (current.has(name) === on) return current;
      const next = new Set(current);
      if (on) next.add(name);
      else next.delete(name);
      return next;
    });
  }, []);
  return [flags, setFlag] as const;
}

/**
 * The language choice from Settings, folded into one small header button. Another language rebuilds
 * the page, so while `locked` the menu says what to finish first. The button itself keeps working,
 * because a disabled one could not explain itself.
 */
function LanguageMenu({ locked }: { locked: boolean }) {
  const tUi = useTranslations('onboarding');
  const tCommon = useTranslations('common');
  const reasonId = useId();
  const code = useLocale().split('-')[0]?.toUpperCase();
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button variant="ghost" size="sm" aria-label={`${tCommon('changeLanguage')} (${code})`}>
            <Languages className="size-4 max-sm:hidden" aria-hidden />
            {code}
          </Button>
        }
      />
      <PopoverContent
        align="end"
        aria-label={tCommon('changeLanguage')}
        aria-describedby={locked ? reasonId : undefined}
        className="w-auto max-w-72"
      >
        {locked ? (
          <p id={reasonId} role="status" className="text-sm">
            {tUi('xpLanguageLocked')}
          </p>
        ) : (
          <LanguageSelector scope="account" />
        )}
      </PopoverContent>
    </Popover>
  );
}

/** Files can be imported before the first answer is sent; until it is, there is nothing to resume. */
const notStarted = ({ intake, step, brand }: OnboardingState) =>
  !intake && step === 0 && !brand.website && !brand.overview;

const documentsKey = (state: OnboardingState) =>
  readyIntakeDocuments(state)
    .map((doc) => `${doc.id}:${doc.version ?? 1}`)
    .sort()
    .join();

/**
 * Keeps the reading in step with the brand's files: picks a saved run up when the workspace
 * opens, and reads again once files that were not part of the run are ready. The returned
 * function marks the files as they are now as part of the run about to start.
 */
function useDocumentsInRun(discovery: BrandDiscovery, open: boolean) {
  const { brandId, state } = useOnboarding();
  const { start, patch } = useBackgroundJobs();
  const stateRef = useRef(state);
  stateRef.current = state;
  const discoveryRef = useRef(discovery);
  discoveryRef.current = discovery;
  /** The files the current run covers; null until a run was started or picked up here. */
  const covered = useRef<string | null>(null);
  const [pendingKey, setPendingKey] = useState<string | null>(null);

  const readyKey = documentsKey(state);
  const processing = intakeDocumentsProcessing(state);

  useEffect(() => {
    if (!open || covered.current !== null) return;
    covered.current = documentsKey(stateRef.current);
    const pickUp = async () => {
      const saved = stateRef.current;
      if (!saved.intake) {
        // A brand from before intakes were saved: show its last run, never start one unasked.
        const latest = await fetchPreviewLatest(brandId);
        if (!latest || latest.status === 'failed') return;
        await start('agentPreview', (signal) =>
          runAgentPreview(
            {
              brandId,
              userId: '',
              brandName: saved.brand.name,
              websiteUrl: saved.brand.website ?? '',
              voiceTags: saved.brand.brandVoiceTags,
              resumeRunId: latest.run_id,
              onUpdate: (next) => patch('agentPreview', next),
            },
            signal,
          ),
        );
        return;
      }
      const changed =
        !intakeDocumentsProcessing(saved) &&
        saved.previewRequest?.inputKey !== (await intakeInputKey(saved));
      if (changed && readyIntakeDocuments(saved).length > 0) setPendingKey(documentsKey(saved));
      try {
        await (changed ? discoveryRef.current.retry() : discoveryRef.current.resume());
      } catch (error) {
        setPendingKey(null);
        throw error;
      }
    };
    pickUp().catch((error: unknown) => console.warn('[onboarding] resume failed', error));
  }, [open, brandId, patch, start]);

  useEffect(() => {
    if (!open || processing || covered.current === null || covered.current === readyKey) return;
    const removedOnly = readyKey
      .split(',')
      .every((entry) => !entry || covered.current?.split(',').includes(entry));
    covered.current = readyKey;
    if (!removedOnly && stateRef.current.intake) {
      setPendingKey(readyKey);
      discoveryRef.current.retry().catch((error: unknown) => {
        console.warn('[onboarding] reading new files failed', error);
        setPendingKey((key) => (key === readyKey ? null : key));
      });
    }
  }, [open, processing, readyKey]);

  useEffect(() => {
    if (!pendingKey || discovery.status === 'running') return;
    if (discovery.status === 'error') {
      setPendingKey(null);
      return;
    }
    let active = true;
    void intakeInputKey(stateRef.current).then((key) => {
      if (active && stateRef.current.previewRequest?.inputKey === key)
        setPendingKey((pending) => (pending === pendingKey ? null : pending));
    });
    return () => {
      active = false;
    };
  }, [discovery.status, pendingKey, state.previewRequest?.inputKey]);

  const documentsRead = useCallback(() => {
    covered.current = documentsKey(stateRef.current);
  }, []);
  const added =
    !processing &&
    covered.current !== null &&
    readyKey.split(',').some((entry) => entry && !covered.current?.split(',').includes(entry));
  return {
    documentsRead,
    incorporating:
      Boolean(pendingKey) || added || (Boolean(readyKey) && discovery.status === 'running'),
  };
}
