'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useUiErrorMessage } from '@/i18n/errors';

// The four-step portfolio wizard. Owns the draft, the step, and the one create+enroll
// pipeline both paths (a suggestion, from scratch) share — the two hand-duplicated
// pipelines this replaces could disagree about what a portfolio was created with.
//
// Data paths: suggestions from optimizer-suggest, the picker from paid-media-metrics
// snapshots + inventory, create through optimizer_create_portfolio, enroll through
// optimizer-enroll (by ad-set ids, or by campaign id when whole campaigns were chosen), then a
// first cycle. Creating in Autopilot is allowed here because the create RPC now stores the
// guardrails the DB requires.
//
// A cross-platform suggestion's ticked Google campaigns are enrolled after the Meta ad sets
// through optimizer_add_portfolio_members. With every Meta ad set unticked the portfolio is
// born on the Google account instead (optimizer_create_platform_portfolio), recommend-only.
// From scratch, the brand's other accounts' campaigns (optimizer-suggest platform_candidates)
// are listed unticked beside the Meta picker, so a portfolio can start on any platform.

import type {
  AdSetSnapshot,
  PlatformCandidateAccount,
  PlatformId,
  PortfolioSuggestion,
} from '@continuum/contracts';
import { useCallback, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Spinner } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { useSetupAdvice } from '../../advisor/SetupAdvisor';
import { humanize } from '../../format';
import { buildClaimMap, previewMoves } from '../../picker/campaignGroups';
import { buildPortfolioPickerEntities } from '../../picker/portfolioPickerEntities';
import {
  useOptimizerAccountEnrollments,
  useOptimizerAdsetInventory,
  useOptimizerMutations,
} from '../../useOptimizerData';
import { saveGoalAsCostCap } from '../goalCostCap/useGoalAsCostCap';
import { StepAssets } from './StepAssets';
import { StepGoal } from './StepGoal';
import { StepPlan } from './StepPlan';
import { Stepper } from './Stepper';
import { StepStart, type SuggestionOverride, type SuggestionsFailure } from './StepStart';
import { WizardSummary } from './WizardSummary';
import {
  buildCreateConfig,
  draftFromScratch,
  draftFromSuggestion,
  effectiveTargetMetric,
  emptyDraft,
  enrollLabel,
  goalCostCapRequested,
  memberPayload,
  platformHost,
  selectedMembers,
  selectedMembersBudget,
  selectionByPlatform,
  stepIssues,
  WIZARD_STEPS,
  type WizardDraft,
  type WizardStep,
  wizardModeCopy,
} from './wizardModel';

type PortfolioWizardProps = {
  brandId: string;
  adAccountId: string;
  currency: string | null;
  suggestions: PortfolioSuggestion[];
  suggestionsLoading: boolean;
  suggestionsFailure: SuggestionsFailure;
  onRetrySuggestions: () => void;
  suggestionsEmptyMessage: string;
  snapshots: AdSetSnapshot[];
  snapshotsLoading: boolean;
  snapshotsError: boolean;
  /** Every eligible campaign on the brand's other accounts: the from-scratch list. */
  platformCandidates?: PlatformCandidateAccount[];
  /** False when the account in context is not a Meta account: there are no ad sets to pick. */
  metaAvailable?: boolean;
  /** Platforms with an account granted to the brand (the platform tabs' rule). */
  connectedPlatforms?: PlatformId[];
  /** Whether the suggest edge returned `platform_candidates` at all — an older one does not,
   *  and then an empty list proves nothing about a connected platform. */
  candidatesKnown?: boolean;
  onCreated?: (portfolioId: string) => void;
  /** Rendered under the suggestions on step 1 (CBO campaigns, projections). */
  startExtras?: React.ReactNode;
};

const STEP_ORDER: WizardStep[] = WIZARD_STEPS.map((step) => step.id);

/** The short answer each step holds, shown beside it once it is done. */
function stepValues(
  draft: WizardDraft,
  uiText: ReturnType<typeof useTranslations<'scale'>>,
): Partial<Record<WizardStep, string>> {
  const selection = selectionByPlatform(draft, uiText)
    .map((entry) => entry.label)
    .join(' + ');
  return {
    start: uiText('wizardSourceLabel', { source: draft.source ?? 'other' }),
    assets: selection || undefined,
    goal: `${humanize(draft.objective, uiText)} · ${wizardModeCopy(draft.mode, uiText).title}`,
  };
}

export function PortfolioWizard({
  brandId,
  adAccountId,
  currency,
  suggestions,
  suggestionsLoading,
  suggestionsFailure,
  onRetrySuggestions,
  suggestionsEmptyMessage,
  snapshots,
  snapshotsLoading,
  snapshotsError,
  platformCandidates = [],
  metaAvailable = true,
  connectedPlatforms = [],
  candidatesKnown = false,
  onCreated,
  startExtras,
}: PortfolioWizardProps) {
  const formatUiError = useUiErrorMessage();
  const uiText = useTranslations('scale');
  const uiLocale = useLocale();
  const [step, setStep] = useState<WizardStep>('start');
  const [draft, setDraft] = useState<WizardDraft>(emptyDraft);
  const [completed, setCompleted] = useState<Set<WizardStep>>(new Set());
  const [createdId, setCreatedId] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [costCapFailure, setCostCapFailure] = useState<string | null>(null);
  const [savingCostCap, setSavingCostCap] = useState(false);

  const { create, enroll, createPlatform, addMembers, run } = useOptimizerMutations(
    brandId,
    adAccountId,
  );
  const inventoryRead = useOptimizerAdsetInventory(brandId, adAccountId, true);
  const accountEnrollmentsRead = useOptimizerAccountEnrollments(brandId, adAccountId);
  const claims = useMemo(
    () => buildClaimMap(accountEnrollmentsRead.data, null),
    [accountEnrollmentsRead.data],
  );
  const pickerEntities = useMemo(
    () => buildPortfolioPickerEntities({ snapshots, inventory: inventoryRead.data, enrolled: [] }),
    [inventoryRead.data, snapshots],
  );

  const patch = useCallback((next: Partial<WizardDraft>) => {
    setDraft((prev) => ({ ...prev, ...next }));
  }, []);

  // Meta ad sets plus the ticked campaigns on other platforms — one currency, by the rule the
  // Assets step enforces.
  const selectedBudgetSum = useMemo(() => {
    const ids = new Set(draft.adsetIds);
    const meta = pickerEntities
      .filter((entity) => ids.has(entity.id))
      .reduce((sum, entity) => sum + (entity.currentBudget ?? 0), 0);
    return meta + selectedMembersBudget(draft);
  }, [pickerEntities, draft]);
  const inactiveCount = useMemo(() => {
    const ids = new Set(draft.adsetIds);
    return pickerEntities.filter(
      (entity) =>
        ids.has(entity.id) &&
        'providerLifecycle' in entity &&
        entity.providerLifecycle !== 'active',
    ).length;
  }, [pickerEntities, draft.adsetIds]);
  const blockedCount = useMemo(
    () =>
      draft.adsetIds.filter((id) => {
        const claim = claims.get(id);
        return claim ? !claim.canRelease : false;
      }).length,
    [draft.adsetIds, claims],
  );
  const moves = useMemo(() => previewMoves(draft.adsetIds, claims), [draft.adsetIds, claims]);

  const advice = useSetupAdvice({
    snapshots,
    selectedIds: draft.adsetIds,
    objective: effectiveTargetMetric(draft),
    mode: draft.mode,
    dailyTotal: draft.dailyTotal,
    target: draft.target,
    currency,
  });

  const issues = stepIssues(
    draft,
    step,
    {
      selectedBudgetSum,
      blockedCount,
      metaCurrency: currency,
    },
    uiText,
    uiLocale,
  );
  const stepIndex = STEP_ORDER.indexOf(step);
  const isLast = stepIndex === STEP_ORDER.length - 1;
  const busy =
    create.isPending ||
    enroll.isPending ||
    createPlatform.isPending ||
    addMembers.isPending ||
    savingCostCap;

  function goTo(next: WizardStep) {
    setStep(next);
  }
  function advance() {
    if (issues.length > 0) return;
    setCompleted((prev) => new Set(prev).add(step));
    const next = STEP_ORDER[stepIndex + 1];
    if (next) setStep(next);
  }
  function back() {
    const prev = STEP_ORDER[stepIndex - 1];
    if (prev) setStep(prev);
  }

  function pickSuggestion(suggestion: PortfolioSuggestion, override?: SuggestionOverride) {
    const seeded = draftFromSuggestion(suggestion);
    setDraft(
      override
        ? {
            ...seeded,
            objective: override.objective,
            mode: override.mode,
            targetMetric: null,
            target: override.objective === suggestion.objective ? seeded.target : '',
          }
        : seeded,
    );
    setCompleted(new Set(['start']));
    setStep('assets');
  }
  function startScratch() {
    setDraft(draftFromScratch(platformCandidates));
    setCompleted(new Set(['start']));
    setStep('assets');
  }

  async function enrollMeta(portfolio_id: string) {
    if (draft.assetMode === 'campaign' && draft.campaignIds.length > 0) {
      // One enroll per campaign: the server takes every eligible ad set in it.
      for (const campaignId of draft.campaignIds) {
        await enroll.mutateAsync({ portfolio_id, campaign_id: campaignId });
      }
      return;
    }
    const nameById = new Map(pickerEntities.map((entity) => [entity.id, entity.name]));
    const adset_names: Record<string, string> = {};
    for (const id of draft.adsetIds) {
      const name = nameById.get(id);
      if (name && name.trim().length > 0) adset_names[id] = name;
    }
    await enroll.mutateAsync({
      portfolio_id,
      adset_ids: draft.adsetIds,
      ...(Object.keys(adset_names).length > 0 ? { adset_names } : {}),
    });
  }

  async function submit() {
    if (issues.length > 0 || busy || costCapFailure) return;
    setFailure(null);
    const config = buildCreateConfig(draft, {
      currency,
      selectedBudgetSum,
      level: draft.assetMode,
    });
    const members = selectedMembers(draft);
    const host = platformHost(draft);
    try {
      // A retry after a partial failure resumes on the portfolio that already exists.
      const { portfolio_id } = createdId
        ? { portfolio_id: createdId }
        : host
          ? await createPlatform.mutateAsync({
              brand_id: brandId,
              platform: host.platform,
              account_id: host.account_id,
              config,
            })
          : await create.mutateAsync({
              brand_id: brandId,
              ad_account_id: adAccountId,
              config,
            });
      setCreatedId(portfolio_id);
      if (!host) await enrollMeta(portfolio_id);
      if (members.length > 0) {
        await addMembers.mutateAsync({ portfolio_id, members: memberPayload(members) });
      }
      // After the members, so the setter finds the Google accounts it allows set_bid_target on,
      // and before the first cycle, so that cycle already reads the box. A failure leaves a
      // working portfolio with the box off (the side that never touches a bid setting), so it
      // is said and the person moves on rather than creating again.
      if (goalCostCapRequested(draft)) {
        setSavingCostCap(true);
        try {
          await saveGoalAsCostCap(portfolio_id, true);
        } catch (err) {
          setCostCapFailure(
            uiText('the_portfolio_was_created_but_its_goal_wasn_t_0cda490', {
              // saveGoalAsCostCap throws its own worded sentence; shown whole.
              detail: err instanceof Error ? err.message : '',
            }),
          );
          run.mutate(portfolio_id);
          return;
        } finally {
          setSavingCostCap(false);
        }
      }
      run.mutate(portfolio_id);
      onCreated?.(portfolio_id);
    } catch (err) {
      setFailure(formatUiError(err));
    }
  }

  const reached = new Set<WizardStep>([...completed, step]);

  // Three columns once the container is wide (steps · the step · summary) from the first step,
  // the summary waiting row by row; narrow, the step list lies down on top and the summary
  // follows the step. The page scrolls as one.
  return (
    <div className="@container">
      <div className="grid gap-6 @4xl:grid-cols-[12rem_minmax(0,1fr)_17.5rem] @4xl:gap-9">
        <div className="min-w-0 @4xl:sticky @4xl:top-0 @4xl:self-start">
          <Stepper
            completed={completed}
            current={step}
            onSelect={goTo}
            values={stepValues(draft, uiText)}
          />
        </div>

        <div className="@container min-w-0 space-y-6">
          {step === 'start' ? (
            <StepStart
              accountId={adAccountId}
              brandId={brandId}
              currency={currency}
              emptyMessage={suggestionsEmptyMessage}
              extras={startExtras}
              failure={suggestionsFailure}
              isLoading={suggestionsLoading}
              onPick={pickSuggestion}
              onRetry={onRetrySuggestions}
              onScratch={startScratch}
              snapshots={snapshots}
              suggestions={suggestions}
            />
          ) : null}
          {step === 'assets' ? (
            <StepAssets
              accountId={adAccountId}
              assetMode={draft.assetMode}
              brandId={brandId}
              campaignIds={draft.campaignIds}
              claims={claims}
              currency={currency}
              disabled={busy}
              entities={pickerEntities}
              inventoryFreshness={{
                fetchedAt: inventoryRead.fetchedAt,
                refresh: inventoryRead.refresh,
                canRefresh: inventoryRead.canRefresh,
                isRefreshing: inventoryRead.isRefreshing,
                partial: inventoryRead.partial,
                truncated: inventoryRead.truncated,
                isError: inventoryRead.isError,
              }}
              isError={snapshotsError}
              isLoading={snapshotsLoading || inventoryRead.isLoading}
              objective={draft.objective}
              onAssetModeChange={(assetMode) => patch({ assetMode })}
              onChangeCampaigns={(campaignIds) => patch({ campaignIds })}
              draft={draft}
              memberKeys={draft.memberKeys}
              metaAvailable={metaAvailable}
              candidatesKnown={candidatesKnown}
              connectedPlatforms={connectedPlatforms}
              onChangeMembers={(memberKeys) => patch({ memberKeys })}
              onChangeSelection={(adsetIds) => patch({ adsetIds })}
              proposedMembers={draft.proposedMembers}
              source={draft.source}
              selectedIds={draft.adsetIds}
              warnings={{ inactiveCount, blockedCount, moves }}
            />
          ) : null}
          {step === 'goal' ? (
            <StepGoal
              advice={advice}
              currency={currency}
              disabled={busy}
              draft={draft}
              onChange={patch}
            />
          ) : null}
          {step === 'plan' ? (
            <StepPlan
              advice={advice}
              currency={currency}
              disabled={busy}
              draft={draft}
              onChange={patch}
              selectedBudgetSum={selectedBudgetSum}
            />
          ) : null}

          {step !== 'start' ? (
            <footer className="space-y-2 border-border/60 border-t pt-4">
              <div className="flex items-center gap-2">
                <Button className="gap-1.5" onClick={back} size="sm" type="button" variant="ghost">
                  <ArrowLeft aria-hidden className="size-3.5" />
                  {uiText('back_76900f1')}
                </Button>
                {isLast ? (
                  <Button
                    className="gap-1.5"
                    disabled={issues.length > 0 || busy || costCapFailure !== null}
                    onClick={() => void submit()}
                    size="sm"
                    type="button"
                  >
                    {busy ? (
                      <Spinner aria-hidden className="size-3.5 animate-spin" />
                    ) : (
                      <Check aria-hidden className="size-3.5" />
                    )}
                    {busy ? uiText('creating_c79ed94') : enrollLabel(draft, uiText)}
                  </Button>
                ) : (
                  <Button
                    className="gap-1.5"
                    disabled={issues.length > 0}
                    onClick={advance}
                    size="sm"
                    type="button"
                  >
                    {uiText('next_1ff57a2')}
                    <ArrowRight aria-hidden className="size-3.5" />
                  </Button>
                )}
              </div>
              {costCapFailure && createdId ? (
                <div className="space-y-2" role="alert">
                  <p className="text-destructive text-xs">{costCapFailure}</p>
                  <Button
                    onClick={() => onCreated?.(createdId)}
                    size="sm"
                    type="button"
                    variant="outline"
                  >
                    {uiText('open_the_portfolio_afc48b6')}
                  </Button>
                </div>
              ) : failure ? (
                <p className="text-destructive text-xs" role="alert">
                  {failure}
                  {createdId ? uiText('the_portfolio_exists_fix_the_above_and_press__7746c7b') : ''}
                </p>
              ) : issues.length > 0 ? (
                <p className="text-xs text-muted-foreground" role="status">
                  {issues[0]}
                </p>
              ) : null}
            </footer>
          ) : null}
        </div>

        <div className="min-w-0 @4xl:sticky @4xl:top-0 @4xl:self-start">
          <WizardSummary
            advice={advice}
            brandId={brandId}
            currency={currency}
            disabled={busy}
            draft={draft}
            onChangeSelection={(adsetIds) => patch({ adsetIds, campaignIds: [] })}
            onUseBudget={(value) => patch({ dailyTotal: value })}
            onUseTarget={(value) => patch({ target: value })}
            reached={reached}
            selectedBudgetSum={selectedBudgetSum}
          />
        </div>
      </div>
    </div>
  );
}
