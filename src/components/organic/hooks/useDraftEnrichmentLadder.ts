'use client';
import { useTranslations } from 'next-intl';
import * as React from 'react';
import { useCreativeWorkspace } from '../CreativeWorkspaceContext';
import { resolveDraftMediaStage } from '../primitives/DraftLifecycle';
import type { OrganicCalendarDraft } from '../primitives/types';
import { handOffCreativeBrief } from './useAiStudioHandoff';

export type LadderStepId = 'copy' | 'blueprint' | 'media';

/**
 * `current` is the one step that offers a Build action. `running` is work already in
 * flight. `locked` is a step whose prerequisite has not landed yet.
 */
export type LadderStepState = 'done' | 'running' | 'current' | 'locked' | 'failed';

export type LadderStep = {
  id: LadderStepId;
  label: string;
  state: LadderStepState;
};

export type DraftLadder = {
  steps: LadderStep[];
  activeStep: LadderStepId | null;
  actionLabel: string | null;
  run: () => void;
  /** Copy already landed and can be rewritten (destructively) before media is realized. */
  canRewriteCopy: boolean;
  rewriteCopy: () => void;
  isBusy: boolean;
  /** Non-null when the active step exists but cannot run yet. Render it on the button. */
  disabledReason: string | null;
  isComplete: boolean;
};

type LadderOptions = {
  brandProfileId?: string;
  /**
   * Stage 3 is not a job the ladder enqueues: the caller asks the Organic chat for a Canvas
   * proposal (useCreativeHandoff) or opens the library picker, so media never generates here.
   */
  onMediaStep: () => void;
};

export function useLadderStepRequest(brandProfileId: string | undefined) {
  const t = useTranslations('organic');
  const workspace = useCreativeWorkspace();
  const requestStep = React.useCallback(
    (draft: OrganicCalendarDraft, step: 'copy' | 'blueprint', regenerate = false) => {
      const draftId = draft.backendDraftId;
      if (!brandProfileId || !draftId) return;
      const instruction = t(
        step === 'blueprint'
          ? 'creativeDraftBlueprint'
          : regenerate
            ? 'creativeRewrite'
            : 'creativeCopy',
        { draftId },
      );
      const brief = [instruction, draft.title, draft.brief, draft.captionPreview]
        .filter(Boolean)
        .join('\n')
        .slice(0, 4000);
      handOffCreativeBrief(brief, workspace, (href) => window.location.assign(href));
    },
    [brandProfileId, t, workspace],
  );
  return { requestStep, isBusy: false };
}

export function useDraftEnrichmentLadder(
  draft: OrganicCalendarDraft,
  { brandProfileId, onMediaStep }: LadderOptions,
): DraftLadder {
  const uiText = useTranslations('organic');
  const { requestStep, isBusy } = useLadderStepRequest(brandProfileId);

  const mediaStage = resolveDraftMediaStage(draft);
  const hasCopy = draft.hasCopy === true;
  const isStreaming = draft.status === 'streaming';
  const blueprintLanded =
    mediaStage === 'storyboard_ready' || mediaStage === 'realizing' || mediaStage === 'realized';

  const steps = React.useMemo<LadderStep[]>(() => {
    const copyState: LadderStepState = hasCopy
      ? 'done'
      : isStreaming
        ? 'running'
        : draft.status === 'failed'
          ? 'failed'
          : 'current';

    const blueprintState: LadderStepState = blueprintLanded
      ? 'done'
      : !hasCopy
        ? 'locked'
        : isStreaming
          ? 'running'
          : mediaStage === 'failed'
            ? 'failed'
            : 'current';

    const mediaState: LadderStepState =
      mediaStage === 'realized'
        ? 'done'
        : mediaStage === 'realizing'
          ? 'running'
          : mediaStage === 'failed'
            ? 'failed'
            : mediaStage === 'storyboard_ready'
              ? 'current'
              : 'locked';

    return [
      { id: 'copy', label: uiText('ladderStep', { step: 'copy' }), state: copyState },
      {
        id: 'blueprint',
        label: uiText('ladderStep', { step: 'blueprint' }),
        state: blueprintState,
      },
      { id: 'media', label: uiText('ladderStep', { step: 'media' }), state: mediaState },
    ];
  }, [blueprintLanded, draft.status, hasCopy, isStreaming, mediaStage, uiText]);

  const activeStep =
    steps.find((step) => step.state === 'current' || step.state === 'failed')?.id ?? null;

  const isComplete = mediaStage === 'realized';

  // A brand-new "+" draft has no backendDraftId until the 500ms debounced autosave
  // writes one back. Gate the enqueue rather than awaiting the persist, which never
  // resolves for a draft the autosave does not own.
  const needsBackendDraft = activeStep === 'copy' || activeStep === 'blueprint';
  const disabledReason =
    activeStep === null
      ? null
      : needsBackendDraft && !draft.backendDraftId
        ? uiText('saving_23e3929')
        : !brandProfileId
          ? uiText('no_brand_selected_fbf312c')
          : null;

  const runLadderRequest = React.useCallback(
    (step: 'copy' | 'blueprint', regenerate: boolean) => requestStep(draft, step, regenerate),
    [draft, requestStep],
  );

  const run = React.useCallback(() => {
    if (!activeStep || isBusy || disabledReason) return;
    if (activeStep === 'media') {
      onMediaStep();
      return;
    }
    void runLadderRequest(activeStep, false);
  }, [activeStep, disabledReason, isBusy, onMediaStep, runLadderRequest]);

  // Rewriting under realized pixels would strand them against a new concept, so the
  // Backend 409s there and the affordance is withheld.
  const canRewriteCopy =
    hasCopy && !isStreaming && mediaStage !== 'realizing' && mediaStage !== 'realized';

  const rewriteCopy = React.useCallback(() => {
    if (canRewriteCopy && draft.backendDraftId) runLadderRequest('copy', true);
  }, [canRewriteCopy, draft.backendDraftId, runLadderRequest]);
  return {
    steps,
    activeStep,
    actionLabel: activeStep ? uiText('ladderAction', { step: activeStep }) : null,
    run,
    canRewriteCopy,
    rewriteCopy,
    isBusy,
    disabledReason,
    isComplete,
  };
}
