'use client';

import {
  actionDef,
  type CreativeInput,
  type CreativeProposal,
  chatMediaRefSchema,
  creativeInputSchema,
  isStudioNodeType,
  type PipelineQuote,
  studioNodeDefinition,
} from '@continuum/contracts';
import {
  Check,
  Circle,
  CircleX,
  Crosshair,
  Loader2,
  Lock,
  Trash2,
  TriangleAlert,
} from 'lucide-react';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import {
  type KeyboardEvent,
  lazy,
  memo,
  type ReactNode,
  Suspense,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { MediaStrip } from '@/components/chat/media/MediaStrip';
import { Pill, PillIndicator } from '@/components/kibo-ui/pill';
import { AgentButton, AgentDecisionCard } from '@/components/shared/agent-cards/agentCardKit';
import { Button } from '@/components/ui/button';
import { CardContent, CardFooter, CardHeader } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import type { UiLocale } from '@/i18n/config';
import { formatDecimal } from '@/lib/format/decimal';
import { organicPlatformLabel } from '@/lib/organic/platforms';
import {
  accountsForPlatform,
  type PublishAccount,
  usePublishAccountsState,
} from '@/lib/organic/publishTargets';
import { cn } from '@/lib/utils';
import { type CreativeWorkspaceNotice, useCreativeWorkspace } from '../CreativeWorkspaceContext';
import { useStoredAccountScope } from '../hooks/useOrganicAccountScope';
import { AccountPicker } from '../primitives/DraftReviewChrome';
import {
  allowedActions,
  costByRef,
  destinationCounts,
  destinationLock,
  fromLocalInputValue,
  type Gate,
  type GateLock,
  isEditable,
  isQuoteExpired,
  missingHandoffTargets,
  modelOf,
  type NodeCost,
  type OpenReviewNote,
  openReviewNotes,
  type ProgressStep,
  type ProposalAction,
  type ProposalProgress,
  placementSplit,
  type SlotDestination,
  slotDestination,
  promptKeyOf,
  proposalGates,
  proposalProgress,
  type SlotStage,
  type StepFailure,
  sameInput,
  shortVersion,
  stepFailure,
  toLocalInputValue,
  withNodePrompt,
  withoutPlacement,
  withPlacement,
  withPlacementAccount,
} from './proposalModel';

// One card per Organic Studio creative proposal: the Canvas graph the agent wants to build, what
// it costs, the calendar slots it would fill and the outputs it has made, behind three review
// gates that each take their own click and their own confirmation. Edits stay local until
// "Save revision" hands a validated input to the caller; while edits are unsaved no gate opens,
// so what is approved is always what the server last quoted. Execution progress (Canvas run,
// pinned outputs, Planner drafts, delivery) is read only from the receipts the Backend wrote.

type StudioText = ReturnType<typeof useTranslations<'studio'>>;

export type CreativeProposalCardProps = {
  brandId: string;
  proposal: CreativeProposal;
  busy: boolean;
  onRevise: (next: CreativeProposal['input']) => void;
  onDecision: (action: ProposalAction) => void;
  onFocus: (ref: string) => void;
  /** The Planner rows the handoff selected; any the proposal leaves out is named on the card. */
  selectedTargets?: readonly { draftId: string; label: string }[];
};

const primaryAction =
  'h-9 min-h-0 rounded-lg border-transparent bg-foreground px-4 text-sm font-semibold text-background [--btn-fill:var(--foreground)] hover:text-background';
const usd = (minor: number, locale: UiLocale) => `$${formatDecimal(minor / 100, 2, locale)}`;

export const CreativeProposalCard = memo(CreativeProposalView);
const NO_TARGETS: readonly { draftId: string; label: string }[] = [];
const NO_POSTING = {};

function CreativeProposalView({
  brandId,
  proposal,
  busy: parentBusy,
  onRevise,
  onDecision,
  onFocus,
  selectedTargets = NO_TARGETS,
}: CreativeProposalCardProps) {
  const studioText = useTranslations('studio');
  const titleId = useId();
  const eyebrowId = useId();
  // Receipts and quotes may change without a new input revision.
  const revisionKey = useMemo(() => JSON.stringify(proposal), [proposal]);
  const [request, setRequest] = useState<'submitted' | 'acknowledged' | null>(null);
  const submitted = request !== null;
  const submitting = useRef(false);
  const busy = parentBusy || submitted;
  const [, refreshExpiry] = useState(0);
  const expires =
    proposal.status === 'proposed' && proposal.quote ? Date.parse(proposal.quote.expires_at) : null;
  useEffect(() => {
    if (expires === null || !Number.isFinite(expires) || expires <= Date.now()) return;
    let timer: number;
    const tick = () => {
      const remaining = expires - Date.now();
      if (remaining <= 0) {
        refreshExpiry((n) => n + 1);
        return;
      }
      timer = window.setTimeout(tick, Math.min(remaining, 2147483647));
    };
    tick();
    return () => window.clearTimeout(timer);
  }, [expires]);
  useEffect(() => {
    if (parentBusy || submitted === false) submitting.current = false;
  }, [parentBusy, submitted]);
  const [draftState, setDraftState] = useState({ key: revisionKey, input: proposal.input });
  const [invalid, setInvalid] = useState(false);
  const [pending, setPending] = useState<ProposalAction | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  // A new revision from the server replaces any local edits: they were made against the old one.
  if (request === 'submitted' && parentBusy) setRequest('acknowledged');
  if (request === 'acknowledged' && !parentBusy) setRequest(null);
  if (pending && parentBusy) setPending(null);
  if (draftState.key !== revisionKey) {
    setRequest(null);
    setDraftState({ key: revisionKey, input: proposal.input });
    setInvalid(false);
    setPending(null);
  }

  const editable = isEditable(proposal, busy);
  const input = editable ? draftState.input : proposal.input;
  const dirty = editable && !sameInput(draftState.input, proposal.input);
  // Destinations are read from the brand's own publish accounts and the composer's "Publicar en",
  // never from whichever Planner view happens to be open. The gate checks the reviewed revision.
  const { accounts, isLoading: accountsLoading } = usePublishAccountsState(brandId);
  const posting = useStoredAccountScope(brandId)?.postingAccountIds ?? NO_POSTING;
  const destinationsOf = (placements: CreativeInput['placements']) =>
    placements.map((placement) => slotDestination(placement, accounts, posting, accountsLoading));
  const context = {
    busy,
    dirty,
    now: Date.now(),
    destination: destinationLock(destinationsOf(proposal.input.placements)),
  };
  const reviewable =
    expires !== null && !Number.isFinite(expires) ? { ...proposal, quote: null } : proposal;
  const gates = proposalGates(reviewable, context);
  const allowed = allowedActions(reviewable, context);
  const costs = costByRef(reviewable.quote, proposal.refToId);
  const progress = proposalProgress(proposal);
  const failure = stepFailure(proposal);
  const workspace = useCreativeWorkspace();
  const notice = workspace?.notice ?? null;
  // An unsaved revision the latest version replaced can be put back as a local edit; it is
  // never resubmitted on its own, so it is checked against the new revision before saving.
  const lostEdit = notice?.unsavedInput;
  const restorable =
    lostEdit && isEditable(proposal, busy) && !sameInput(draftState.input, lostEdit)
      ? lostEdit
      : null;

  const edit = (next: CreativeInput) => {
    setPending(null);
    setInvalid(false);
    setDraftState({ key: revisionKey, input: next });
  };
  const save = () => {
    const parsed = creativeInputSchema.safeParse(draftState.input);
    if (!parsed.success) {
      setInvalid(true);
      return;
    }
    if (busy || submitting.current) return;
    submitting.current = true;
    setPending(null);
    setRequest('submitted');
    onRevise(parsed.data);
  };
  const discard = () => edit(proposal.input);
  const ask = (action: ProposalAction, trigger: HTMLButtonElement) => {
    if (submitting.current || !allowed.has(action)) return;
    triggerRef.current = trigger;
    setPending(action);
  };
  const restore = useRef(false);
  useLayoutEffect(() => {
    if (!pending && restore.current) triggerRef.current?.focus();
    restore.current = false;
  }, [pending]);
  const cancel = () => {
    restore.current = true;
    setPending(null);
  };
  const confirm = () => {
    if (!pending || submitting.current) return;
    if (!allowedActions(reviewable, { ...context, now: Date.now() }).has(pending)) {
      cancel();
      return;
    }
    submitting.current = true;
    setRequest('submitted');
    setPending(null);
    onDecision(pending);
  };

  const reviewingPosts = pending === 'schedule' || pending === 'publish' || pending === 'place';
  const slots = (
    <SlotsSection
      brandId={brandId}
      input={input}
      accounts={accounts}
      destinations={destinationsOf(input.placements)}
      slots={editable ? null : progress.slots}
      editable={editable && !pending}
      onEdit={edit}
      confirming={pending}
      missing={proposal.status === 'proposed' ? missingHandoffTargets(input, selectedTargets) : []}
    />
  );
  const reviewNotes = openReviewNotes(proposal, input);
  const nodes = reviewNodes(input);
  const nodeCount = nodes.length;
  const foldNodes =
    proposal.status === 'proposed' && (nodeCount > 2 || (!pending && nodeCount > 0));
  const output = nodes.at(-1);
  const promptKey = output && nodeCount <= 2 ? promptKeyOf(output) : null;
  const preview = promptKey ? output?.data?.[promptKey] : null;
  const nodeReview = (
    <NodesSection
      folded={foldNodes}
      review={proposal.editReview}
      input={input}
      costs={costs}
      quoted={reviewable.quote !== null}
      editable={editable && !pending}
      busy={busy}
      onEdit={edit}
      onFocus={onFocus}
    />
  );
  const history = (
    <>
      {foldNodes ? (
        <details
          key={proposal.revision}
          data-section="node-review"
          className="group border-t border-foreground/10 pt-2"
        >
          <summary className="cursor-pointer rounded-sm text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            {studioText('proposalNodesHeading')} ·{' '}
            {studioText('proposalNodeCount', { count: nodeCount })}
            {typeof preview === 'string' && preview && (
              <span className="mt-2 line-clamp-2 text-[15px] leading-snug font-normal [overflow-wrap:anywhere] group-open:hidden">
                {preview}
              </span>
            )}
          </summary>
          <div className="mt-2">{nodeReview}</div>
        </details>
      ) : (
        nodeReview
      )}
      {pending !== 'run' && (
        <CostSection quote={reviewable.quote} active={proposal.status === 'proposed'} />
      )}
    </>
  );
  return (
    <TooltipProvider>
      <AgentDecisionCard
        data-slot="creative-proposal"
        data-status={proposal.status}
        role="group"
        aria-labelledby={`${eyebrowId} ${titleId}`}
        aria-busy={busy || proposal.status === 'applying' || undefined}
        className="w-full max-w-xl rounded-xl border-foreground/15 bg-background text-foreground"
      >
        <CardHeader className="gap-1 px-4 pt-4 pb-0">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <span id={eyebrowId} className="text-sm font-medium text-muted-foreground">
              {studioText('proposalEyebrow')}
            </span>
            <span className="flex items-center gap-2 text-sm text-muted-foreground">
              <span data-field="revision">
                {studioText('proposalRevision', { revision: proposal.revision })}
              </span>
              <Pill
                data-field="status"
                className="border-none bg-transparent p-0 text-sm font-medium shadow-none"
              >
                {proposal.status === 'running' &&
                (progress.canvas === 'done' || progress.canvas === 'saved')
                  ? canvasLabel(studioText, progress.canvas)
                  : statusLabel(studioText, proposal.status)}
              </Pill>
            </span>
          </div>
          {editable && !pending ? (
            <span id={titleId} className="sr-only">
              {input.title}
            </span>
          ) : null}
          {editable && !pending ? (
            <Input
              aria-label={studioText('proposalTitleLabel')}
              value={input.title}
              onChange={(event) => edit({ ...input, title: event.target.value })}
              className="h-9 border-foreground/10 bg-background text-lg font-semibold shadow-none"
            />
          ) : (
            <h3
              id={titleId}
              className="text-lg font-semibold leading-snug tracking-tight text-foreground"
            >
              {input.title}
            </h3>
          )}
          {failure ? <StepFailureNote failure={failure} /> : null}
          {notice ? (
            <WorkspaceNotice
              notice={notice}
              onDismiss={workspace?.dismissNotice}
              onRestore={restorable ? () => edit(restorable) : undefined}
            />
          ) : null}
        </CardHeader>

        <CardContent className="flex flex-col gap-3 px-4 py-3.5">
          {proposal.status !== 'proposed' && progress.slots.length > 0 && (
            <ProgressStrip progress={progress} />
          )}
          {proposal.status === 'proposed' ? (
            history
          ) : (
            <details
              key={proposal.status}
              data-section="history"
              className="border-t border-foreground/10 pt-2"
            >
              <summary className="cursor-pointer rounded-sm text-sm font-medium text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                {studioText('proposalNodesHeading')} · {studioText('proposalCostHeading')}
              </summary>
              <div className="mt-3 flex flex-col gap-3">{history}</div>
            </details>
          )}
          {!reviewingPosts &&
            (proposal.status === 'proposed' && input.placements.length > 0 ? (
              <details className="border-t border-foreground/10 pt-2">
                <summary className="cursor-pointer text-sm font-medium text-muted-foreground">
                  {studioText('proposalSlotsHeading')} ({input.placements.length})
                </summary>
                <div className="mt-2">{slots}</div>
              </details>
            ) : (
              slots
            ))}
          {!pending && (
            <ReviewSection notes={reviewNotes} input={input} busy={busy} onFocus={onFocus} />
          )}
          <GatesSection gates={gates} allowed={allowed} onAsk={ask} pending={pending} />
          {pending ? (
            <ConfirmPanel
              key={pending}
              slots={slots}
              action={pending}
              proposal={proposal}
              input={input}
              notes={reviewNotes.length}
              allowed={allowed.has(pending)}
              onCancel={cancel}
              onConfirm={confirm}
            />
          ) : null}
        </CardContent>

        {!pending && (busy || editable || allowed.has('reject') || invalid) && (
          <CardFooter className="flex flex-wrap items-center justify-between gap-2 border-t border-foreground/10 px-4 py-2">
            <span className="text-sm text-muted-foreground" aria-live="polite">
              {submitted
                ? studioText('proposalSubmitting')
                : parentBusy
                  ? studioText('proposalLockBusy')
                  : dirty
                    ? studioText('proposalUnsaved')
                    : null}
            </span>
            <div className="flex items-center gap-1">
              {editable ? (
                <>
                  {dirty && (
                    <AgentButton
                      variant="ghost"
                      onClick={discard}
                      className="h-7 min-h-0 px-2.5 text-sm"
                    >
                      {studioText('proposalDiscard')}
                    </AgentButton>
                  )}
                  <AgentButton
                    variant="ghost"
                    disabled={busy}
                    onClick={save}
                    className={cn('h-8 min-h-0 px-2.5 text-sm', dirty && primaryAction)}
                  >
                    {dirty ? studioText('proposalSave') : studioText('proposalRefresh')}
                  </AgentButton>
                </>
              ) : null}
              {allowed.has('reject') ? (
                <AgentButton
                  variant="ghost"
                  aria-expanded={pending === 'reject'}
                  onClick={(event) => ask('reject', event.currentTarget)}
                  className="h-7 min-h-0 px-2.5 text-sm"
                >
                  {studioText('proposalActionReject')}
                </AgentButton>
              ) : null}
            </div>
            {invalid ? (
              <p role="alert" data-field="invalid" className="w-full text-sm text-destructive">
                {studioText('proposalInvalid')}
              </p>
            ) : null}
          </CardFooter>
        )}
      </AgentDecisionCard>
    </TooltipProvider>
  );
}

function statusLabel(studioText: StudioText, status: CreativeProposal['status']): string {
  switch (status) {
    case 'proposed':
      return studioText('proposalStatusProposed');
    case 'applying':
      return studioText('proposalStatusApplying');
    case 'running':
      return studioText('proposalStatusRunning');
    case 'placed':
      return studioText('proposalStatusPlaced');
    case 'delivered':
      return studioText('proposalStatusDelivered');
    case 'rejected':
      return studioText('proposalStatusRejected');
    case 'failed':
      return studioText('proposalStatusFailed');
  }
}

type ProgressText = ReturnType<typeof useTranslations<'studio'>>;

const STEP_TONE: Record<ProgressStep['state'], string> = {
  waiting: 'text-muted-foreground',
  active: 'font-semibold text-foreground',
  done: 'text-foreground',
  failed: 'text-destructive',
};

function stepLabel(progressText: ProgressText, key: ProgressStep['key']): string {
  switch (key) {
    case 'canvas':
      return progressText('progressStepCanvas');
    case 'outputs':
      return progressText('progressStepOutputs');
    case 'planner':
      return progressText('progressStepPlanner');
    case 'delivery':
      return progressText('progressStepDelivery');
  }
}

function stepStateLabel(progressText: ProgressText, state: ProgressStep['state']): string {
  switch (state) {
    case 'waiting':
      return progressText('progressStateWaiting');
    case 'active':
      return progressText('progressStateActive');
    case 'done':
      return progressText('progressStateDone');
    case 'failed':
      return progressText('progressStateFailed');
  }
}

function canvasLabel(progressText: ProgressText, stage: ProposalProgress['canvas']): string {
  switch (stage) {
    case 'notStarted':
      return progressText('progressCanvasNotStarted');
    case 'starting':
      return progressText('progressCanvasStarting');
    case 'saved':
      return progressText('progressCanvasSaved');
    case 'running':
      return progressText('progressCanvasRunning');
    case 'done':
      return progressText('progressCanvasDone');
    case 'failed':
      return progressText('progressCanvasFailed');
  }
}

function StepFailureNote({ failure }: { failure: StepFailure }) {
  const t = useTranslations('organic.creativeWorkspaceError');
  return (
    <div
      role="alert"
      data-field="error"
      data-failure={failure.kind}
      className="flex gap-1.5 text-sm leading-relaxed text-destructive"
    >
      <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
      <div className="flex flex-col gap-0.5">
        <span>{t(`step.${failure.kind}`)}</span>
        <span className="text-foreground/80">{t(`recovery.${failure.recovery}`)}</span>
        {failure.retrySafe ? null : (
          <span data-field="retry-unsafe" className="text-foreground/80">
            {t('retryUnsafe')}
          </span>
        )}
      </div>
    </div>
  );
}

/** Why the last step did not go through, what is safe next, and whether the latest was reloaded. */
export function WorkspaceNotice({
  notice,
  onDismiss,
  onRestore,
}: {
  notice: CreativeWorkspaceNotice;
  onDismiss?: () => void;
  onRestore?: () => void;
}) {
  const t = useTranslations('organic.creativeWorkspaceError');
  return (
    <div
      role="alert"
      data-field="workspace-notice"
      data-reason={notice.error}
      data-retry-safe={String(notice.retrySafe)}
      className="flex gap-1.5 text-sm leading-relaxed text-destructive"
    >
      <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="font-medium">{t(`reason.${notice.error}`)}</span>
        <span className="text-foreground/80">{t(`recovery.${notice.recovery}`)}</span>
        {notice.unsavedInput ? (
          <span data-field="unsaved" className="text-foreground/80">
            {t('unsaved')}
          </span>
        ) : null}
        {notice.reloaded ? (
          <span data-field="reloaded" className="text-foreground/80">
            {t('reloaded')}
          </span>
        ) : null}
        {notice.retrySafe ? null : (
          <span data-field="retry-unsafe" className="text-foreground/80">
            {t('retryUnsafe')}
          </span>
        )}
        {onRestore || onDismiss ? (
          <span className="mt-1 flex flex-wrap gap-2">
            {onRestore ? (
              <Button
                type="button"
                size="xs"
                variant="outline"
                data-action="restore-edits"
                onClick={onRestore}
              >
                {t('restore')}
              </Button>
            ) : null}
            {onDismiss ? (
              <Button
                type="button"
                size="xs"
                variant="ghost"
                data-action="dismiss-notice"
                onClick={onDismiss}
              >
                {t('dismiss')}
              </Button>
            ) : null}
          </span>
        ) : null}
      </div>
    </div>
  );
}

function StepIcon({ state }: { state: ProgressStep['state'] }) {
  const className = 'size-3 shrink-0';
  if (state === 'done')
    return <Check className={cn(className, 'text-success')} aria-hidden="true" />;
  if (state === 'failed') return <CircleX className={className} aria-hidden="true" />;
  if (state === 'active')
    return (
      <Loader2
        className={cn(className, 'text-primary motion-safe:animate-spin')}
        aria-hidden="true"
      />
    );
  return <Circle className={className} aria-hidden="true" />;
}

/** Four steps, one line each: where the run is, and how many slots reached each step. */
function ProgressStrip({ progress }: { progress: ProposalProgress }) {
  const progressText = useTranslations('studio');
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} data-section="progress">
      <h4 id={headingId} className="sr-only">
        {progressText('progressHeading')}
      </h4>
      <ol
        className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1"
        aria-live="polite"
      >
        {progress.steps.map((step) => (
          <li
            key={step.key}
            data-step={step.key}
            data-state={step.state}
            className={cn('flex min-w-0 flex-col gap-0.5', STEP_TONE[step.state])}
          >
            <span className="flex items-center gap-1 text-sm">
              <StepIcon state={step.state} />
              {stepLabel(progressText, step.key)}
            </span>
            <span
              className={
                step.state === 'active' || step.state === 'failed' || step.total > 1
                  ? 'text-sm tabular-nums text-muted-foreground'
                  : 'sr-only'
              }
              data-field="step-value"
            >
              {step.done === null
                ? canvasLabel(progressText, progress.canvas)
                : step.total === 0
                  ? progressText('progressNoSlots')
                  : progressText('progressCount', { done: step.done, total: step.total })}
            </span>
            <span className="sr-only">{stepStateLabel(progressText, step.state)}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

const STAGE_INDICATOR: Record<SlotStage, 'info' | 'success' | null> = {
  waiting: null,
  ready: 'info',
  placed: 'info',
  scheduled: 'success',
  published: 'success',
};

function SlotStageChip({ stage }: { stage: SlotStage }) {
  const progressText = useTranslations('studio');
  const indicator = STAGE_INDICATOR[stage];
  const label =
    stage === 'waiting'
      ? progressText('progressSlotWaiting')
      : stage === 'ready'
        ? progressText('progressSlotReady')
        : stage === 'placed'
          ? progressText('progressSlotPlaced')
          : stage === 'scheduled'
            ? progressText('progressSlotScheduled')
            : progressText('progressSlotPublished');
  return (
    <Pill
      data-field="slot-stage"
      className="border-none bg-transparent p-0 text-sm text-muted-foreground shadow-none"
    >
      {indicator ? <PillIndicator variant={indicator} /> : null}
      {label}
    </Pill>
  );
}

function SectionHeading({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h4 id={id} className="text-sm font-medium text-muted-foreground">
      {children}
    </h4>
  );
}

// Keep canvas controls out of the initial chat bundle and outside the live node store.
const EffectFields = lazy(async () => ({
  default: (await import('@/StudioCanvas/nodes/action/ActionConfigFields')).ScalarActionFields,
}));
function EffectReview({
  input,
  node,
  effect,
  editable,
  onEdit,
}: {
  input: CreativeInput;
  node: CreativeInput['nodes'][number];
  effect: NonNullable<CreativeProposal['editReview']>[number]['effect'];
  editable: boolean;
  onEdit: (next: CreativeInput) => void;
}) {
  const t = useTranslations('studio');
  const id = useId();
  const [open, setOpen] = useState(false);
  const def = actionDef(effect?.actionId ?? node.data?.actionId);
  if (!def) return null;
  const config = node.data?.config;
  const changes = config && typeof config === 'object' ? config : {};
  const parsed = def.config.safeParse({ ...effect?.config, ...changes });
  const current =
    parsed.success && parsed.data && typeof parsed.data === 'object' ? parsed.data : undefined;
  const canEdit =
    editable &&
    ['image.blur', 'video.blur', 'image.chromaKey', 'video.greenscreen'].includes(def.id);
  function write(key: string, value: unknown) {
    const data = { ...node.data, config: { ...changes, [key]: value } };
    onEdit(
      effect
        ? {
            ...input,
            edits: input.edits?.map((edit) =>
              edit.kind === 'edit' && edit.ref === node.ref ? { ...edit, data } : edit,
            ),
          }
        : { ...input, nodes: input.nodes.map((n) => (n.ref === node.ref ? { ...n, data } : n)) },
    );
  }
  return (
    <div className="space-y-2">
      {!(canEdit && open && current) && (
        <Settings
          data={
            def.id === 'image.blur' && current && 'kind' in current
              ? { kind: current.kind, ...changes }
              : changes
          }
        />
      )}
      {canEdit && current ? (
        <>
          <Button
            type="button"
            size="xs"
            variant="outline"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            {t('operation_settings_df9a0175')}
          </Button>
          {open && (
            <Suspense fallback={<Settings data={current} />}>
              <EffectFields
                nodeId={id}
                actionId={def.id}
                current={current as Record<string, unknown>}
                write={write}
              />
            </Suspense>
          )}
        </>
      ) : null}
    </div>
  );
}

function reviewNodes(input: CreativeInput) {
  const refs = new Set(input.nodes.map((n) => n.ref));
  return [
    ...input.nodes,
    ...(input.edits ?? [])
      .filter((e) => !refs.has(e.ref))
      .map((e) => ({
        ref: e.ref,
        type:
          e.kind === 'layers' ? 'layerEditor' : e.kind === 'timeline' ? 'timelineEditor' : 'edit',
        data: e.kind === 'edit' ? e.data : undefined,
      })),
  ];
}

const humanize = (key: string) =>
  key
    .replace(/^clientRef$/, 'name')
    .replace(/Ref$/, '')
    .replace(/Px$/, ' (px)')
    .replace(/Sec$/, ' (s)')
    .replaceAll('_', ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/^./, (c) => c.toUpperCase());

function nodeLabel(t: StudioText, type: string) {
  switch (type) {
    case 'text':
      return t('text_71988c4d');
    case 'imageGeneration':
      return t('image_generation_8f4716e6');
    case 'videoGeneration':
      return t('video_generation_dfe114ba');
    case 'timelineEditor':
      return t('video_editor_d9393765');
    case 'layerEditor':
      return t('layer_editor_328aef07');
    default:
      return humanize(isStudioNodeType(type) ? studioNodeDefinition(type).label : type);
  }
}

function Settings({ data }: { data: unknown }) {
  if (!data || typeof data !== 'object') return null;
  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm">
      {Object.entries(data).map(([key, value]) => (
        <div key={key} className="col-span-2 grid grid-cols-subgrid">
          <dt className="text-muted-foreground">{humanize(key)}</dt>
          <dd className="wrap-anywhere tabular-nums">
            {typeof value === 'object' ? JSON.stringify(value) : String(value)}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function NodesSection({
  folded,
  review,
  input,
  costs,
  quoted,
  editable,
  busy,
  onEdit,
  onFocus,
}: {
  folded: boolean;
  review?: CreativeProposal['editReview'];
  input: CreativeInput;
  costs: Map<string, NodeCost>;
  quoted: boolean;
  editable: boolean;
  busy: boolean;
  onEdit: (next: CreativeInput) => void;
  onFocus: (ref: string) => void;
}) {
  const studioText = useTranslations('studio');
  const headingId = useId();
  const nodes = reviewNodes(input);
  return (
    <section aria-labelledby={headingId} data-section="nodes" className="space-y-2">
      <div className={folded ? 'sr-only' : 'flex items-center justify-between'}>
        <SectionHeading id={headingId}>{studioText('proposalNodesHeading')}</SectionHeading>
        <span className="text-sm text-muted-foreground tabular-nums">
          {studioText('proposalNodeCount', { count: nodes.length })}
        </span>
      </div>
      <ul className="space-y-2">
        {nodes.map((node) => {
          const detail = review?.find((r) => r.ref === node.ref);
          const change = input.edits?.find((e) => e.ref === node.ref);
          const action = actionDef(node.data?.actionId);
          const promptKey = promptKeyOf(node);
          const prompt = promptKey ? String(node.data?.[promptKey] ?? '') : null;
          const model = modelOf(node);
          const sources = input.connections
            .filter((connection) => connection.to_ref === node.ref)
            .map((connection) =>
              connection.role ? `${connection.from_ref} (${connection.role})` : connection.from_ref,
            );
          return (
            <li
              key={node.ref}
              data-node={node.ref}
              className="flex flex-col gap-1 border-t border-foreground/10 pt-2"
            >
              <div className="flex items-center gap-2">
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1 [overflow-wrap:anywhere]">
                  <span className="text-sm font-semibold text-foreground">{node.ref}</span>
                  <Pill className="border-none bg-transparent p-0 text-sm text-muted-foreground shadow-none">
                    {detail?.label ?? action?.label ?? nodeLabel(studioText, node.type)}
                  </Pill>
                </div>
                <span className="shrink-0 text-sm tabular-nums text-muted-foreground">
                  {quoted ? <NodeCostLabel cost={costs.get(node.ref)} /> : null}
                </span>
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        disabled={busy}
                        aria-label={studioText('proposalFocusNode', { ref: node.ref })}
                        onClick={() => onFocus(node.ref)}
                      />
                    }
                  >
                    <Crosshair aria-hidden="true" />
                  </TooltipTrigger>
                  <TooltipContent>
                    {studioText('proposalFocusNode', { ref: node.ref })}
                  </TooltipContent>
                </Tooltip>
              </div>
              {model || sources.length > 0 ? (
                <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">
                  {[
                    model && studioText('proposalNodeModel', { model }),
                    sources.length
                      ? studioText('proposalNodeInputs', { sources: sources.join(', ') })
                      : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              ) : null}
              {change && change.kind !== 'edit' ? (
                <div className="space-y-2">
                  <p className="wrap-anywhere whitespace-pre-line text-sm font-medium">
                    {detail?.summary}
                  </p>
                  <details open={!detail?.summary} className="text-sm">
                    <summary className="cursor-pointer rounded-sm text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/50">
                      {studioText('steps_1de3df70')} ({change.operations.length})
                    </summary>
                    <ol className="max-h-56 divide-y overflow-y-auto">
                      {change.operations.map(({ op, ...params }, i) => (
                        <li key={String(op) + i} className="space-y-1 py-1.5">
                          <p className="text-sm font-medium">{humanize(String(op))}</p>
                          <Settings data={params} />
                        </li>
                      ))}
                    </ol>
                  </details>
                </div>
              ) : action || detail?.effect ? (
                <EffectReview
                  input={input}
                  node={node}
                  effect={detail?.effect}
                  editable={editable}
                  onEdit={onEdit}
                />
              ) : change?.kind === 'edit' ? (
                <Settings data={change.data.config ?? change.data} />
              ) : prompt === null ? (
                <p className="text-sm text-muted-foreground">
                  {studioText('proposalNodeNoPrompt')}
                </p>
              ) : editable ? (
                <Textarea
                  aria-label={studioText('proposalNodePromptLabel', { ref: node.ref })}
                  value={prompt}
                  onChange={(event) => onEdit(withNodePrompt(input, node.ref, event.target.value))}
                  className="min-h-10 border-foreground/15 bg-background text-sm shadow-none"
                />
              ) : (
                <p
                  data-field="prompt"
                  className="whitespace-pre-wrap break-words text-[14px] leading-relaxed text-foreground"
                >
                  {prompt}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function NodeCostLabel({ cost }: { cost: NodeCost | undefined }) {
  const studioText = useTranslations('studio');
  const locale = useLocale();
  if (!cost) return <span data-field="node-cost">{studioText('proposalNodeNotCharged')}</span>;
  if (cost.amountMinor === null)
    return (
      <span
        data-field="node-cost"
        title={cost.unknownReason ?? undefined}
        className="text-amber-700 dark:text-amber-300"
      >
        {studioText('proposalNodeCostUnknown')}
      </span>
    );
  return <span data-field="node-cost">{usd(cost.amountMinor, locale)}</span>;
}

function CostSection({ quote, active }: { quote: PipelineQuote | null; active: boolean }) {
  const studioText = useTranslations('studio');
  const locale = useLocale();
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} data-section="cost" className="space-y-1">
      <SectionHeading id={headingId}>{studioText('proposalCostHeading')}</SectionHeading>
      {quote ? (
        <>
          <p className="text-sm tabular-nums text-foreground">
            <span data-field="expected">
              {studioText('proposalCostExpected', { amount: usd(quote.expected_minor, locale) })}
            </span>
          </p>
          <p className="text-sm tabular-nums text-muted-foreground" data-field="worst-case">
            {studioText('proposalCostWorstCase', { amount: usd(quote.worst_case_minor, locale) })}
          </p>
          {quote.unknown.length > 0 ? (
            <p className="text-sm text-amber-700 dark:text-amber-300" data-field="unknown">
              {studioText('proposalCostUnknown', { count: quote.unknown.length })}
            </p>
          ) : null}
          {active && !isQuoteExpired(quote, Date.now()) ? (
            <QuoteDeadline iso={quote.expires_at} />
          ) : null}
          {active && isQuoteExpired(quote, Date.now()) ? (
            <p className="text-sm text-amber-700 dark:text-amber-300" data-field="expired">
              {studioText('proposalCostExpired')}
            </p>
          ) : null}
          {quote.assumptions.length > 0 ? (
            <details className="text-sm text-muted-foreground">
              <summary className="cursor-pointer rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50">
                {studioText('proposalCostAssumptions')}
              </summary>
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                {quote.assumptions.map((assumption) => (
                  <li key={assumption}>{assumption}</li>
                ))}
              </ul>
            </details>
          ) : null}
        </>
      ) : (
        <p className="text-sm text-amber-700 dark:text-amber-300" data-field="unquoted">
          {studioText('proposalCostUnquoted')}
        </p>
      )}
    </section>
  );
}

// datetime-local edits and the conversion back to ISO both use the browser's
// time zone. The account's Intl provider can instead be on a different clock.
function browserZone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

function QuoteDeadline({ iso }: { iso: string }) {
  const formatter = useFormatter();
  const studioText = useTranslations('studio');
  const time = formatter.dateTime(new Date(iso), {
    timeZone: browserZone(),
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  });
  return (
    <time className="text-sm tabular-nums text-muted-foreground" dateTime={iso}>
      {studioText('proposalQuoteUntil', { time })}
    </time>
  );
}

function useSlotTime() {
  const formatter = useFormatter();
  const timeZone = useMemo(browserZone, []);
  return (iso: string) => {
    const date = new Date(iso);
    return Number.isNaN(date.getTime())
      ? iso
      : formatter.dateTime(date, {
          timeZone,
          month: 'short',
          day: 'numeric',
          year: 'numeric',
          hour: 'numeric',
          minute: '2-digit',
          timeZoneName: 'short',
        });
  };
}

// The slot's own account, by @handle or name — never an id — and, when it cannot be placed, why in
// plain words. While the proposal is editable the account can be changed here on purpose, which
// makes a new revision to review; nothing else ever moves it.
function SlotAccount({
  destination,
  accountId,
  accounts,
  editable,
  onChange,
}: {
  destination: SlotDestination;
  /** The slot's stamped account, so the picker opens on it. */
  accountId: string;
  accounts: PublishAccount[];
  editable: boolean;
  onChange: ((accountId: string) => void) | null;
}) {
  const studioText = useTranslations('studio');
  const platform = organicPlatformLabel(destination.platform);
  const account = destination.label ?? studioText('proposalSlotAccountGone');
  const issue = slotIssueText(studioText, destination, platform);
  return (
    <span className="flex w-full flex-wrap items-center gap-x-2 gap-y-1">
      <span
        className="text-sm text-muted-foreground"
        data-field="slot-account"
        data-status={destination.status}
      >
        {studioText('proposalSlotAccount', { account })}
      </span>
      {editable && onChange ? (
        <AccountPicker
          accounts={accountsForPlatform(accounts, destination.platform)}
          selectedAccountId={accountId}
          onSelect={onChange}
          groupLabel={studioText('proposalSlotChangeAccount', { platform })}
          trigger={
            <Button variant="ghost" size="xs" className="h-6 px-1.5 text-xs">
              {studioText('proposalSlotChangeAccountShort')}
            </Button>
          }
        />
      ) : null}
      {issue ? (
        <span role="status" className="w-full text-sm text-foreground" data-field="slot-issue">
          <TriangleAlert className="mr-1 inline size-3.5 text-amber-600" aria-hidden="true" />
          {issue}
        </span>
      ) : null}
    </span>
  );
}

function slotIssueText(
  studioText: StudioText,
  destination: SlotDestination,
  platform: string,
): string | null {
  switch (destination.status) {
    case 'ready':
      return null;
    case 'checking':
      return studioText('proposalSlotIssue', { reason: 'checking', platform, chosen: '' });
    case 'not_reviewed':
      return studioText('proposalSlotIssue', {
        reason: destination.label === null ? 'gone' : destination.chosenLabel ? 'changed' : 'rechoose',
        platform,
        chosen: destination.chosenLabel ?? '',
      });
    default:
      return studioText('proposalSlotIssue', { reason: destination.status, platform, chosen: '' });
  }
}

function DestinationSummary({ destinations }: { destinations: readonly SlotDestination[] }) {
  const studioText = useTranslations('studio');
  const rows = destinationCounts(destinations);
  if (rows.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-x-3 gap-y-1 text-sm" data-field="slot-destinations">
      {rows.map((row) => (
        <li key={`${row.platform}:${row.label ?? ''}`} className="text-foreground">
          {studioText('proposalDestinationCount', {
            platform: organicPlatformLabel(row.platform),
            account: row.label ?? studioText('proposalSlotAccountGone'),
            count: row.count,
          })}
        </li>
      ))}
    </ul>
  );
}

function SlotsSection({
  brandId,
  confirming,
  input,
  accounts,
  destinations,
  slots,
  editable,
  onEdit,
  missing,
}: {
  input: CreativeInput;
  brandId: string;
  /** This brand's publish accounts, for the deliberate per-slot account change. */
  accounts: PublishAccount[];
  /** Where each slot posts, index for index with `input.placements`. */
  destinations: readonly SlotDestination[];
  confirming: ProposalAction | null;
  /** Per-slot progress; null while the slots are still editable and nothing has run. */
  slots: ProposalProgress['slots'] | null;
  editable: boolean;
  onEdit: (next: CreativeInput) => void;
  /** Selected Planner posts this proposal leaves out; named so nothing is skipped unseen. */
  missing: readonly { draftId: string; label: string }[];
}) {
  const studioText = useTranslations('studio');
  const slotTime = useSlotTime();
  const headingId = useId();
  const split = placementSplit(input);
  return (
    <section aria-labelledby={headingId} data-section="slots" className="space-y-2">
      <h4 id={headingId} className={confirming ? 'sr-only' : 'text-sm font-medium'}>
        {studioText('proposalSlotsHeading')}
      </h4>
      <DestinationSummary destinations={destinations} />
      {split.updates > 0 ? (
        <p className="text-sm text-muted-foreground" data-field="slot-split">
          {studioText('proposalSlotsSplit', split)}
        </p>
      ) : null}
      {missing.length > 0 ? (
        <p role="status" className="text-sm text-foreground" data-field="slot-missing">
          {studioText('proposalTargetsMissing', {
            count: missing.length,
            posts: missing.map((target) => target.label).join('; '),
          })}
        </p>
      ) : null}
      {input.placements.length === 0 ? (
        <p className="text-sm text-muted-foreground">{studioText('proposalSlotsEmpty')}</p>
      ) : (
        <ul className="space-y-2">
          {input.placements.map((placement, index) => {
            const platform = organicPlatformLabel(placement.platform);
            const time = slotTime(placement.scheduledAt);
            const progress = slots?.[index] ?? null;
            const receipt = progress?.receipt ?? null;
            const pinned =
              receipt?.versionId &&
              chatMediaRefSchema.safeParse({
                type: 'library',
                assetId: receipt.assetId,
                versionId: receipt.versionId,
              }).data;
            return (
              <li
                key={`${placement.ref}:${placement.platform}:${placement.accountId}:${index}`}
                data-slot-index={index}
                data-stage={progress?.stage}
                className="flex items-start gap-3 border-t border-foreground/10 pt-3"
              >
                {pinned && (
                  <MediaStrip
                    brandId={brandId}
                    cover
                    className="w-[38%] max-w-40 shrink-0 rounded-lg"
                    tileHeight={116}
                    items={[
                      {
                        ref: pinned,
                        kind: 'image',
                        w: null,
                        h: null,
                        label: placement.caption || placement.ref,
                      },
                    ]}
                  />
                )}
                <div className="min-w-0 flex-1 space-y-1.5 [overflow-wrap:anywhere]">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                    <span className="text-[14px] font-semibold text-foreground">{platform}</span>
                    {destinations[index] ? (
                      <SlotAccount
                        destination={destinations[index]}
                        accountId={placement.accountId}
                        accounts={accounts}
                        editable={editable}
                        onChange={
                          placement.draftId
                            ? null
                            : (accountId) => onEdit(withPlacementAccount(input, index, accountId))
                        }
                      />
                    ) : null}
                    <span className="w-full tabular-nums text-foreground" data-field="slot-time">
                      {confirming === 'publish' ? studioText('proposalActionPublish') : time}
                    </span>
                    <span className={confirming ? 'sr-only' : 'text-muted-foreground'}>
                      {studioText('proposalSlotSource', { ref: placement.ref })}
                    </span>
                    <span
                      className="text-muted-foreground"
                      data-field="slot-kind"
                      data-kind={placement.draftId ? 'update' : 'new'}
                    >
                      {studioText(
                        placement.draftId ? 'proposalSlotUpdatesDraft' : 'proposalSlotNewDraft',
                      )}
                    </span>
                    {progress ? (
                      <span className="flex flex-wrap items-center gap-2">
                        {receipt?.versionId ? (
                          <Pill
                            data-field="slot-version"
                            title={receipt.versionId}
                            className="border-none bg-transparent p-0 text-sm text-muted-foreground shadow-none"
                          >
                            {studioText('proposalOutputVersion', {
                              version: shortVersion(receipt.versionId),
                            })}
                          </Pill>
                        ) : null}
                        <span className={confirming ? 'sr-only' : undefined}>
                          <SlotStageChip stage={progress.stage} />
                        </span>
                      </span>
                    ) : null}
                  </div>
                  {editable ? (
                    <div className="space-y-1.5">
                      <Textarea
                        aria-label={studioText('proposalSlotCaptionLabel', { platform, time })}
                        value={placement.caption}
                        onChange={(event) =>
                          onEdit(withPlacement(input, index, { caption: event.target.value }))
                        }
                        className="min-h-10 border-foreground/15 bg-background text-sm shadow-none"
                      />
                      <div className="flex items-center gap-2">
                        {placement.draftId ? (
                          <span
                            className="text-sm text-muted-foreground"
                            data-field="slot-time-locked"
                          >
                            {studioText('proposalSlotTimeLocked')}
                          </span>
                        ) : (
                          <Input
                            type="datetime-local"
                            aria-label={studioText('proposalSlotTimeLabel', { platform })}
                            value={toLocalInputValue(placement.scheduledAt)}
                            onChange={(event) => {
                              const scheduledAt = fromLocalInputValue(event.target.value);
                              if (scheduledAt) onEdit(withPlacement(input, index, { scheduledAt }));
                            }}
                            className="h-8 w-auto max-w-full border-foreground/15 bg-background text-sm shadow-none"
                          />
                        )}
                        <Tooltip>
                          <TooltipTrigger
                            render={
                              <Button
                                variant="ghost"
                                size="icon-xs"
                                aria-label={studioText('proposalSlotRemove', { platform, time })}
                                onClick={() => onEdit(withoutPlacement(input, index))}
                              />
                            }
                          >
                            <Trash2 aria-hidden="true" />
                          </TooltipTrigger>
                          <TooltipContent>
                            {studioText('proposalSlotRemove', { platform, time })}
                          </TooltipContent>
                        </Tooltip>
                      </div>
                    </div>
                  ) : (
                    <p
                      data-field="caption"
                      className="whitespace-pre-wrap break-words text-[14px] leading-relaxed text-foreground"
                    >
                      {placement.caption}
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function gateTitle(studioText: StudioText, gate: Gate): string {
  switch (gate.key) {
    case 'run':
      return studioText('proposalGateRun');
    case 'place':
      return studioText('proposalGatePlace');
    case 'deliver':
      return studioText('proposalGateDeliver');
  }
}

function lockReason(studioText: StudioText, lock: GateLock): string {
  switch (lock) {
    case 'applying':
      return studioText('proposalLockApplying');
    case 'busy':
      return studioText('proposalLockBusy');
    case 'unsaved':
      return studioText('proposalLockUnsaved');
    case 'unquoted':
      return studioText('proposalLockUnquoted');
    case 'quoteExpired':
      return studioText('proposalLockQuoteExpired');
    case 'needsRun':
      return studioText('proposalLockNeedsRun');
    case 'waitingForOutputs':
      return studioText('proposalWaitingForOutputs');
    case 'needsPlacements':
      return studioText('proposalLockNeedsPlacements');
    case 'needsPlace':
      return studioText('proposalLockNeedsPlace');
    case 'destinationChecking':
    case 'destinationMissing':
    case 'destinationNotReviewed':
    case 'destinationReconnect':
    case 'destinationAmbiguous':
      return studioText('proposalLockDestination', { lock });
    case 'ended':
      return studioText('proposalLockEnded');
  }
}

function actionLabel(studioText: StudioText, action: ProposalAction): string {
  switch (action) {
    case 'run':
      return studioText('proposalActionRun');
    case 'place':
      return studioText('proposalActionPlace');
    case 'schedule':
      return studioText('proposalActionSchedule');
    case 'publish':
      return studioText('proposalActionPublish');
    case 'reject':
      return studioText('proposalActionReject');
  }
}

const GATE_ACTIONS: Record<Gate['key'], ProposalAction[]> = {
  run: ['run'],
  place: ['place'],
  deliver: ['schedule', 'publish'],
};

function reviewMessage(studioText: StudioText, note: OpenReviewNote, other: string): string {
  const text = note.text ?? '';
  switch (note.kind) {
    case 'repeatedCaption':
      return studioText('reviewRepeatedCaption', { other });
    case 'repeatedHook':
      return studioText('reviewRepeatedHook', { other });
    case 'repeatedScene':
      return studioText('reviewRepeatedScene', { other });
    case 'unsourcedFigure':
      return studioText('reviewUnsourcedFigure', { text });
    case 'unsourcedPromo':
      return studioText('reviewUnsourcedPromo', { text });
    case 'internalText':
      return studioText('reviewInternalText', { text });
  }
}

// Per-piece warnings from the review step, shown before anything is spent. They name the post
// and say what to change; running stays available and nothing here edits the proposal.
function ReviewSection({
  notes,
  input,
  busy,
  onFocus,
}: {
  notes: OpenReviewNote[];
  input: CreativeInput;
  busy: boolean;
  onFocus: (ref: string) => void;
}) {
  const studioText = useTranslations('studio');
  const slotTime = useSlotTime();
  const headingId = useId();
  if (notes.length === 0) return null;
  const where = (indexes: readonly number[]) => {
    const slots = indexes.flatMap((index) => input.placements[index] ?? []);
    const first = slots[0];
    if (!first) return null;
    const platforms = [...new Set(slots.map((slot) => organicPlatformLabel(slot.platform)))];
    return studioText('reviewWhere', {
      platforms: platforms.join(', '),
      time: slotTime(first.scheduledAt),
    });
  };
  return (
    <section
      aria-labelledby={headingId}
      data-section="review"
      className="space-y-2 border-t border-foreground/10 pt-2"
    >
      <h4 id={headingId} className="text-sm font-medium">
        {studioText('reviewHeading')}
      </h4>
      <p className="text-sm text-muted-foreground">
        {studioText('reviewIntro', { count: notes.length })}
      </p>
      <ul className="space-y-2">
        {notes.map((note) => {
          const place = where(note.slots) ?? note.ref;
          const other =
            (note.otherSlot === undefined ? null : where([note.otherSlot])) ?? note.other ?? '';
          return (
            <li
              key={[note.kind, note.ref, ...note.slots].join(':')}
              data-review={note.kind}
              className="flex items-start gap-2 text-sm"
            >
              <TriangleAlert
                aria-hidden="true"
                className="mt-0.5 size-3.5 shrink-0 text-amber-700 dark:text-amber-300"
              />
              <p className="min-w-0 flex-1 leading-snug [overflow-wrap:anywhere]">
                <span className="font-medium text-foreground">{place}</span>{' '}
                <span className="text-muted-foreground">
                  {reviewMessage(studioText, note, other)}
                </span>
              </p>
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      disabled={busy}
                      aria-label={studioText('proposalFocusNode', { ref: note.ref })}
                      onClick={() => onFocus(note.ref)}
                    />
                  }
                >
                  <Crosshair aria-hidden="true" />
                </TooltipTrigger>
                <TooltipContent>{studioText('proposalFocusNode', { ref: note.ref })}</TooltipContent>
              </Tooltip>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function GatesSection({
  gates,
  allowed,
  pending,
  onAsk,
}: {
  gates: Gate[];
  allowed: Set<ProposalAction>;
  pending: ProposalAction | null;
  onAsk: (action: ProposalAction, trigger: HTMLButtonElement) => void;
}) {
  const studioText = useTranslations('studio');
  const headingId = useId();
  const current = gates.find((g) => g.state === 'open') ?? gates.find((g) => g.state === 'locked');
  return (
    <section
      aria-labelledby={headingId}
      data-section="gates"
      hidden={!!pending || !current}
      className="border-t border-foreground/10 pt-3"
    >
      <h4 id={headingId} className="sr-only">
        {studioText('proposalGatesHeading')}
      </h4>
      <ol>
        {gates.map((gate, index) => {
          const stateId = `${headingId}-${gate.key}`;
          return (
            <li
              key={gate.key}
              data-gate={gate.key}
              data-state={gate.state}
              hidden={gate !== current}
              className="flex flex-wrap items-center gap-2"
            >
              <GateIcon state={gate.state} />
              <div className="min-w-28 flex-1">
                <p className="text-sm font-medium text-foreground">
                  <span className="tabular-nums text-muted-foreground">{index + 1}. </span>
                  {gateTitle(studioText, gate)}
                </p>
                <p
                  id={stateId}
                  className={gate.state === 'open' ? 'sr-only' : 'text-sm text-muted-foreground'}
                  data-field="gate-state"
                >
                  {gate.state === 'done'
                    ? studioText('proposalGateDone')
                    : gate.state === 'open'
                      ? studioText('proposalGateOpen')
                      : gate.lock
                        ? lockReason(studioText, gate.lock)
                        : null}
                </p>
              </div>
              {gate.state === 'done'
                ? null
                : GATE_ACTIONS[gate.key].map((action) => (
                    <AgentButton
                      key={action}
                      variant={action === 'publish' ? 'ghost' : 'primary'}
                      disabled={!allowed.has(action)}
                      aria-describedby={stateId}
                      aria-expanded={pending === action}
                      data-action={action}
                      onClick={(event) => onAsk(action, event.currentTarget)}
                      className={
                        action === 'publish' || !allowed.has(action)
                          ? 'h-9 min-h-0 px-2 text-sm'
                          : primaryAction
                      }
                    >
                      {actionLabel(studioText, action)}
                    </AgentButton>
                  ))}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function GateIcon({ state }: { state: Gate['state'] }) {
  if (state === 'done')
    return <Check className="size-3.5 shrink-0 text-success" aria-hidden="true" />;
  if (state === 'open')
    return <Circle className="size-3.5 shrink-0 text-primary" aria-hidden="true" />;
  return <Lock className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />;
}

function ConfirmPanel({
  action,
  slots,
  proposal,
  input,
  notes,
  allowed,
  onCancel,
  onConfirm,
}: {
  action: ProposalAction;
  slots: ReactNode;
  proposal: CreativeProposal;
  input: CreativeInput;
  /** Review notes still open; named once more beside the price, never a second approval. */
  notes: number;
  allowed: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const studioText = useTranslations('studio');
  const locale = useLocale();
  const titleId = useId();
  const bodyId = useId();
  const quote = proposal.quote;
  const posts = input.placements.length;
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onCancel();
    }
  };

  const title =
    action === 'run'
      ? studioText('proposalConfirmRunTitle', { count: reviewNodes(input).length })
      : action === 'place'
        ? studioText('proposalConfirmPlaceTitle', { count: posts })
        : action === 'schedule'
          ? studioText('proposalConfirmScheduleTitle', { count: posts })
          : action === 'publish'
            ? studioText('proposalConfirmPublishTitle', { count: posts })
            : studioText('proposalConfirmRejectTitle');
  const body =
    action === 'run'
      ? quote
        ? null
        : studioText('proposalCostUnquoted')
      : action === 'place'
        ? studioText('proposalConfirmPlaceBody')
        : action === 'schedule'
          ? studioText('proposalConfirmScheduleBody')
          : action === 'publish'
            ? studioText('proposalConfirmPublishBody')
            : studioText('proposalConfirmRejectBody');
  const listsSlots = action === 'place' || action === 'schedule' || action === 'publish';

  return (
    <div
      role="alertdialog"
      aria-modal="false"
      aria-labelledby={titleId}
      aria-describedby={bodyId}
      data-confirm={action}
      onKeyDown={onKeyDown}
      className="flex min-w-0 flex-col gap-2 border-t border-foreground/15 pt-3 text-foreground"
    >
      <p id={titleId} className="text-[16px] font-semibold tracking-tight">
        {title}
      </p>
      {body && (
        <p
          id={bodyId}
          className="text-[14px] leading-snug text-muted-foreground"
          data-field="confirm-body"
        >
          {body}
        </p>
      )}
      {action === 'run' && quote ? (
        <div
          id={bodyId}
          className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground"
        >
          <dl className="mb-1 grid w-full grid-cols-2 gap-4 text-sm">
            <div>
              <dt>{studioText('proposalExpectedLabel')}</dt>
              <dd className="text-xl font-semibold tabular-nums text-foreground">
                {usd(quote.expected_minor, locale)}
              </dd>
            </div>
            <div>
              <dt>{studioText('proposalLimitLabel')}</dt>
              <dd className="text-xl font-semibold tabular-nums text-foreground">
                {usd(quote.worst_case_minor, locale)}
              </dd>
            </div>
          </dl>
          {isQuoteExpired(quote, Date.now()) ? (
            <span role="alert">{studioText('proposalCostExpired')}</span>
          ) : (
            <QuoteDeadline iso={quote.expires_at} />
          )}
        </div>
      ) : null}
      {action === 'run' && quote && quote.unknown.length > 0 ? (
        <p className="text-sm" data-field="confirm-unknown">
          {studioText('proposalConfirmRunUnknown', { count: quote.unknown.length })}
        </p>
      ) : null}
      {action === 'run' && notes > 0 ? (
        <p className="text-sm text-amber-700 dark:text-amber-300" data-field="confirm-review">
          {studioText('reviewConfirmRun', { count: notes })}
        </p>
      ) : null}
      {listsSlots && posts > 0 ? <div data-field="confirm-slots">{slots}</div> : null}
      <div className="mt-1 flex justify-end gap-2">
        <AgentButton
          autoFocus
          variant="ghost"
          onClick={onCancel}
          className="h-8 min-h-0 px-2.5 text-sm"
        >
          {studioText('proposalConfirmCancel')}
        </AgentButton>
        <AgentButton
          disabled={!allowed}
          data-confirm-action={action}
          onClick={(event) => {
            if (event.detail < 2) onConfirm();
          }}
          className={primaryAction}
        >
          {actionLabel(studioText, action)}
        </AgentButton>
      </div>
    </div>
  );
}
