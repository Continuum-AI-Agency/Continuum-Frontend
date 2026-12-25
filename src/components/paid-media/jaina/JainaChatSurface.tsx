'use client';

import type { useTranslations as ScaleTranslationHook } from 'next-intl';
import { useLocale } from 'next-intl';
import { DocumentInspectorProvider } from '@/components/documents/inspector/DocumentInspectorProvider';
import type { UiLocale } from '@/i18n/config';
import { formatDecimal } from '@/lib/format/decimal';

type ScaleCopy = ReturnType<typeof ScaleTranslationHook<'scale'>>;

import { useQueryClient } from '@tanstack/react-query';
import {
  DownloadIcon,
  Edit2Icon,
  FileTextIcon,
  Loader2Icon,
  PlayIcon,
  SaveIcon,
  Trash2Icon,
  XIcon,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import React from 'react';
import { useCampaignStore } from '@/CampaignCanvas/stores/useCampaignStore';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useUiErrorMessage } from '@/i18n/errors';
import {
  type CampaignCreativeRequest,
  creativeCanvasUpdate,
} from '@/lib/campaign-canvas/creativeGeneration';
import { jainaOpeningSessionId } from '@/lib/jaina/deepLink';
import { answersImplementTurn } from '@/lib/jaina/implementTurn';
import type { CreativeArtifact } from '@/lib/jaina/schemas';

const AnimatedShaderBackground = dynamic(
  () =>
    import('@/components/ui/animated-shader-background').then(
      (mod) => mod.AnimatedShaderBackground,
    ),
  { ssr: false },
);

import type {
  AgentSessionListFilters,
  BillingPaymentRequired,
  JainaPublicationMode,
  JainaToolApprovalRequiredPayload,
  JainaUIMessage,
  LiveChangePreviewPayload,
  PaidScaffoldGate,
  PlatformId,
} from '@continuum/contracts';
import {
  AGENT_RUN_QUEUED,
  approvalVariantsOf,
  isApprovalVariantOffered,
  JAINA_MAX_AD_ACCOUNTS,
  type JainaApprovalVariant,
  updateAgentSessionTagsResponseSchema,
} from '@continuum/contracts';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { useCampaignAI } from '@/CampaignCanvas/hooks/useCampaignAI';
import {
  Queue,
  QueueItem,
  QueueItemAction,
  QueueItemActions,
  QueueItemContent,
  QueueItemIndicator,
  QueueList,
  QueueSection,
  QueueSectionContent,
  QueueSectionLabel,
  QueueSectionTrigger,
} from '@/components/ai-elements/queue';
import { AutomationSheets } from '@/components/automations/AutomationSheets';
import { PaymentRequiredNotice } from '@/components/billing/PaymentRequiredNotice';
import { AgentDataScopePicker } from '@/components/chat/AgentDataScopePicker';
import { ChatProvenanceBanner } from '@/components/chat/AgentInitiatorPill';
import {
  buildAgentAttachmentContext,
  buildInlineTextContextBlock,
  mergeAttachmentReferences,
} from '@/components/chat/attachmentReferences';
import type { Attachment } from '@/components/chat/attachments';
import { ChatMarker } from '@/components/chat/ChatMarker';
import { ChatTranscript } from '@/components/chat/ChatTranscript';
import { useCollapsibleConversations } from '@/components/chat/collapsibleConversations';
import { PromptInput } from '@/components/chat/prompt-input';
import { SessionContentTray } from '@/components/chat/SessionContentTray';
import { useChatAttachments } from '@/components/chat/useChatAttachments';
import { prependUnseen, useEarlierHistory } from '@/components/chat/useEarlierHistory';
import type { ToolApprovalDecision } from '@/components/paid-media/jaina/components/JainaToolApprovalCard';
import type { ScaffoldDecision } from '@/components/paid-media/jaina/scaffold/PaidScaffoldCard';
import { supersedingVersionsOf } from '@/components/paid-media/jaina/scaffold/scaffoldSupersession';
import {
  type ScaffoldThread,
  ScaffoldThreadContext,
} from '@/components/paid-media/jaina/scaffold/scaffoldThreadContext';
import { PAID_SCAFFOLD_TREE_QUERY_ROOT } from '@/components/paid-media/jaina/scaffold/usePaidScaffoldTree';
import { jainaSessionContent } from '@/components/paid-media/jaina/sessionContent';
import { useActiveProjectOptional } from '@/components/projects';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/ToastProvider';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { useBrandIntegrations } from '@/hooks/useBrandIntegrations';
import { useJainaChat } from '@/hooks/useJainaChat';
import {
  isTerminalRunStatus,
  type JainaRunStatusRow,
  useJainaRunStatusRealtime,
} from '@/hooks/useJainaRunStatusRealtime';
import type {
  AgentDocumentAttachment,
  AgentMentionProvider,
  AgentMentionReference,
  AgentMentionSuggestion,
  MentionDataPreview,
} from '@/lib/agent-references';
import { isSessionStreaming, useAgentRunStore } from '@/lib/agents/runStore';
import { http } from '@/lib/api/http';
import { type LoadFailureCause, loadFailureCause, loadFailureMessage } from '@/lib/api/loadFailure';
import { READ_TIMEOUT_MS } from '@/lib/api/timeout';
import {
  campaignCanvasActionsEnvelopeSchema,
  extractCampaignCanvasActionsEnvelope,
} from '@/lib/campaign-canvas/agent-actions';
import {
  type LiveChangeDecision,
  latestLiveChangeOf,
  liveChangeByPartIdOf,
} from '@/lib/campaign-canvas/liveChange';
import {
  buildCampaignCanvasProposalBlock,
  type CampaignCanvasPayload,
} from '@/lib/campaign-canvas/payload';
import {
  campaignIdsOfPreview,
  type PortfolioViewModel,
  portfolioOfMessage,
} from '@/lib/campaign-canvas/portfolio';
import {
  latestStructureDiffFor,
  type ScaffoldStructureDiff,
} from '@/lib/campaign-canvas/scaffoldDiff';
import {
  liveChangeVersionsOf,
  scaffoldVersionsOf,
  type VersionLine,
} from '@/lib/campaign-canvas/versions';
import { clearJainaMemory, stopJainaSession } from '@/lib/jaina/chatControls';
import { useJainaConversationSidebarStore } from '@/lib/jaina/conversation-sidebar-store';
import {
  createConversationSessionResponseSchema,
  type JainaConversationMessage,
  type JainaConversationRun,
  type JainaConversationSession,
  jainaConversationListResponseSchema,
  jainaConversationRunsHydrationResponseSchema,
  jainaConversationUiListResponseSchema,
  mapConversationCreateResponse,
  sessionActivityAt,
} from '@/lib/jaina/conversations';
import {
  type OperatorActionOutcome,
  operatorActionOutcome,
  operatorDispatchRefusal,
} from '@/lib/jaina/operatorOutcome';
import { jainaRunFailureNotice } from '@/lib/jaina/runFailureNotice';
import {
  frontendCheckpointReportSchema,
  type JainaObjectiveStatus,
  type JainaOperatorAction,
  type JainaPlanAction,
  type JainaScaffoldAction,
  type JainaToolAction,
} from '@/lib/jaina/schemas';
import {
  canvasActionsOf,
  projectTranscriptMessage,
  type TranscriptProjectionCache,
} from '@/lib/jaina/uiMessageProjection';
import { isPersistedResultStub, parsePersistedResultWrapper } from '@/lib/jaina/unwrapping';
import { useBrandSkills } from '@/lib/organic/skills';
import { usePaidMediaPerformanceStore } from '@/lib/paid-media/performance-store';
import type { CampaignPerformanceRow } from '@/lib/paid-media/performance-types';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { cn } from '@/lib/utils';
import { JainaAnalysisProgress } from './components/JainaAnalysisProgress';
import { JainaConversationSidebar } from './components/JainaConversationSidebar';
import { JainaEmptyState } from './components/JainaEmptyState';
import { JainaHeader } from './components/JainaHeader';
import { JainaMessageItem } from './components/JainaMessageItem';
import { JainaOutboxTurn } from './components/JainaOutboxTurn';
import { JainaRunProgressIndicator } from './components/JainaRunProgress';
import { JainaUnansweredNotice } from './components/JainaUnansweredNotice';

/**
 * Tool name to database gate. The database enforces gate ORDER, so a wrong mapping
 * would not fail loudly — it would open the wrong gate.
 */
const SCAFFOLD_GATE_BY_TOOL_NAME: Record<string, PaidScaffoldGate> = {
  paid_scaffold_build: 'build',
  paid_scaffold_populate: 'populate',
  paid_scaffold_activate: 'activate',
};

import type { PlanStatus } from '@/components/ai-elements/plan';
import { jainaAccountForPlatform, jainaAccountOptions, jainaTurnAccounts } from './accountOptions';
import type { PlanFeedbackPayload } from './components/PlanSection';
import { deriveJainaAnchors, milestonesForJainaMessage } from './deriveJainaAnchors';
import { getReportSummary, hasReportContent } from './jainaUtils';
import { normalizePersistedObjectiveStatus } from './objectiveStatus';
import { parsePersistedReportV2Value, parsePersistedReportValue } from './persistedReport';
import { withPipelineMentions } from './pipelineMentions';
import {
  enqueueMessage,
  type QueuedJainaMessage,
  removeQueuedMessage,
  shouldQueueSubmission,
  updateQueuedMessageContent,
} from './queueing';
import { isRepeatSubmission, type SubmissionStamp, submissionKey } from './sendGuard';
import type { JainaChatMessage } from './types';

const HISTORY_TIMEOUT_MS = READ_TIMEOUT_MS * 3;

/** Why a send failed, as a clause ending in a period, in the UI language. */
const LOAD_FAILURE_WHY = {
  timeout: 'the_server_didn_t_answer_in_time_6d9fda3',
  offline: 'no_connection_to_the_server_b6b599e',
  server_error: 'the_service_answered_with_an_error_0727d89',
  unexpected_shape: 'the_data_came_back_in_an_unexpected_shape_3316716',
  refused: 'the_request_was_refused_c436166',
} as const satisfies Record<Exclude<LoadFailureCause, 'unknown'>, string>;

/** One turn as the surface hands it to `dispatchMessage`. */
type JainaDispatchInput = {
  query: string;
  canvas: boolean;
  clarificationId?: string;
  images?: Array<{ url: string; name?: string; mediaType?: string }>;
  // Kept separate from `images` on purpose — that field is the pixels path, where
  // Jaina's media resolver warns on anything that is not an image.
  documents?: AgentDocumentAttachment[];
  documentScopeKey?: string;
  inlineTextContext?: string;
  references?: AgentMentionReference[];
  planAction?: JainaPlanAction;
  scaffoldAction?: JainaScaffoldAction;
  toolAction?: JainaToolAction;
  operatorAction?: JainaOperatorAction;
  forceReportArtifact?: boolean;
  silentUserMessage?: boolean;
  /**
   * The caller shows a failed conversation setup itself, where the question was asked, so the
   * toast would say it a second time — and for five seconds only.
   */
  setupFailureShownInline?: boolean;
  onDispatchError?: (message: string) => void;
};

/** A queued message as the turn it becomes when it leaves the queue. */
const dispatchInputOfQueued = (message: QueuedJainaMessage): JainaDispatchInput => ({
  query: message.content,
  canvas: message.canvas,
  clarificationId: message.clarificationId,
  images: message.images,
  inlineTextContext: message.inlineTextContext,
  references: message.references,
  forceReportArtifact: message.forceReportArtifact,
});

/**
 * A question on its way out that is not in the transcript yet: `sending` while its conversation
 * is set up, `failed` when that setup failed — kept, with the reason, until it is retried or
 * discarded (PP-DT-C-jaina-send-failure-is-silent).
 */
type OutboxTurn =
  | { input: JainaDispatchInput; status: 'sending' }
  | { input: JainaDispatchInput; status: 'failed'; reason: string };

export { parsePersistedResultWrapper } from '@/lib/jaina/unwrapping';

/** A function whose identity never changes and which always calls the latest `handler`. */
function useStableHandler<Args extends unknown[], Result>(
  handler: (...args: Args) => Result,
): (...args: Args) => Result {
  const latest = React.useRef(handler);
  React.useEffect(() => {
    latest.current = handler;
  }, [handler]);
  return React.useCallback((...args: Args) => latest.current(...args), []);
}

function ConversationSkeleton() {
  return (
    <div className="space-y-6 px-4 py-6" aria-hidden="true">
      <div className="flex justify-end">
        <Skeleton className="h-9 w-48 rounded-2xl" />
      </div>
      <div className="flex flex-col gap-2">
        <Skeleton className="h-4 w-3/4 rounded" />
        <Skeleton className="h-4 w-2/3 rounded" />
        <Skeleton className="h-4 w-1/2 rounded" />
      </div>
      <div className="flex justify-end">
        <Skeleton className="h-9 w-64 rounded-2xl" />
      </div>
      <div className="flex flex-col gap-2">
        <Skeleton className="h-4 w-4/5 rounded" />
        <Skeleton className="h-4 w-3/5 rounded" />
        <Skeleton className="h-4 w-2/5 rounded" />
        <Skeleton className="h-4 w-3/4 rounded" />
      </div>
    </div>
  );
}

type JainaChatSurfaceProps = {
  brandProfileId: string;
  brandName: string;
  adAccountId: string | null;
  campaignId?: string | null;
  campaignCanvasPayload?: CampaignCanvasPayload | null;
  userId?: string | null;
  initialSessionId?: string | null;
  requestedCreative?: CampaignCreativeRequest | null;
  onCreativeRequestConsumed?: () => void;
  initialPrompt?: string | null;
  onInitialPromptConsumed?: () => void;
  /** The platform a deep link was asked from (the Optimizer's Google or TikTok tab): the turn
   *  is scoped to the brand's account there when it has one. */
  platform?: PlatformId | null;
  /** The deep link asked for a new conversation (an Ask-Jaina chip's `new=1`): open a fresh
   *  session for its question instead of the most recent conversation. */
  startNewConversation?: boolean;
  /**
   * A gated call a button OUTSIDE the transcript opened — the canvas's "Deploy paused". It is
   * posted once as an `operator_action` (no model turn) and its approval card lands in this
   * transcript, where it is answered like every other gate. `id` makes a repeat click a new
   * request rather than a no-op.
   */
  operatorActionRequest?: OperatorActionRequestProp | null;
  onOperatorActionConsumed?: () => void;
  /** How that request ended: its gate opened, or the reason it did not. */
  onOperatorActionSettled?: (id: string, outcome: OperatorActionOutcome) => void;
  onCanvasActionApplied?: () => void;
  /**
   * A host with a companion canvas beside the chat (the Scale page). Called with the thread's
   * latest scaffold — `proposed` when Jaina just proposed it, `thread` when a loaded thread
   * carries one, `expand` when a card's Expand asked for it — so the canvas shows what the
   * conversation is about. `diff` is the Backend's per-node diff when the thread drew one for
   * that scaffold (a campaign copy), so the canvas marks exactly what the copy adds.
   */
  onScaffoldFocus?: (
    parentScaffoldId: string,
    reason: 'proposed' | 'thread' | 'expand',
    diff: ScaffoldStructureDiff | null,
    /** The scaffold's versions the thread drew, for the canvas's version line. */
    versions?: VersionLine | null,
  ) => void;
  /**
   * A host with a companion canvas (the Scale page). Called with the thread's newest live-edit
   * preview (`paid.live_change_preview`) and the decision on its approval, every time either
   * changes. `opened` is true the first time a preview arrives live, so the host opens its
   * canvas then and only then: a loaded thread or a later decision never reopens it.
   */
  onLiveChangeFocus?: (focus: {
    preview: LiveChangePreviewPayload;
    decision: LiveChangeDecision;
    opened: boolean;
    /** Every proposal the thread made for this campaign, for the canvas's version line. */
    versions?: VersionLine | null;
    /**
     * Answers the preview's pending approval with the chat card's own decision and choice.
     * Absent when the thread holds no approval to answer (a decided edit, a proposal).
     */
    onDecide?: (decision: 'approve' | 'deny', variant?: JainaApprovalVariant) => void;
    /** The decision already sent for this approval, from the card or the canvas. */
    pendingDecision?: 'approve' | 'deny' | null;
    /** The choices the gated tool's card offers (budget changes: apply, or pause for review). */
    variants?: ReadonlyArray<{ variant: JainaApprovalVariant; label: string }> | null;
  }) => void;
  /**
   * A host with a companion canvas. Called when a turn changes several campaigns at once (a
   * portfolio): `opened` the first time such a turn arrives live, or when its card's "Open in
   * canvas" asks. `versionsByRow` carries each row's version line across the thread.
   */
  onPortfolioFocus?: (focus: {
    messageId: string;
    portfolio: PortfolioViewModel;
    versionsByRow: Record<string, VersionLine>;
    opened: boolean;
  }) => void;
  /**
   * A turn a button OUTSIDE the transcript sends as the person — the canvas's "Generate with
   * Jaina". Sent once per `id`, after any turn in flight ends. Spend inside it still stops at
   * its own approval card.
   */
  autoSendPrompt?: { id: string; text: string } | null;
  onAutoSendConsumed?: () => void;
  /**
   * Whether a run, a queued turn or an unsent turn holds this conversation. A button outside the
   * transcript that sends a turn stays disabled for as long, so its click is never sent into a
   * busy conversation.
   */
  onRunInFlightChange?: (inFlight: boolean) => void;
  /**
   * Opens the optimizer's account read for a cited optimizer figure in an answer.
   *
   * The surface only forwards it: honouring it means moving the paid-media tab AND the
   * optimizer's URL view, and neither belongs to a chat surface that also mounts on the
   * campaign canvas route. It must be referentially stable — `JainaMessageItem` is memoized.
   */
  onOpenAccountRead?: (readId: string) => void;
  goalsAccessEnabled?: boolean;
  /** False where the host already shows the brand and ad account (the Scale page's header
   *  chip); the canvas panel has no such chip and keeps them in the chat header. */
  showAccountScope?: boolean;
  className?: string;
};

export type OperatorActionRequestProp = {
  id: string;
  action: JainaOperatorAction;
  displayText: string;
};

type ReportArtifactJobStatus = 'pending' | 'running' | 'done' | 'failed';

type ReportArtifactJobTracker = {
  jobId: string;
  status: ReportArtifactJobStatus;
  reportModel?: string;
  statusEndpoint: string;
  fileUrlEndpoint: string;
  fileUrl?: string;
  error?: string;
};

const REPORT_ARTIFACT_POLL_INTERVAL_MS = 3500;

type JainaMentionAdSet = {
  id: string;
  name: string;
  status?: string;
};

function matchesJainaMentionQuery(
  query: string,
  values: Array<string | null | undefined>,
): boolean {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return true;
  return values.some((value) => value?.toLowerCase().includes(normalized));
}

function formatMetricHint(
  campaign: CampaignPerformanceRow,
  uiTranslate?: ScaleCopy,
  uiLocale: UiLocale = 'en',
): string | undefined {
  const spend = campaign.metrics?.spend;
  const roas = campaign.metrics?.roas;
  if (typeof spend !== 'number' && typeof roas !== 'number') return undefined;
  const parts: string[] = [];
  if (typeof spend === 'number') {
    parts.push(
      uiTranslate
        ? uiTranslate('helper_a87b7e181295', { v0: Math.round(spend).toLocaleString(uiLocale) })
        : `$${Math.round(spend).toLocaleString(uiLocale)} spend`,
    );
  }
  if (typeof roas === 'number') {
    parts.push(
      uiTranslate
        ? uiTranslate('helper_88e52fb165ca', { v0: formatDecimal(roas, 2, uiLocale) })
        : `${formatDecimal(roas, 2, uiLocale)} ROAS`,
    );
  }
  return parts.join(' · ');
}

function createCampaignReference(
  campaign: CampaignPerformanceRow,
  adAccountId: string,
): AgentMentionReference {
  return {
    id: campaign.id,
    type: 'campaign',
    label: campaign.name,
    source: 'jaina',
    metadata: {
      campaignId: campaign.id,
      adAccountId,
      platform: 'meta',
      status: campaign.status,
      objective: campaign.objective,
    },
  };
}

/** The campaign's figures as the picker loaded them, for the tagged-data preview. */
function campaignDataPreview(
  campaign: CampaignPerformanceRow,
  uiTranslate?: ScaleCopy,
  uiLocale: UiLocale = 'en',
): MentionDataPreview | undefined {
  const metrics = campaign.metrics;
  if (!metrics) return undefined;
  const change = (key: string) => campaign.comparison?.[key]?.percentageChange ?? null;
  return {
    window: uiTranslate ? uiTranslate('last_7_days_0603dec') : 'Last 7 days',
    stats: [
      {
        label: uiTranslate ? uiTranslate('spend_85f3d55') : 'Spend',
        value: `$${Math.round(metrics.spend).toLocaleString(uiLocale)}`,
        change: change('spend'),
      },
      { label: 'ROAS', value: formatDecimal(metrics.roas, 2, uiLocale), change: change('roas') },
      { label: 'CTR', value: `${formatDecimal(metrics.ctr, 2, uiLocale)}%`, change: change('ctr') },
    ],
    series: (campaign.trends ?? []).slice(-7).map((point) => point.spend ?? 0),
  };
}

function createCampaignSuggestion(
  campaign: CampaignPerformanceRow,
  adAccountId: string,
  options?: { children?: boolean },
  uiTranslate?: ScaleCopy,
  uiLocale: UiLocale = 'en',
): AgentMentionSuggestion {
  const metricHint = formatMetricHint(campaign, uiTranslate, uiLocale);
  return {
    key: `${options?.children ? 'campaign-adsets' : 'campaign'}:${campaign.id}`,
    label: options?.children
      ? uiTranslate
        ? uiTranslate('jainaCampaignAdsets', { name: campaign.name })
        : `Ad sets in ${campaign.name}`
      : campaign.name,
    type: 'campaign',
    source: 'jaina',
    group: options?.children
      ? uiTranslate
        ? uiTranslate('ad_sets_5d00190')
        : 'Ad Sets'
      : uiTranslate
        ? uiTranslate('campaigns_30e9a08')
        : 'Campaigns',
    description: [campaign.status, campaign.objective, metricHint].filter(Boolean).join(' · '),
    badge: options?.children
      ? uiTranslate
        ? uiTranslate('jainaChoose')
        : 'choose'
      : uiTranslate
        ? uiTranslate('optimizer_entityCampaign')
        : 'campaign',
    reference: createCampaignReference(campaign, adAccountId),
    ...(options?.children
      ? {}
      : { dataPreview: campaignDataPreview(campaign, uiTranslate, uiLocale) }),
    ...(options?.children
      ? {
          childrenLabel: uiTranslate ? uiTranslate('jainaCampaignChooseAdset') : 'Choose an ad set',
        }
      : {}),
  };
}

function normalizeIdentity(value: string | null | undefined): string {
  return (value ?? '').trim().toLowerCase();
}

function createJainaSessionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `jaina-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function createQueuedMessageId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `queued-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function normalizeSessionTitle(value: string | null | undefined): string | null {
  const trimmed = (value ?? '').trim();
  if (!trimmed) return null;
  if (trimmed.toLowerCase() === 'execution plan') return null;
  return trimmed;
}

function asPlainRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function getNestedRecord(
  record: Record<string, unknown>,
  key: 'data' | 'job',
): Record<string, unknown> | null {
  return asPlainRecord(record[key]);
}

function getStringFromRecords(
  records: Array<Record<string, unknown> | null>,
  keys: string[],
): string | undefined {
  for (const record of records) {
    if (!record) continue;
    for (const key of keys) {
      const value = record[key];
      if (typeof value === 'string' && value.trim().length > 0) {
        return value.trim();
      }
    }
  }
  return undefined;
}

function normalizeReportArtifactJobStatus(value: unknown): ReportArtifactJobStatus {
  const status = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (['done', 'completed', 'complete', 'ready', 'success', 'succeeded'].includes(status)) {
    return 'done';
  }
  if (['failed', 'failure', 'error', 'errored'].includes(status)) return 'failed';
  if (['running', 'processing', 'in_progress', 'generating'].includes(status)) {
    return 'running';
  }
  return 'pending';
}

function resolveReportArtifactEndpoint(endpoint: string | undefined, fallback: string): string {
  const candidate = endpoint?.trim();
  if (candidate?.startsWith('/api/agents/jaina/')) return candidate;
  return fallback;
}

function buildReportArtifactJobTracker(
  job: NonNullable<ReturnType<typeof createReportArtifactJobFromEvent>>,
): ReportArtifactJobTracker {
  return {
    jobId: job.jobId,
    status: job.status,
    reportModel: job.reportModel,
    statusEndpoint: resolveReportArtifactEndpoint(
      job.statusEndpoint,
      `/api/agents/jaina/report-artifacts/jobs/${job.jobId}`,
    ),
    fileUrlEndpoint: resolveReportArtifactEndpoint(
      job.fileUrlEndpoint,
      `/api/agents/jaina/report-artifacts/jobs/${job.jobId}/file-url`,
    ),
  };
}

async function readErrorMessage(response: Response, fallback: string): Promise<string> {
  const detail = await response.text().catch(() => fallback);
  if (!detail) return fallback;
  try {
    const parsed = JSON.parse(detail) as { error?: unknown };
    if (typeof parsed.error === 'string' && parsed.error.length > 0) {
      return parsed.error;
    }
  } catch {
    // plain text
  }
  return detail;
}

function createReportArtifactJobFromEvent(job: JainaChatMessage['reportArtifactJob']): {
  jobId: string;
  status: ReportArtifactJobStatus;
  reportModel?: string;
  statusEndpoint?: string;
  fileUrlEndpoint?: string;
} | null {
  if (!job?.job_id) return null;
  return {
    jobId: job.job_id,
    status: normalizeReportArtifactJobStatus(job.status),
    reportModel: job.report_model,
    statusEndpoint: job.status_endpoint,
    fileUrlEndpoint: job.file_url_endpoint,
  };
}

function extractReportArtifactJobStatus(payload: unknown): {
  status: ReportArtifactJobStatus;
  error?: string;
} {
  const root = asPlainRecord(payload) ?? {};
  const data = getNestedRecord(root, 'data');
  const job = getNestedRecord(root, 'job');
  const status = getStringFromRecords([root, data, job], ['status', 'state']);
  const error = getStringFromRecords([root, data, job], ['error', 'error_message', 'message']);
  return {
    status: normalizeReportArtifactJobStatus(status),
    error,
  };
}

function extractReportArtifactFileUrl(payload: unknown): string | undefined {
  const root = asPlainRecord(payload) ?? {};
  const data = getNestedRecord(root, 'data');
  const job = getNestedRecord(root, 'job');
  return getStringFromRecords([root, data, job], ['url', 'file_url', 'signed_url', 'download_url']);
}

function parsePersistedReport(
  message: JainaConversationMessage,
): JainaChatMessage['report'] | undefined {
  return parsePersistedReportValue({
    report: message.report,
    content: message.content,
    reasoning: message.reasoning,
  });
}

function parsePersistedReportV2(
  message: JainaConversationMessage,
): JainaChatMessage['reportV2'] | undefined {
  return parsePersistedReportV2Value({
    report: message.report,
    content: message.content,
    reasoning: message.reasoning,
  });
}

function deriveObjectivesFromReport(
  report: JainaChatMessage['report'] | undefined,
): JainaChatMessage['objectives'] | undefined {
  if (!report || ('type' in report && report.type === 'direct_answer')) {
    return undefined;
  }

  const parsedReport = frontendCheckpointReportSchema.safeParse(report);
  if (!parsedReport.success) {
    return undefined;
  }

  if (
    !Array.isArray(parsedReport.data.execution_objectives) ||
    parsedReport.data.execution_objectives.length === 0
  ) {
    return undefined;
  }

  const objectives = parsedReport.data.execution_objectives
    .filter((objective) => typeof objective?.id === 'string' && objective.id.trim().length > 0)
    .map((objective) => ({
      ...objective,
      id: objective.id,
      title: objective.title || objective.id,
      status: normalizePersistedObjectiveStatus(objective.status),
      description: objective.details ?? objective.scope ?? undefined,
    }));

  return objectives.length > 0 ? objectives : undefined;
}

const messageObjectiveStatusRank: Record<JainaObjectiveStatus, number> = {
  pending: 0,
  in_progress: 1,
  deferred: 1,
  partial: 2,
  blocked: 2,
  failed: 2,
  cancelled: 2,
  completed: 3,
};

function mergeMessageObjectives(
  persistedObjectives: JainaChatMessage['objectives'],
  localObjectives: JainaChatMessage['objectives'],
): JainaChatMessage['objectives'] | undefined {
  if (!localObjectives || localObjectives.length === 0) return persistedObjectives;
  if (!persistedObjectives || persistedObjectives.length === 0) return localObjectives;

  const byId = new Map<string, NonNullable<JainaChatMessage['objectives']>[number]>();
  const titleToId = new Map<string, string>();

  for (const objective of persistedObjectives) {
    byId.set(objective.id, objective);
    titleToId.set(objective.title.trim().toLowerCase(), objective.id);
  }

  for (const localObjective of localObjectives) {
    const titleKey = localObjective.title.trim().toLowerCase();
    const targetId = byId.has(localObjective.id)
      ? localObjective.id
      : (titleToId.get(titleKey) ?? localObjective.id);
    const persistedObjective = byId.get(targetId);

    if (!persistedObjective) {
      byId.set(targetId, localObjective);
      titleToId.set(titleKey, targetId);
      continue;
    }

    const localRank = messageObjectiveStatusRank[localObjective.status];
    const persistedRank = messageObjectiveStatusRank[persistedObjective.status];
    const status = localRank >= persistedRank ? localObjective.status : persistedObjective.status;

    byId.set(targetId, {
      ...persistedObjective,
      ...localObjective,
      id: targetId,
      title: localObjective.title || persistedObjective.title,
      description: localObjective.description ?? persistedObjective.description,
      status,
    });
  }

  return Array.from(byId.values());
}

function objectivesChanged(
  previous: JainaChatMessage['objectives'],
  next: JainaChatMessage['objectives'],
): boolean {
  return JSON.stringify(previous ?? []) !== JSON.stringify(next ?? []);
}

function deriveObjectivesFromPersistedSources(input: {
  message: JainaConversationMessage;
  report: JainaChatMessage['report'] | undefined;
}): JainaChatMessage['objectives'] | undefined {
  if (Array.isArray(input.message.objectives) && input.message.objectives.length > 0) {
    return input.message.objectives as JainaChatMessage['objectives'];
  }

  const report = input.report;
  if (!report || ('type' in report && report.type === 'direct_answer')) {
    return undefined;
  }

  const parsedReport = frontendCheckpointReportSchema.safeParse(report);
  if (!parsedReport.success) {
    return undefined;
  }

  if (
    !Array.isArray(parsedReport.data.execution_objectives) ||
    parsedReport.data.execution_objectives.length === 0
  ) {
    return undefined;
  }

  const objectives = parsedReport.data.execution_objectives
    .filter((objective) => typeof objective?.id === 'string' && objective.id.trim().length > 0)
    .map((objective) => ({
      ...objective,
      id: objective.id,
      title: objective.title || objective.id,
      status: normalizePersistedObjectiveStatus(objective.status),
      description: objective.details ?? objective.scope ?? undefined,
    }));

  return objectives.length > 0 ? objectives : undefined;
}

function isFallbackCheckpointMessage(content: string): boolean {
  return /synthesis summary unavailable/i.test(content);
}

function isPersistedErrorMessage(content: string): boolean {
  const normalized = content.trim().toLowerCase();
  if (!normalized) return false;
  return (
    normalized === 'stream error' ||
    normalized.startsWith('jaina error') ||
    normalized.startsWith('malformed ') ||
    normalized.startsWith('invalid ') ||
    normalized.includes('failed to parse jaina stream event json')
  );
}

function findPendingPlanId(messages: JainaChatMessage[]): string | null {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const plan = messages[i].plan;
    if (plan?.status === 'awaiting_approval') return plan.id;
  }
  return null;
}

/**
 * Human-in-the-loop gate state the persisted snapshot CANNOT rebuild.
 *
 * The backend stores an assistant turn's text; it does not store which approval that
 * turn is waiting on. So a message that reaches this merge holding a pending approval
 * is the only copy of it, and letting the persisted row win deletes the card the user
 * has to answer — with no error and no log, on the one turn where silence is the
 * failure. Observed live: a gate pause persists the deterministic sentence "I need
 * your approval before I create anything on Meta.", the contents match exactly, and
 * the local copy carrying the approval is discarded a moment after it renders.
 */
const hasGateState = (message: JainaChatMessage): boolean =>
  Boolean(message.scaffold) ||
  (message.pendingToolApprovals?.length ?? 0) > 0 ||
  Object.keys(message.resolvedApprovals ?? {}).length > 0;

// A session whose last_message_at was lost still has an update time; sort on the same
// fallback the sidebar prints, so the list order and the shown time never disagree.
function activityTime(session: JainaConversationSession): number {
  const at = sessionActivityAt(session);
  return at ? new Date(at).getTime() : 0;
}

function sortConversationSessions(
  sessions: JainaConversationSession[],
): JainaConversationSession[] {
  const sorted = [...sessions];
  sorted.sort((a, b) => {
    const aLast = activityTime(a);
    const bLast = activityTime(b);
    if (aLast !== bLast) return bLast - aLast;
    return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
  });
  return sorted;
}

function upsertConversationSession(
  sessions: JainaConversationSession[],
  nextSession: JainaConversationSession,
): JainaConversationSession[] {
  const existingIndex = sessions.findIndex(
    (session) => session.sessionId === nextSession.sessionId,
  );
  if (existingIndex === -1) {
    return sortConversationSessions([nextSession, ...sessions]);
  }

  const updated = [...sessions];
  updated[existingIndex] = nextSession;
  return sortConversationSessions(updated);
}

export function JainaChatSurface({
  brandProfileId,
  brandName,
  adAccountId,
  campaignId,
  campaignCanvasPayload,
  userId,
  initialSessionId,
  requestedCreative,
  onCreativeRequestConsumed,
  initialPrompt,
  onInitialPromptConsumed,
  platform = null,
  startNewConversation = false,
  operatorActionRequest = null,
  onOperatorActionConsumed,
  onOperatorActionSettled,
  onCanvasActionApplied,
  onScaffoldFocus,
  onLiveChangeFocus,
  onPortfolioFocus,
  autoSendPrompt = null,
  onRunInFlightChange,
  onAutoSendConsumed,
  onOpenAccountRead,
  goalsAccessEnabled = process.env.NODE_ENV !== 'production',
  showAccountScope = true,
  className,
}: JainaChatSurfaceProps) {
  const uiLocale = useLocale();
  const formatUiError = useUiErrorMessage();
  const uiText = useTranslations('scale');
  const { show } = useToast();
  const { integrations } = useBrandIntegrations(brandProfileId);
  // The `/` menu the organic agent shows: Jaina passes typed shortcuts to its headless tools.
  const { all: slashSkills } = useBrandSkills(brandProfileId);
  const { processAIAction } = useCampaignAI();
  const loadCampaignPerformance = usePaidMediaPerformanceStore(
    (store) => store.loadCampaignPerformance,
  );
  const supabase = React.useMemo(() => createSupabaseBrowserClient(), []);
  const prefersReducedMotion = useReducedMotion();

  // Transport notices, which are deliberately NOT transcript entries. The heartbeat only keeps
  // a proxy from closing an idle connection. The fence says this turn is parked behind one that
  // is already running for the same session — the NDJSON wire sent that too and Jaina's reader
  // dropped it on the floor, so a queued turn looked like a turn that did nothing.
  const handleStreamNotice = React.useCallback(
    (notice: Record<string, unknown>) => {
      if (notice.type !== AGENT_RUN_QUEUED) return;
      show({
        title: uiText('queued_behind_the_current_turn_38e200c'),
        description: uiText('jaina_is_still_finishing_the_previous_request_648b38e'),
        variant: 'info',
      });
    },
    [show, uiText],
  );

  // The optional sub-brand scope. Brand identity is unchanged; what narrows on the Backend
  // is the evidence — ad accounts and the documents the turn may read.
  const activeProjectId = useActiveProjectOptional()?.activeProjectId ?? null;
  const accountScopeOptions = React.useMemo(
    () => jainaAccountOptions(adAccountId, integrations),
    [adAccountId, integrations],
  );
  const [selectedAdAccountIds, setSelectedAdAccountIds] = React.useState<string[]>(() =>
    adAccountId ? [adAccountId] : [],
  );
  const platformAccountId = jainaAccountForPlatform(accountScopeOptions, platform)?.id ?? null;
  React.useEffect(() => {
    const scoped = platformAccountId ?? adAccountId;
    setSelectedAdAccountIds(scoped ? [scoped] : []);
  }, [adAccountId, platformAccountId]);

  const [isJainaProMode, setIsJainaProMode] = React.useState(false);
  const { isCollapsed: isSidebarCollapsed, toggle: toggleSidebarCollapsed } =
    useCollapsibleConversations('jaina:conversations-collapsed');
  const [reportArtifactJob, setReportArtifactJob] = React.useState<ReportArtifactJobTracker | null>(
    null,
  );
  const [isReportArtifactDownloading, setIsReportArtifactDownloading] = React.useState(false);
  const [pendingReportArtifactResponseId, setPendingReportArtifactResponseId] = React.useState<
    string | null
  >(null);
  const [optimisticApprovalDecisions, setOptimisticApprovalDecisions] = React.useState<
    Record<string, ToolApprovalDecision>
  >({});
  const [optimisticPlanStatusById, setOptimisticPlanStatusById] = React.useState<
    Record<string, PlanStatus>
  >({});
  const [sessionId, setSessionId] = React.useState<string>(() => createJainaSessionId());
  const attachments = useChatAttachments({ brandId: brandProfileId, sessionId });
  // Lifted out under a distinct name: handleSubmit takes an `attachments` parameter
  // that shadows the controller, so the scope key has to be captured here.
  const attachmentScopeKey = attachments.scopeKey;

  const [conversationSessions, setConversationSessions] = React.useState<
    JainaConversationSession[]
  >([]);
  const [sessionTitleById, setSessionTitleById] = React.useState<Record<string, string>>({});

  // Which messages this reader LOADED rather than watched arrive. The report acknowledges its own
  // delivery by that distinction — `live_render` versus `hydration_replay` — and that ack is the
  // quality signal the Backend grades reports on. The SDK does not record where a message came
  // from, so the surface, which does the loading, keeps the list.
  const [historyMessageIds, setHistoryMessageIds] = React.useState<ReadonlySet<string>>(
    () => new Set(),
  );

  // The history a session's chat is BUILT from. `useChat` keeps one chat per id: a new id builds a
  // new chat from `initialMessages` and stops the old one. So a conversation switch has to carry
  // its history in, rather than write it through the setter of the chat being replaced.
  const [chatSeed, setChatSeed] = React.useState<{
    sessionId: string;
    messages: JainaUIMessage[];
  } | null>(null);

  // The Backend's billing gate refused the last turn (402). Rendered in the transcript with the
  // control that unblocks it, and cleared the moment a new turn is sent or the context changes;
  // the ref is what the dispatch-failure toast reads synchronously so the refusal is said once.
  const [paymentRequired, setPaymentRequired] = React.useState<BillingPaymentRequired | null>(null);
  const paymentRequiredRef = React.useRef<BillingPaymentRequired | null>(null);
  const handlePaymentRequired = React.useCallback((body: BillingPaymentRequired) => {
    paymentRequiredRef.current = body;
    setPaymentRequired(body);
  }, []);

  const {
    messages: uiMessages,
    status: chatStatus,
    error: chatError,
    sendTurn,
    stop: stopChat,
    setMessages: setUiMessages,
    resumeStream,
    clearError: clearChatError,
    resumeSettledSessionId,
  } = useJainaChat({
    sessionId,
    initialMessages: chatSeed?.sessionId === sessionId ? chatSeed.messages : undefined,
    onNotice: handleStreamNotice,
    onPaymentRequired: handlePaymentRequired,
  });

  React.useEffect(() => {
    if (chatStatus !== 'submitted') return;
    paymentRequiredRef.current = null;
    setPaymentRequired(null);
  }, [chatStatus]);
  React.useEffect(() => {
    paymentRequiredRef.current = null;
    setPaymentRequired(null);
  }, [sessionId, adAccountId]);
  // The CURRENT chat's setter, for async loads. `setMessages` is bound to one chat and changes
  // identity with it, so an effect that depends on it re-runs on every conversation switch — the
  // bootstrap did, and re-running it navigated straight back to the most recent conversation.
  const setUiMessagesRef = React.useRef(setUiMessages);
  React.useEffect(() => {
    setUiMessagesRef.current = setUiMessages;
  }, [setUiMessages]);
  const isStreaming = chatStatus === 'submitted' || chatStatus === 'streaming';

  // ONE transcript. `useChat.messages` is it — live turn, resumed turn and persisted history
  // alike. There used to be three: this reader's own NDJSON fold, a second fold of the
  // app-level store's frame log for a run it did not own, and the persisted snapshot, merged
  // pairwise. `resume: true` replaces the second (the SDK reconnects on GET and the Backend
  // replays the durable log through the same adapter the live path uses), and history arrives
  // already parts-shaped, which replaces the third.
  //
  // A `silent` user message is an approval verdict the request schema forced us to send. It is
  // not something a reader typed, so it never reaches the transcript.
  //
  // Projected through a per-message cache: a chunk replaces only the streaming message object, so
  // every other message comes back as the same object and its memoized item does not re-render.
  const projectionCacheRef = React.useRef<TranscriptProjectionCache>(new WeakMap());
  const messages = React.useMemo(() => {
    const streamingMessage = isStreaming ? uiMessages.at(-1) : undefined;
    return uiMessages
      .filter((message) => message.metadata?.silent !== true)
      .map((message) =>
        projectTranscriptMessage(projectionCacheRef.current, message, {
          isStreaming: message === streamingMessage,
          uiTranslate: uiText,
          optimisticPlanStatusById,
          deliverySource: historyMessageIds.has(message.id) ? 'hydration_replay' : 'live_render',
        }),
      );
  }, [uiMessages, isStreaming, optimisticPlanStatusById, historyMessageIds, uiText]);

  const uiMessageById = React.useMemo(
    () => new Map(uiMessages.map((message) => [message.id, message])),
    [uiMessages],
  );

  const sessionContent = React.useMemo(
    () => jainaSessionContent(messages, uiText),
    [messages, uiText],
  );
  // PromptInput has no imperative handle; a tray click reaches the composer through this queue.
  const [queuedMentionSuggestions, setQueuedMentionSuggestions] = React.useState<
    AgentMentionSuggestion[]
  >([]);

  /** The turn on screen right now, projected once so the effects below share one object. */
  const liveMessage = uiMessages.at(-1) ?? null;
  // The turn the progress bar times: keyed by the reader's own message, so a new question starts
  // a new clock, and told the question so its label speaks the reader's language.
  const lastUserMessage = React.useMemo(
    () => uiMessages.findLast((message) => message.role === 'user'),
    [uiMessages],
  );
  const lastUserQuestion = React.useMemo(
    () =>
      (lastUserMessage?.parts ?? [])
        .map((part) => (part.type === 'text' ? part.text : ''))
        .join(' ')
        .trim(),
    [lastUserMessage],
  );
  const liveChatMessage = messages.at(-1) ?? null;
  const activeResponseId =
    isStreaming && liveChatMessage?.role === 'assistant' ? liveChatMessage.id : null;
  const pendingClarificationId = liveChatMessage?.pendingClarification?.id;

  // Per-viewed-session streaming from the app-level store: true when the conversation on screen
  // has a run in flight — whether this reader owns it (local `isStreaming`) or it is a detached
  // run still executing after the user switched away and came back. Drives the Stop control and
  // guards the queue so a returned-to running session doesn't dispatch a second turn.
  const viewedSessionStreaming = useAgentRunStore(isSessionStreaming(sessionId));
  // How this reader's last turn failed, as the transcript says it.
  const chatFailure = React.useMemo(
    () => (chatError ? jainaRunFailureNotice(chatError) : null),
    [chatError],
  );
  // A run this reader saw end in an error it cannot resume is over for this reader, whatever its
  // row still says. A row a killed process left `running` would otherwise hold Stop and the
  // composer lock forever over a turn that already said it was interrupted.
  const isViewedStreaming =
    isStreaming || (viewedSessionStreaming && chatFailure?.canResume !== false);

  const anchors = React.useMemo(() => deriveJainaAnchors(messages, uiText), [messages, uiText]);
  const [shaderState, setShaderState] = React.useState<'visible' | 'sweeping' | 'hidden'>(
    'visible',
  );
  const [shaderReady, setShaderReady] = React.useState(false);
  const [isHistoryLoading, setIsHistoryLoading] = React.useState(false);
  // Why the last history read failed, as a sentence for the sidebar; Retry bumps the attempt.
  const [historyError, setHistoryError] = React.useState<string | null>(null);
  const [historyAttempt, setHistoryAttempt] = React.useState(0);
  const retryHistory = React.useCallback(() => setHistoryAttempt((count) => count + 1), []);
  const [isConversationSwitching, setIsConversationSwitching] = React.useState(false);
  // True once the first history load has settled on its thread. `isHistoryLoading` cannot say
  // this: it starts false and flips true inside the same effect flush a mount-time send reads it.
  const [historyReady, setHistoryReady] = React.useState(false);
  const [deletingSessionId, setDeletingSessionId] = React.useState<string | null>(null);
  const [generatingSessionIds, setGeneratingSessionIds] = React.useState<Set<string>>(
    () => new Set(),
  );
  const [queuedMessages, setQueuedMessages] = React.useState<QueuedJainaMessage[]>([]);
  const [outboxTurn, setOutboxTurn] = React.useState<OutboxTurn | null>(null);
  const [editingQueueMessageId, setEditingQueueMessageId] = React.useState<string | null>(null);
  const [queueEditDraft, setQueueEditDraft] = React.useState('');
  const processedToolResultIdsRef = React.useRef<Set<string>>(new Set());
  const queryClient = useQueryClient();
  const processedCanvasEnvelopeKeysRef = React.useRef<Set<string>>(new Set());
  const processedReportArtifactJobIdsRef = React.useRef<Set<string>>(new Set());
  const persistedAssistantResponseIdsRef = React.useRef<Set<string>>(new Set());
  const conversationChannelRef = React.useRef<RealtimeChannel | null>(null);
  const activeSessionIdRef = React.useRef(sessionId);
  // Deep link (?sessionId=) wins over "most recent" exactly once, on first bootstrap.
  const deepLinkSessionIdRef = React.useRef(initialSessionId ?? null);
  // A new-conversation deep link skips "most recent" exactly once, on first bootstrap.
  const startNewConversationRef = React.useRef(startNewConversation);
  // Counts the conversations the reader chose or started ("+ New", a pick in the sidebar). The
  // first load opens the latest conversation only if the reader has chosen none by the time it
  // lands; otherwise it would put the old chat back over the one they just started.
  const conversationChoiceRef = React.useRef(0);
  const activeResponseIdRef = React.useRef<string | null>(null);
  const activeRunIdRef = React.useRef<string | undefined>(undefined);
  const streamBusyRef = React.useRef(false);
  const queueDispatchInFlightRef = React.useRef(false);
  // One click is one send (sendGuard.ts): the last submission and the ones still being set up.
  const lastSubmissionRef = React.useRef<SubmissionStamp | null>(null);
  const inFlightSubmissionKeysRef = React.useRef<Set<string>>(new Set());
  const promptInputWrapperRef = React.useRef<HTMLDivElement>(null);
  const mentionAdSetsCacheRef = React.useRef<Map<string, JainaMentionAdSet[]>>(new Map());

  const campaignMentionProvider = React.useMemo<AgentMentionProvider>(
    () => ({
      // The same cached campaign list the picker reads; the store only refetches once it is stale.
      getRecognizable: async () => {
        if (!adAccountId) return [];
        const campaigns = await loadCampaignPerformance(
          {
            brandId: brandProfileId,
            adAccountId,
            platform: 'meta',
            range: { preset: 'last_7d' },
          },
          { force: false },
        ).catch(() => [] as CampaignPerformanceRow[]);
        return campaigns.map((campaign) =>
          createCampaignSuggestion(campaign, adAccountId, undefined, uiText, uiLocale),
        );
      },
      getSuggestions: async ({ query }) => {
        if (!adAccountId) return [];
        const campaigns = await loadCampaignPerformance(
          {
            brandId: brandProfileId,
            adAccountId,
            platform: 'meta',
            range: { preset: 'last_7d' },
          },
          { force: false },
        ).catch(() => [] as CampaignPerformanceRow[]);

        const filteredCampaigns = campaigns
          .filter((campaign) =>
            matchesJainaMentionQuery(query, [campaign.name, campaign.status, campaign.objective]),
          )
          .slice(0, 8);

        return [
          ...filteredCampaigns.map((campaign) =>
            createCampaignSuggestion(campaign, adAccountId, undefined, uiText, uiLocale),
          ),
          ...filteredCampaigns.map((campaign) =>
            createCampaignSuggestion(campaign, adAccountId, { children: true }, uiText, uiLocale),
          ),
        ];
      },
      getChildSuggestions: async (parent) => {
        if (!adAccountId || !parent.reference) return [];
        const campaignId =
          typeof parent.reference.metadata?.campaignId === 'string'
            ? parent.reference.metadata.campaignId
            : parent.reference.id;
        const campaignName = parent.reference.label;
        const cached = mentionAdSetsCacheRef.current.get(campaignId);
        const adSets =
          cached ??
          (await supabase.functions
            .invoke(
              `paid-media-reporting/adsets?brandId=${brandProfileId}&adAccountId=${adAccountId}&campaignId=${campaignId}`,
              {
                method: 'POST',
                body: {
                  brandId: brandProfileId,
                  adAccountId,
                  campaignId,
                },
              },
            )
            .then(({ data, error }) => {
              if (error) throw new Error(error.message);
              const rows = Array.isArray((data as { adsets?: unknown[] } | null)?.adsets)
                ? (data as { adsets: unknown[] }).adsets
                : [];
              return rows
                .map((row): JainaMentionAdSet | null => {
                  if (!row || typeof row !== 'object') return null;
                  const record = row as Record<string, unknown>;
                  const id = typeof record.id === 'string' ? record.id : null;
                  const name = typeof record.name === 'string' ? record.name : null;
                  if (!id || !name) return null;
                  return {
                    id,
                    name,
                    status: typeof record.status === 'string' ? record.status : undefined,
                  };
                })
                .filter((row): row is JainaMentionAdSet => row !== null);
            })
            .catch(() => []));

        if (!cached) {
          mentionAdSetsCacheRef.current.set(campaignId, adSets);
        }

        return adSets.slice(0, 20).map((adSet) => ({
          key: `adset:${campaignId}:${adSet.id}`,
          label: adSet.name,
          type: 'adset' as const,
          source: 'jaina' as const,
          group: 'Ad Sets',
          description: [campaignName, adSet.status].filter(Boolean).join(' · '),
          badge: 'adset',
          reference: {
            id: adSet.id,
            type: 'adset' as const,
            label: adSet.name,
            source: 'jaina' as const,
            metadata: {
              adsetId: adSet.id,
              campaignId,
              campaignName,
              adAccountId,
              status: adSet.status,
            },
          },
        }));
      },
    }),
    [adAccountId, brandProfileId, loadCampaignPerformance, supabase, uiText, uiLocale],
  );
  const jainaMentionProvider = React.useMemo(
    () => withPipelineMentions(campaignMentionProvider, queryClient, brandProfileId, uiText),
    [brandProfileId, campaignMentionProvider, queryClient, uiText],
  );

  const setConversationSessionsWithCache = React.useCallback(
    (next: React.SetStateAction<JainaConversationSession[]>) => {
      setConversationSessions((previous) => {
        const resolved =
          typeof next === 'function'
            ? (next as (sessions: JainaConversationSession[]) => JainaConversationSession[])(
                previous,
              )
            : next;
        if (adAccountId) {
          useJainaConversationSidebarStore
            .getState()
            .setSessions({ brandProfileId, adAccountId }, resolved);
        }
        return resolved;
      });
    },
    [adAccountId, brandProfileId],
  );

  const getFreshConversationSessionsFromCache = React.useCallback(() => {
    if (!adAccountId) return null;
    return useJainaConversationSidebarStore.getState().getFreshSessions({
      brandProfileId,
      adAccountId,
    });
  }, [adAccountId, brandProfileId]);

  const currentSessionTitle = sessionTitleById[sessionId];

  React.useEffect(() => {
    activeSessionIdRef.current = sessionId;
  }, [sessionId]);

  // Tell the app-level run store which session is on screen so completion toasts are
  // suppressed for work the user is already watching finish.
  React.useEffect(() => {
    useAgentRunStore.getState().setViewingSession(sessionId);
    return () => {
      useAgentRunStore.getState().setViewingSession(null);
    };
  }, [sessionId]);

  React.useEffect(() => {
    streamBusyRef.current = isStreaming || Boolean(activeResponseId);
  }, [activeResponseId, isStreaming]);

  React.useEffect(() => {
    const eventJob = createReportArtifactJobFromEvent(liveChatMessage?.reportArtifactJob);
    if (!eventJob) return;
    if (processedReportArtifactJobIdsRef.current.has(eventJob.jobId)) return;

    processedReportArtifactJobIdsRef.current.add(eventJob.jobId);
    setPendingReportArtifactResponseId(null);
    setReportArtifactJob(buildReportArtifactJobTracker(eventJob));
  }, [liveChatMessage?.reportArtifactJob]);

  React.useEffect(() => {
    if (!reportArtifactJob) return;
    if (reportArtifactJob.status === 'done' || reportArtifactJob.status === 'failed') {
      return;
    }

    let cancelled = false;
    let timer: number | undefined;

    const pollJob = async () => {
      try {
        const payload = await http.request<Record<string, unknown>>({
          path: reportArtifactJob.statusEndpoint,
          cache: 'no-store',
        });
        if (cancelled) return;

        const next = extractReportArtifactJobStatus(payload);

        if (next.status === 'done') {
          const filePayload = await http.request<Record<string, unknown>>({
            path: reportArtifactJob.fileUrlEndpoint,
            cache: 'no-store',
          });
          if (cancelled) return;
          const fileUrl = extractReportArtifactFileUrl(filePayload);
          setReportArtifactJob((previous) =>
            previous?.jobId === reportArtifactJob.jobId
              ? {
                  ...previous,
                  fileUrl,
                  status: 'done',
                  error: next.error ?? previous.error,
                }
              : previous,
          );
          return;
        }

        setReportArtifactJob((previous) =>
          previous?.jobId === reportArtifactJob.jobId
            ? {
                ...previous,
                status: next.status,
                error: next.error ?? previous.error,
              }
            : previous,
        );

        if (next.status === 'failed') return;
        timer = window.setTimeout(pollJob, REPORT_ARTIFACT_POLL_INTERVAL_MS);
      } catch (error) {
        if (cancelled) return;
        const message = formatUiError(error);
        setReportArtifactJob((previous) =>
          previous?.jobId === reportArtifactJob.jobId ? { ...previous, error: message } : previous,
        );
        timer = window.setTimeout(pollJob, REPORT_ARTIFACT_POLL_INTERVAL_MS);
      }
    };

    timer = window.setTimeout(pollJob, 800);
    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
    };
  }, [reportArtifactJob, formatUiError]);

  React.useEffect(() => {
    if (shaderState !== 'sweeping') return;
    const timeoutMs = prefersReducedMotion ? 80 : 820;
    const timer = window.setTimeout(() => {
      setShaderState('hidden');
    }, timeoutMs);
    return () => window.clearTimeout(timer);
  }, [prefersReducedMotion, shaderState]);

  const handleReportArtifactAction = React.useCallback(async () => {
    if (reportArtifactJob?.status === 'failed') {
      setReportArtifactJob(null);
      setIsJainaProMode(true);
      return;
    }

    if (!reportArtifactJob || reportArtifactJob.status !== 'done') {
      setIsJainaProMode((previous) => !previous);
      return;
    }

    setIsReportArtifactDownloading(true);
    try {
      const fileUrl =
        reportArtifactJob.fileUrl ??
        extractReportArtifactFileUrl(
          await http.request<Record<string, unknown>>({
            path: reportArtifactJob.fileUrlEndpoint,
            cache: 'no-store',
          }),
        );

      if (!fileUrl) {
        throw new Error('Report file URL is not available yet.');
      }

      setReportArtifactJob((previous) =>
        previous?.jobId === reportArtifactJob.jobId ? { ...previous, fileUrl } : previous,
      );
      window.open(fileUrl, '_blank');
    } catch (error) {
      show({
        title: uiText('report_unavailable_26b29dc'),
        description: formatUiError(error),
        variant: 'error',
      });
    } finally {
      setIsReportArtifactDownloading(false);
    }
  }, [reportArtifactJob, show, formatUiError, uiText]);

  const fetchConversationHistory = React.useCallback(
    async (targetSessionId?: string, before?: string) => {
      if (!adAccountId) return null;

      const searchParams = new URLSearchParams({
        brandId: brandProfileId,
        adAccountId,
        sessionsLimit: '40',
        messagesLimit: '300',
        // The Backend owns the at-rest to parts mapping, beside the live one. A transcript
        // reassembled a second time on the client is the thing this migration deletes.
        shape: 'ui',
      });

      if (targetSessionId) {
        searchParams.set('sessionId', targetSessionId);
      }
      if (before) {
        searchParams.set('before', before);
      }

      const response = await fetch(
        `/api/agents/jaina/chat/conversations?${searchParams.toString()}`,
        {
          method: 'GET',
          cache: 'no-store',
          // The one read every Jaina visit waits on. Bounded so a hung Backend becomes the
          // sidebar's named state with Retry, not "Loading conversations…" for good. Wider
          // than the 10 s read bound: history is a big read and the Backend has taken 20–45 s.
          signal: AbortSignal.timeout(HISTORY_TIMEOUT_MS),
        },
      );

      if (!response.ok) {
        const detail = await response.text().catch(() => '');
        throw Object.assign(new Error(detail || `${response.status} ${response.statusText}`), {
          status: response.status,
        });
      }

      const payload = await response.json().catch(() => null);
      const parsed = jainaConversationUiListResponseSchema.safeParse(payload);
      if (!parsed.success) {
        throw new Error('Invalid conversation history payload.');
      }

      return {
        ...parsed.data,
        uiMessages: (parsed.data.uiMessages ?? []) as unknown as JainaUIMessage[],
      };
    },
    [adAccountId, brandProfileId],
  );

  // Server-side chat-history search. Filtered results are returned to the sidebar
  // and deliberately NOT written into conversationSessions/the sidebar cache: the
  // cache holds the brand's full list, and seeding it with a filtered page would
  // leave the unfiltered sidebar looking empty.
  // Provenance header: an AI-initiated conversation links back to its caller run.
  const activeConversationSession = React.useMemo(
    () => conversationSessions.find((session) => session.sessionId === sessionId) ?? null,
    [conversationSessions, sessionId],
  );

  const searchConversations = React.useCallback(
    async (filters: AgentSessionListFilters): Promise<JainaConversationSession[]> => {
      const searchParams = new URLSearchParams({ brandId: brandProfileId, sessionsLimit: '40' });
      if (adAccountId) searchParams.set('adAccountId', adAccountId);
      if (filters.q) searchParams.set('q', filters.q);
      if (filters.initiator) searchParams.set('initiator', filters.initiator);
      if (filters.initiatorAgent) searchParams.set('initiator_agent', filters.initiatorAgent);
      if (filters.tags && filters.tags.length > 0) {
        searchParams.set('tags', filters.tags.join(','));
      }

      const response = await fetch(
        `/api/agents/jaina/chat/conversations?${searchParams.toString()}`,
        { method: 'GET', cache: 'no-store' },
      );
      if (!response.ok) {
        // The status decides what the sidebar says (a 401 is an ended session); the server's
        // own words ride along and are shown only when they read as a sentence.
        const body = (await response.json().catch(() => null)) as { error?: unknown } | null;
        throw Object.assign(
          new Error(typeof body?.error === 'string' ? body.error : `HTTP ${response.status}`),
          { status: response.status },
        );
      }
      const parsed = jainaConversationListResponseSchema.safeParse(
        await response.json().catch(() => null),
      );
      if (!parsed.success) {
        throw new Error('Invalid conversation search payload.');
      }
      return parsed.data.sessions;
    },
    [adAccountId, brandProfileId],
  );

  const updateConversationTags = React.useCallback(
    async (targetSessionId: string, tags: string[]): Promise<string[]> => {
      const response = await fetch(
        `/api/agents/jaina/chat/conversations/${encodeURIComponent(targetSessionId)}?brandId=${encodeURIComponent(brandProfileId)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tags }),
        },
      );
      if (!response.ok) {
        throw new Error('Failed to update tags.');
      }
      const parsed = updateAgentSessionTagsResponseSchema.safeParse(
        await response.json().catch(() => null),
      );
      const stored = parsed.success ? parsed.data.tags : tags;
      setConversationSessionsWithCache((previous) =>
        previous.map((session) =>
          session.sessionId === targetSessionId ? { ...session, tags: stored } : session,
        ),
      );
      return stored;
    },
    [brandProfileId, setConversationSessionsWithCache],
  );

  const ensureConversationSession = React.useCallback(
    async (preferredSessionId?: string) => {
      if (!adAccountId) return null;

      const response = await fetch('/api/agents/jaina/chat/conversations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          context: {
            adAccountId,
            brandId: brandProfileId,
            ...(preferredSessionId ? { sessionId: preferredSessionId } : {}),
          },
        }),
      });

      if (!response.ok) {
        const detail = await response.text().catch(() => 'Failed to create conversation session.');
        throw new Error(detail || 'Failed to create conversation session.');
      }

      const payload = await response.json().catch(() => null);
      const parsed = createConversationSessionResponseSchema.safeParse(payload);
      if (!parsed.success) {
        throw new Error('Invalid conversation session response.');
      }

      const mapped = mapConversationCreateResponse(parsed.data);
      const now = new Date().toISOString();
      const normalizedSessionTitle = normalizeSessionTitle(mapped.title);

      setConversationSessionsWithCache((previous) =>
        upsertConversationSession(previous, {
          sessionId: mapped.sessionId,
          brandId: mapped.brandId,
          adAccountId: mapped.adAccountId,
          title: normalizedSessionTitle,
          lastMessageRole: null,
          lastMessagePreview: null,
          lastMessageAt: null,
          createdAt: now,
          updatedAt: now,
        }),
      );

      if (normalizedSessionTitle) {
        setSessionTitleById((previous) => ({
          ...previous,
          [mapped.sessionId]: normalizedSessionTitle,
        }));
      }

      return mapped;
    },
    [adAccountId, brandProfileId, setConversationSessionsWithCache],
  );

  const { hasEarlier, isLoadingEarlier, loadEarlier, setEarlierCursor } =
    useEarlierHistory<JainaUIMessage>({
      fetchPage: React.useCallback(
        async (cursor: string) => {
          const payload = await fetchConversationHistory(sessionId, cursor);
          if (!payload) return null;
          return { items: payload.uiMessages, nextCursor: payload.nextCursor ?? null };
        },
        [fetchConversationHistory, sessionId],
      ),
      applyPage: React.useCallback(
        (older: JainaUIMessage[]) => {
          setUiMessages((current) => prependUnseen(current, older));
          setHistoryMessageIds(
            (previous) => new Set([...previous, ...older.map((message) => message.id)]),
          );
        },
        [setUiMessages],
      ),
    });

  /**
   * Put a conversation's history on screen. The same session is the same chat, so the history is
   * written into it. A different session is a different chat, so the history goes in as the seed
   * it is built from, in the same render as the id change.
   */
  const showConversation = React.useCallback(
    (targetSessionId: string, history: JainaUIMessage[]) => {
      setHistoryMessageIds(new Set(history.map((message) => message.id)));
      if (targetSessionId === activeSessionIdRef.current) {
        setUiMessagesRef.current(history);
        return;
      }
      setChatSeed({ sessionId: targetSessionId, messages: history });
      setSessionId(targetSessionId);
    },
    [],
  );

  const loadConversationSession = React.useCallback(
    async (targetSessionId: string, options?: { silent?: boolean }) => {
      if (!adAccountId) return;

      conversationChoiceRef.current += 1;
      setIsConversationSwitching(true);
      try {
        const payload = await fetchConversationHistory(targetSessionId);
        if (!payload) return;

        processedToolResultIdsRef.current.clear();
        processedCanvasEnvelopeKeysRef.current.clear();
        persistedAssistantResponseIdsRef.current.clear();
        setQueuedMessages([]);
        setEditingQueueMessageId(null);
        setQueueEditDraft('');
        queueDispatchInFlightRef.current = false;
        setConversationSessionsWithCache(sortConversationSessions(payload.sessions));
        setSessionTitleById((previous) => {
          const next = { ...previous };
          for (const session of payload.sessions) {
            const sessionTitle = normalizeSessionTitle(session.title ?? null);
            if (sessionTitle) {
              next[session.sessionId] = sessionTitle;
            }
          }
          return next;
        });
        showConversation(targetSessionId, payload.uiMessages);
        setEarlierCursor(payload.nextCursor ?? null);
        setShaderState(payload.uiMessages.length > 0 ? 'hidden' : 'visible');
      } catch (error) {
        if (!options?.silent) {
          const message = formatUiError(error);
          show({
            title: uiText('history_unavailable_cf319f4'),
            description: message,
            variant: 'error',
          });
        }
      } finally {
        setIsConversationSwitching(false);
      }
    },
    [
      adAccountId,
      fetchConversationHistory,
      setConversationSessionsWithCache,
      setEarlierCursor,
      showConversation,
      show,
      uiText,
      formatUiError,
    ],
  );

  /**
   * Re-read the SESSION list. It used to re-read the transcript too and merge it into the
   * messages on screen — a polling second source for a turn the reader was watching arrive,
   * and the reason a finished answer could be replaced by an older snapshot of itself. The
   * transcript now has one owner, so this touches the sidebar and nothing else.
   */
  const refreshConversationSessions = React.useCallback(
    async (targetSessionId: string) => {
      if (!adAccountId) return;
      try {
        const payload = await fetchConversationHistory(targetSessionId);
        if (!payload) return;
        setConversationSessionsWithCache(sortConversationSessions(payload.sessions));
        setSessionTitleById((previous) => {
          const next = { ...previous };
          for (const session of payload.sessions) {
            const sessionTitle = normalizeSessionTitle(session.title ?? null);
            if (sessionTitle) {
              next[session.sessionId] = sessionTitle;
            }
          }
          return next;
        });
      } catch {
        // Silent polling refresh; keep existing UI state when sync fails.
      }
    },
    [adAccountId, fetchConversationHistory, setConversationSessionsWithCache],
  );

  // A turn ends exactly once, and the SDK says when. What used to live here was a
  // 200-line reconciler that re-derived the assistant message from a folded stream state on
  // every frame; `toJainaChatMessage` does that at render time now, from the parts. All that
  // is left is what genuinely happens ONCE at the end of a turn and is not a message field:
  // adopt the plan's title, and re-read the session list so the sidebar preview catches up.
  const settledResponseIdRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (chatStatus === 'submitted' || chatStatus === 'streaming') return;
    const settled = liveMessage;
    if (!settled || settled.role !== 'assistant') return;
    if (settledResponseIdRef.current === settled.id) return;
    settledResponseIdRef.current = settled.id;

    persistedAssistantResponseIdsRef.current.add(settled.id);
    setPendingReportArtifactResponseId(null);
    void refreshConversationSessions(sessionId);
  }, [chatStatus, liveMessage, refreshConversationSessions, sessionId]);

  // The planner names the conversation. Applied only when the session has no title yet, so a
  // later turn's plan cannot rename a conversation the reader has already learned to recognise.
  // The canvas's implement turn is the exception: its plan is named after a machine-written order.
  const answersImplement = answersImplementTurn(messages);
  React.useEffect(() => {
    const planTitle = normalizeSessionTitle(liveChatMessage?.plan?.title ?? null);
    if (!planTitle || answersImplement) return;
    setSessionTitleById((previous) =>
      previous[sessionId] === planTitle ? previous : { ...previous, [sessionId]: planTitle },
    );
  }, [answersImplement, liveChatMessage?.plan?.title, sessionId]);

  // Mirror the active run/response into refs so the realtime run-status handler
  // (which fires outside React's render) can match the in-flight run.
  React.useEffect(() => {
    activeResponseIdRef.current = activeResponseId;
  }, [activeResponseId]);
  React.useEffect(() => {
    activeRunIdRef.current = liveChatMessage?.runId;
  }, [liveChatMessage?.runId]);

  // Recovery channel: even when the live NDJSON stream is lost, the durable run
  // row still transitions to completed/failed. Render the persisted result from
  // that signal, and drive the per-session "generating" indicator in the sidebar.
  const handleRunStatusRow = React.useCallback(
    (row: JainaRunStatusRow) => {
      setGeneratingSessionIds((previous) => {
        const next = new Set(previous);
        if (row.status === 'running' || row.status === 'pending') {
          next.add(row.sessionId);
        } else {
          next.delete(row.sessionId);
        }
        return next;
      });

      if (!isTerminalRunStatus(row.status)) return;

      const isActiveRun = Boolean(row.runId) && row.runId === activeRunIdRef.current;
      const responseId = activeResponseIdRef.current;
      if (!isActiveRun || !responseId || persistedAssistantResponseIdsRef.current.has(responseId)) {
        return;
      }

      // The durable run row can reach completed before the final assistant message and
      // response.done frame. Refresh opportunistically, but keep the live reader attached so
      // its buffered tail remains the authority until the stream finalizes the visible turn.
      if (row.status === 'completed') {
        void refreshConversationSessions(activeSessionIdRef.current);
        return;
      }

      persistedAssistantResponseIdsRef.current.add(responseId);
      // The failure is not patched onto the transcript from here any more. The run row going
      // terminal is a SECOND source for "how did this turn end", and letting it rewrite the
      // message is what allowed a stale snapshot to overwrite a live answer. The stream carries
      // its own `error` chunk; this path only surfaces the failure and releases the reader.
      show({
        title: uiText('jaina_error_0caab8d'),
        description: formatUiError(row.errorMessage),
        variant: 'error',
      });
      void refreshConversationSessions(activeSessionIdRef.current);
      // The run already reached a terminal status server-side — just release the local reader.
      // Cancelling here would flip the durable status to `cancelled` and mis-record a run that
      // actually completed.
      stopChat();
    },
    [refreshConversationSessions, show, stopChat, uiText, formatUiError],
  );

  useJainaRunStatusRealtime({
    enabled: Boolean(adAccountId),
    onRunStatus: handleRunStatusRow,
  });

  const generatingSessionIdsForSidebar = React.useMemo(() => {
    if (!isStreaming && !activeResponseId) return generatingSessionIds;
    const next = new Set(generatingSessionIds);
    next.add(sessionId);
    return next;
  }, [generatingSessionIds, isStreaming, activeResponseId, sessionId]);

  React.useEffect(() => {
    const toolResults = liveChatMessage?.toolResults ?? [];
    const proposedEnvelopes = liveMessage ? canvasActionsOf(liveMessage) : [];
    if (toolResults.length === 0 && proposedEnvelopes.length === 0) return;

    const envelopesToApply: Array<ReturnType<typeof extractCampaignCanvasActionsEnvelope>> = [];

    for (const toolResult of toolResults) {
      if (processedToolResultIdsRef.current.has(toolResult.id)) {
        continue;
      }
      processedToolResultIdsRef.current.add(toolResult.id);

      // An attach changes a node row but emits no scaffold frame, so an open card would keep
      // saying "no creative" until some later gate's receipt. One refetch per attach.
      if (toolResult.name === 'paid_scaffold_attach_creative') {
        void queryClient.invalidateQueries({ queryKey: [PAID_SCAFFOLD_TREE_QUERY_ROOT] });
        // And a canvas showing that scaffold picks the creative up without a manual reload.
        useCampaignStore.getState().requestReload();
      }

      if (!toolResult.ok || !toolResult.output) {
        continue;
      }

      const envelope = extractCampaignCanvasActionsEnvelope(toolResult.output);
      if (envelope) {
        envelopesToApply.push(envelope);
      }
    }

    // The tool-result loop above cannot actually find an envelope today, and the reason is
    // structural rather than incidental: `sanitizeToolResultData` DELETES `output` from every
    // `tool.result` before it reaches either wire — unconditionally, not by size — and replaces
    // it with `output_summary`, which is a shape descriptor (`{omitted, type, keys,
    // approx_bytes}`), never the payload. It is kept because it costs nothing and is the only
    // path that ever carried this feature.
    //
    // `canvas.actions.proposed` as its own data part is the channel that CAN work, because the
    // sanitizer only touches tool frames. It is inert for a different reason: nothing in the
    // Backend emits that event, and it is absent from FORWARDABLE_EVENT_TYPES, so it would be
    // dropped before the mapper even if something did. Both gaps are pre-existing.
    for (const proposed of proposedEnvelopes) {
      const parsed = campaignCanvasActionsEnvelopeSchema.safeParse(proposed);
      if (parsed.success) envelopesToApply.push(parsed.data);
    }

    for (const envelope of envelopesToApply) {
      if (!envelope) continue;

      const envelopeKey = JSON.stringify({
        brandId: envelope.brandId,
        userId: envelope.userId,
        sessionId: envelope.sessionId,
        actions: envelope.actions,
      });
      if (processedCanvasEnvelopeKeysRef.current.has(envelopeKey)) {
        continue;
      }
      processedCanvasEnvelopeKeysRef.current.add(envelopeKey);

      const hasBrandMatch = envelope.brandId === brandProfileId;
      if (!hasBrandMatch) {
        continue;
      }

      const normalizedEnvelopeUserId = normalizeIdentity(envelope.userId);
      const normalizedSessionUserId = normalizeIdentity(userId);
      const hasUserMatch =
        !normalizedSessionUserId ||
        !normalizedEnvelopeUserId ||
        normalizedEnvelopeUserId === normalizedSessionUserId;
      if (!hasUserMatch) {
        console.warn(
          'Applying canvas action envelope despite userId mismatch',
          envelope.userId,
          userId,
        );
      }

      for (const action of envelope.actions) {
        processAIAction(action);
      }
      if (envelope.actions.length > 0) {
        onCanvasActionApplied?.();
      }

      show({
        title: uiText('canvas_updated_by_jaina_33d268c'),
        description: uiText('canvas_change_count', { count: envelope.actions.length }),
        variant: 'success',
      });
    }
  }, [
    brandProfileId,
    onCanvasActionApplied,
    processAIAction,
    queryClient,
    show,
    liveChatMessage?.toolResults,
    liveMessage,
    userId,
    uiText,
  ]);

  React.useEffect(() => {
    let cancelled = false;

    async function bootstrapHistory() {
      if (!adAccountId) {
        setConversationSessions([]);
        setShaderState('visible');
        return;
      }

      setUiMessagesRef.current([]);
      setQueuedMessages([]);
      setOutboxTurn(null);
      setEditingQueueMessageId(null);
      setQueueEditDraft('');
      setIsJainaProMode(false);
      setPendingReportArtifactResponseId(null);
      setReportArtifactJob(null);
      queueDispatchInFlightRef.current = false;
      processedToolResultIdsRef.current.clear();
      processedCanvasEnvelopeKeysRef.current.clear();
      processedReportArtifactJobIdsRef.current.clear();
      persistedAssistantResponseIdsRef.current.clear();
      setIsHistoryLoading(true);
      setHistoryError(null);
      const choiceAtStart = conversationChoiceRef.current;
      const readerChoseMeanwhile = () => conversationChoiceRef.current !== choiceAtStart;

      try {
        const cachedSessions = getFreshConversationSessionsFromCache();
        const sessions =
          cachedSessions ??
          sortConversationSessions((await fetchConversationHistory())?.sessions ?? []);
        if (cancelled) return;

        setConversationSessionsWithCache(sessions);
        setSessionTitleById((previous) => {
          const next = { ...previous };
          for (const session of sessions) {
            const sessionTitle = normalizeSessionTitle(session.title ?? null);
            if (sessionTitle) {
              next[session.sessionId] = sessionTitle;
            }
          }
          return next;
        });

        const deepLinkSessionId = deepLinkSessionIdRef.current;
        deepLinkSessionIdRef.current = null;
        const newConversation = startNewConversationRef.current;
        startNewConversationRef.current = false;
        const targetSessionId = jainaOpeningSessionId({
          deepLinkSessionId,
          newConversation,
          latestSessionId: sessions[0]?.sessionId,
        });
        if (!targetSessionId) {
          // No history to open, so the session this surface mounted with stands. The queue is
          // deliberately NOT cleared: a turn sent while this loaded is waiting in it, and a
          // brand-new reader's first question would otherwise vanish without a trace.
          setShaderState('visible');
          return;
        }

        if (readerChoseMeanwhile()) return;
        const conversationPayload = await fetchConversationHistory(targetSessionId);
        if (!conversationPayload || cancelled) return;
        setConversationSessionsWithCache(sortConversationSessions(conversationPayload.sessions));
        setSessionTitleById((previous) => {
          const next = { ...previous };
          for (const session of conversationPayload.sessions) {
            const sessionTitle = normalizeSessionTitle(session.title ?? null);
            if (sessionTitle) {
              next[session.sessionId] = sessionTitle;
            }
          }
          return next;
        });
        if (readerChoseMeanwhile()) return;
        showConversation(targetSessionId, conversationPayload.uiMessages);
        setEarlierCursor(conversationPayload.nextCursor ?? null);
        setShaderState(conversationPayload.uiMessages.length > 0 ? 'hidden' : 'visible');
      } catch (error) {
        if (cancelled) return;
        console.error('[jaina] conversation history failed', error);
        // Said once, where it happened: the sidebar names the failure and offers Retry. A toast
        // repeating it sat over the composer's controls for its whole life.
        setHistoryError(loadFailureMessage('conversations', error));
        // History failing is no reason to drop a question the reader already asked: the queued
        // turn drains into the session this surface mounted with once loading ends.
        setShaderState('visible');
      } finally {
        if (!cancelled) {
          setIsHistoryLoading(false);
          setHistoryReady(true);
        }
      }
    }

    void bootstrapHistory();

    return () => {
      cancelled = true;
    };
  }, [
    adAccountId,
    fetchConversationHistory,
    getFreshConversationSessionsFromCache,
    setConversationSessionsWithCache,
    setEarlierCursor,
    showConversation,
    historyAttempt,
  ]);

  React.useEffect(() => {
    if (!adAccountId) return;

    const topic = `jaina:conversations:${brandProfileId}:${adAccountId}`;
    const channel = supabase.channel(topic, {
      config: {
        broadcast: { self: false },
      },
    });

    channel
      .on(
        'broadcast',
        { event: 'conversation_updated' },
        ({ payload }: { payload: Record<string, unknown> }) => {
          if (streamBusyRef.current) return;

          const payloadSessionId = typeof payload.sessionId === 'string' ? payload.sessionId : null;
          const currentSessionId = activeSessionIdRef.current;

          if (payloadSessionId && payloadSessionId !== currentSessionId) {
            void fetchConversationHistory()
              .then((history) => {
                if (!history) return;
                setConversationSessionsWithCache(sortConversationSessions(history.sessions));
              })
              .catch(() => {});
            return;
          }

          void refreshConversationSessions(currentSessionId);
        },
      )
      .subscribe();

    conversationChannelRef.current = channel;

    return () => {
      supabase.removeChannel(channel);
      if (conversationChannelRef.current === channel) {
        conversationChannelRef.current = null;
      }
    };
  }, [
    adAccountId,
    brandProfileId,
    fetchConversationHistory,
    refreshConversationSessions,
    setConversationSessionsWithCache,
    supabase,
  ]);

  const dispatchMessage = React.useCallback(
    async (input: JainaDispatchInput) => {
      const query = input.query.trim();
      if (!query) return false;

      if (!adAccountId) {
        show({
          title: uiText('select_an_ad_account_738bb84'),
          description: uiText('jaina_needs_an_ad_account_context_5228bdf'),
          variant: 'warning',
        });
        // Both early returns below tell the caller too. A caller holding optimistic UI
        // (an approval decision) otherwise keeps rendering "Approved" for a request
        // that never left the browser — the same silence `onDispatchError` exists for
        // on the fetch path.
        input.onDispatchError?.('Jaina needs an ad account context.');
        return false;
      }

      const now = new Date().toISOString();
      let activeSessionId = sessionId;

      try {
        const ensuredSession = await ensureConversationSession(sessionId);
        if (ensuredSession?.sessionId) {
          activeSessionId = ensuredSession.sessionId;
          if (ensuredSession.sessionId !== sessionId) {
            setSessionId(ensuredSession.sessionId);
          }
        }
      } catch (error) {
        // In the product's words: the library's "Failed to fetch" is not a sentence for a person.
        const cause = loadFailureCause(error);
        const why =
          cause === 'unknown'
            ? uiText('jaina_couldn_t_be_reached_311a672')
            : uiText(LOAD_FAILURE_WHY[cause]);
        if (!input.setupFailureShownInline) {
          show({
            title: uiText('not_sent_cd5f943'),
            description: uiText('not_sent_reason_b2167e4', { reason: why }),
            variant: 'error',
          });
        }
        input.onDispatchError?.(why);
        return false;
      }

      // No local user or assistant placeholder is built here any more. `sendTurn` appends the
      // user message and the SDK opens the assistant one from the stream's own `start` chunk,
      // so the transcript has a single author. The placeholder pair existed to give the NDJSON
      // fold something to write into, and keeping it would put a second message on screen for
      // every turn.
      if (shaderState === 'visible') {
        setShaderState('sweeping');
      }

      setConversationSessionsWithCache((previous) =>
        upsertConversationSession(previous, {
          sessionId: activeSessionId,
          brandId: brandProfileId,
          adAccountId,
          title: normalizeSessionTitle(sessionTitleById[activeSessionId]) ?? null,
          lastMessageRole: 'user',
          lastMessagePreview: query,
          lastMessageAt: now,
          createdAt: now,
          updatedAt: now,
        }),
      );
      if (input.forceReportArtifact) {
        setPendingReportArtifactResponseId(activeSessionId);
        setReportArtifactJob(null);
      }
      processedToolResultIdsRef.current.clear();
      processedCanvasEnvelopeKeysRef.current.clear();

      // The canvas rides in the QUERY, not beside it: there is no Backend field for it,
      // and `paid_scaffold_propose` takes named string inputs with no free-form payload,
      // so the only way Jaina can act on the graph is to READ it. Folded in here rather
      // than at the call site so `userMessage.content` above stays the sentence the
      // human typed — the transcript shows a request, not a wall of nodes.
      const wireContext = [
        input.inlineTextContext,
        campaignCanvasPayload
          ? buildCampaignCanvasProposalBlock(
              campaignCanvasPayload,
              'This canvas is the human-reviewed graph. Propose it with paid_scaffold_propose, naming each node with the path_key shown.',
            )
          : null,
      ].filter((value): value is string => Boolean(value));
      const wireQuery = wireContext.length > 0 ? `${query}\n\n${wireContext.join('\n\n')}` : query;

      const hasReferences = Boolean(input.references?.length);
      const hasAttachments = Boolean(input.images?.length);
      const hasDocuments = Boolean(input.documents?.length);

      // Fired here rather than in the Next proxy that used to carry it: the proxy exists only to
      // forward the stream, and the browser talks to the Backend directly now. Imported lazily —
      // a static `posthog-js` import lands in the root bundle on every route.
      void import('posthog-js')
        .then(({ default: posthog }) => {
          // The proxy read `body.sessionId`; the request schema nests it under `context`, so
          // this property has been null on every Jaina message ever sent.
          posthog.capture('jaina_chat_message_sent', { session_id: activeSessionId });
        })
        .catch(() => {});

      const turnAccounts = jainaTurnAccounts(accountScopeOptions, selectedAdAccountIds);
      void sendTurn({
        query: wireQuery,
        // The transcript shows the sentence the reader typed, never the canvas block folded into
        // it — and nothing at all for a decision the schema forced us to phrase as a query.
        displayText: query,
        silent: input.silentUserMessage,
        ...(hasReferences || hasAttachments || hasDocuments
          ? {
              mentions: {
                references: input.references ?? [],
                ...(hasAttachments ? { attachments: input.images } : {}),
                ...(hasDocuments ? { documents: input.documents } : {}),
              },
            }
          : {}),
        canvas: input.canvas || Boolean(campaignCanvasPayload),
        adAccountId,
        platform: accountScopeOptions.find((option) => option.id === adAccountId)?.platform,
        ...(turnAccounts ? { adAccountIds: selectedAdAccountIds, accounts: turnAccounts } : {}),
        brandId: brandProfileId,
        projectId: activeProjectId,
        sessionId: activeSessionId,
        clarificationId: input.clarificationId,
        userId: userId ?? undefined,
        images: input.images,
        documents: input.documents,
        documentScopeKey: input.documentScopeKey,
        references: input.references,
        planAction: input.planAction,
        scaffoldAction: input.scaffoldAction,
        toolAction: input.toolAction,
        operatorAction: input.operatorAction,
        forceReportArtifact: input.forceReportArtifact,
        onDispatchError: (message) => {
          if (input.forceReportArtifact) {
            setPendingReportArtifactResponseId(null);
          }
          // A billing refusal is already on screen as the notice with its control.
          if (!paymentRequiredRef.current) {
            show({
              title: uiText('request_failed_cfce761'),
              description: message,
              variant: 'error',
            });
          }
          input.onDispatchError?.(message);
        },
      });

      return true;
    },
    [
      activeProjectId,
      adAccountId,
      selectedAdAccountIds,
      accountScopeOptions,
      brandProfileId,
      campaignCanvasPayload,
      ensureConversationSession,
      sessionId,
      sessionTitleById,
      shaderState,
      show,
      sendTurn,
      setConversationSessionsWithCache,
      userId,
      uiText,
      formatUiError,
    ],
  );

  const queueMessageForLater = React.useCallback(
    (input: {
      query: string;
      canvas: boolean;
      clarificationId?: string;
      images?: QueuedJainaMessage['images'];
      inlineTextContext?: string;
      references?: AgentMentionReference[];
      forceReportArtifact?: boolean;
    }) => {
      const content = input.query.trim();
      if (!content) return;
      const queuedMessage: QueuedJainaMessage = {
        id: createQueuedMessageId(),
        content,
        createdAt: new Date().toISOString(),
        canvas: input.canvas,
        ...(input.images && input.images.length > 0 ? { images: input.images } : {}),
        ...(input.inlineTextContext ? { inlineTextContext: input.inlineTextContext } : {}),
        ...(input.references && input.references.length > 0
          ? { references: input.references }
          : {}),
        ...(input.forceReportArtifact ? { forceReportArtifact: input.forceReportArtifact } : {}),
        ...(input.clarificationId ? { clarificationId: input.clarificationId } : {}),
      };
      setQueuedMessages((previous) => enqueueMessage(previous, queuedMessage));
    },
    [],
  );

  /**
   * Sends a turn the reader is waiting on. It shows as sending while its conversation is set up,
   * and a setup that fails keeps it on screen as not sent, with the reason and Retry.
   */
  const dispatchFromOutbox = React.useCallback(
    async (input: JainaDispatchInput): Promise<boolean> => {
      setOutboxTurn({ input, status: 'sending' });
      const failure: { reason: string | null } = { reason: null };
      const started = await dispatchMessage({
        ...input,
        setupFailureShownInline: true,
        onDispatchError: (reason) => {
          failure.reason = reason;
          input.onDispatchError?.(reason);
        },
      });
      setOutboxTurn((current) => {
        if (current?.input !== input) return current;
        return started
          ? null
          : {
              input,
              status: 'failed',
              reason: failure.reason ?? uiText('jaina_couldn_t_be_reached_311a672'),
            };
      });
      return started;
    },
    [dispatchMessage, uiText],
  );

  const handleSubmit = React.useCallback(
    async (query: string, attachments?: Attachment[], references: AgentMentionReference[] = []) => {
      const normalizedQuery = query.trim();
      if (!normalizedQuery) return;

      const submittedAttachments = attachments ?? [];
      // Stamped before anything awaits: the second click of a double click arrives while the
      // first is still creating its conversation, and has to find it already counted.
      const submission = {
        key: submissionKey(
          normalizedQuery,
          submittedAttachments.map((attachment) => attachment.id),
          references,
        ),
        at: Date.now(),
      };
      if (
        isRepeatSubmission({
          next: submission,
          previous: lastSubmissionRef.current,
          inFlightKeys: inFlightSubmissionKeysRef.current,
        })
      ) {
        return;
      }
      lastSubmissionRef.current = submission;
      const attachmentContext = buildAgentAttachmentContext(submittedAttachments, 'jaina');
      const resolvedReferences = mergeAttachmentReferences(
        references,
        submittedAttachments,
        'jaina',
      );
      const images = attachmentContext.attachments;
      const inlineTextContext = buildInlineTextContextBlock(attachmentContext.inlineTexts);
      // Documents stay OUT of `images`: that field is the pixels path, where Jaina's
      // media resolver emits an unsupported_media_kind warning for anything non-image.
      const documents = attachmentContext.documents;

      const pendingPlanId = findPendingPlanId(messages);

      const input = {
        query: normalizedQuery,
        canvas: false,
        clarificationId: pendingClarificationId,
        ...(resolvedReferences.length > 0 ? { references: resolvedReferences } : {}),
        forceReportArtifact: isJainaProMode,
        ...(images.length > 0 ? { images } : {}),
        ...(inlineTextContext ? { inlineTextContext } : {}),
        ...(documents.length > 0 ? { documents } : {}),
        // Scopes which ephemeral documents this turn may resolve — server-derived.
        ...(documents.length > 0 ? { documentScopeKey: attachmentScopeKey } : {}),
        ...(pendingPlanId
          ? {
              planAction: {
                type: 'refine' as const,
                plan_id: pendingPlanId,
                edits: normalizedQuery,
              },
            }
          : {}),
      };

      const shouldQueue = shouldQueueSubmission({
        isStreaming,
        activeResponseId,
        isLoadingConversation: isHistoryLoading || isConversationSwitching,
      });
      if (shouldQueue) {
        queueMessageForLater(input);
        if (isJainaProMode) {
          setIsJainaProMode(false);
        }
        return;
      }

      inFlightSubmissionKeysRef.current.add(submission.key);
      try {
        const started = await dispatchFromOutbox(input);
        if (started && isJainaProMode) {
          setIsJainaProMode(false);
        }
        // A send that never left was not a send: the same click may be made again at once.
        if (!started) lastSubmissionRef.current = null;
      } finally {
        inFlightSubmissionKeysRef.current.delete(submission.key);
      }
    },
    [
      activeResponseId,
      dispatchFromOutbox,
      queueMessageForLater,
      isConversationSwitching,
      isHistoryLoading,
      isJainaProMode,
      isStreaming,
      messages,
      pendingClarificationId,
    ],
  );

  const handleQueueEditStart = React.useCallback((message: QueuedJainaMessage) => {
    setEditingQueueMessageId(message.id);
    setQueueEditDraft(message.content);
  }, []);

  const handleQueueEditCancel = React.useCallback(() => {
    setEditingQueueMessageId(null);
    setQueueEditDraft('');
  }, []);

  const handleQueueEditSave = React.useCallback(() => {
    if (!editingQueueMessageId) return;
    const trimmedDraft = queueEditDraft.trim();
    if (!trimmedDraft) return;

    setQueuedMessages((previous) =>
      updateQueuedMessageContent(previous, editingQueueMessageId, trimmedDraft),
    );
    setEditingQueueMessageId(null);
    setQueueEditDraft('');
  }, [editingQueueMessageId, queueEditDraft]);

  const handleQueueRemove = React.useCallback(
    (queueMessageId: string) => {
      setQueuedMessages((previous) => removeQueuedMessage(previous, queueMessageId));
      if (editingQueueMessageId === queueMessageId) {
        setEditingQueueMessageId(null);
        setQueueEditDraft('');
      }
    },
    [editingQueueMessageId],
  );

  React.useEffect(() => {
    if (isHistoryLoading || isConversationSwitching) return;
    // isViewedStreaming (not just local isStreaming) so a detached run still executing on this
    // session doesn't get a second turn dispatched under it — the Backend fences one per session.
    if (isViewedStreaming || activeResponseId) return;
    if (queuedMessages.length === 0) return;
    if (queueDispatchInFlightRef.current) return;
    // A question being sent, or one that failed, goes first; the rest wait behind it.
    if (outboxTurn) return;

    const nextQueuedMessage = queuedMessages[0];
    if (!nextQueuedMessage) return;

    queueDispatchInFlightRef.current = true;
    // It leaves the queue as it leaves: if the send fails it is said as not sent with Retry,
    // instead of sitting under "next will send now" for a send that already failed.
    setQueuedMessages((previous) => removeQueuedMessage(previous, nextQueuedMessage.id));
    if (editingQueueMessageId === nextQueuedMessage.id) {
      setEditingQueueMessageId(null);
      setQueueEditDraft('');
    }

    void (async () => {
      await dispatchFromOutbox(dispatchInputOfQueued(nextQueuedMessage));
      queueDispatchInFlightRef.current = false;
    })();
  }, [
    activeResponseId,
    dispatchFromOutbox,
    editingQueueMessageId,
    outboxTurn,
    isConversationSwitching,
    isHistoryLoading,
    isViewedStreaming,
    queuedMessages,
  ]);

  // Starting a new conversation LEAVES the current one; it does not end its run. Cancelling here
  // recorded "Run cancelled." on a turn nobody stopped whenever a new-conversation link (an Ask
  // Jaina chip, `new=1`) reached a tab that was reading a run — a run another tab may have
  // started. Switching conversation already only detaches; this now matches it, and the run's
  // completion toast still finds the reader. Stop is the one control that ends a run.
  const handleClearConversation = React.useCallback(() => {
    conversationChoiceRef.current += 1;
    if (isStreaming) stopChat();
    setUiMessages([]);
    setQueuedMessages([]);
    setOutboxTurn(null);
    setEditingQueueMessageId(null);
    setQueueEditDraft('');
    setIsJainaProMode(false);
    setPendingReportArtifactResponseId(null);
    setReportArtifactJob(null);
    queueDispatchInFlightRef.current = false;
    setSessionId(createJainaSessionId());
    setShaderState('visible');
    processedToolResultIdsRef.current.clear();
    processedCanvasEnvelopeKeysRef.current.clear();
    processedReportArtifactJobIdsRef.current.clear();
    persistedAssistantResponseIdsRef.current.clear();
  }, [isStreaming, setUiMessages, stopChat]);

  // A new-conversation link that arrives while this surface is already open (the person was on
  // the Jaina tab, or it stayed mounted) starts a fresh session, exactly as on first load.
  const lastStartNewRef = React.useRef(startNewConversation);
  React.useEffect(() => {
    const arrived = startNewConversation && !lastStartNewRef.current;
    lastStartNewRef.current = startNewConversation;
    if (arrived && historyReady) handleClearConversation();
  }, [startNewConversation, historyReady, handleClearConversation]);

  const handleSelectConversation = React.useCallback(
    async (targetSessionId: string) => {
      if (targetSessionId === sessionId) return;
      // Release the local reader before switching — the run keeps executing (Backend + store)
      // and the run row hydrates the completed result when the user returns.
      stopChat();
      // A question not sent here belongs to the conversation being left.
      setOutboxTurn(null);
      await loadConversationSession(targetSessionId);
    },
    [loadConversationSession, sessionId, stopChat],
  );

  // Stop the run on screen even when this reader doesn't own it — the detached run you returned
  // to — and every run the store still binds to this session, so nothing reads in flight after.
  const handleStop = React.useCallback(() => {
    // Detach this reader AND end the run. `stop()` alone would leave the turn executing, which
    // is right on navigation and wrong when a reader presses Stop.
    stopChat();
    void stopJainaSession({ sessionId, ownedRunId: liveChatMessage?.runId });
  }, [liveChatMessage?.runId, sessionId, stopChat]);

  const handleDeleteConversation = React.useCallback(
    async (targetSessionId: string) => {
      if (!adAccountId) return;
      if (isStreaming && targetSessionId === sessionId) {
        show({
          title: uiText('stop_current_response_first_2787f40'),
          description: uiText('finish_or_stop_the_current_stream_before_dele_a80eea3'),
          variant: 'warning',
        });
        return;
      }

      setDeletingSessionId(targetSessionId);
      try {
        const response = await fetch(
          `/api/agents/jaina/chat/conversations/${encodeURIComponent(targetSessionId)}`,
          {
            method: 'DELETE',
            cache: 'no-store',
          },
        );

        if (!response.ok) {
          const detail = await readErrorMessage(response, 'Failed to delete conversation.');
          throw new Error(detail);
        }

        const remainingSessions = sortConversationSessions(
          conversationSessions.filter(
            (conversationSession) => conversationSession.sessionId !== targetSessionId,
          ),
        );
        setConversationSessionsWithCache(remainingSessions);
        setSessionTitleById((previous) => {
          const next = { ...previous };
          delete next[targetSessionId];
          return next;
        });

        if (targetSessionId === sessionId) {
          const nextSessionId = remainingSessions[0]?.sessionId;
          if (nextSessionId) {
            await loadConversationSession(nextSessionId);
          } else {
            setUiMessages([]);
            setQueuedMessages([]);
            setEditingQueueMessageId(null);
            setQueueEditDraft('');
            setIsJainaProMode(false);
            setPendingReportArtifactResponseId(null);
            setReportArtifactJob(null);
            queueDispatchInFlightRef.current = false;
            setSessionId(createJainaSessionId());
            setShaderState('visible');
            processedToolResultIdsRef.current.clear();
            processedCanvasEnvelopeKeysRef.current.clear();
            processedReportArtifactJobIdsRef.current.clear();
            persistedAssistantResponseIdsRef.current.clear();
          }
        }

        show({
          title: uiText('conversation_deleted_09d6990'),
          description: uiText('this_chat_and_its_associated_run_history_were_6e50ddb'),
          variant: 'success',
        });
      } catch (error) {
        const message = formatUiError(error);
        show({
          title: uiText('delete_failed_8727e2b'),
          description: message,
          variant: 'error',
        });
      } finally {
        setDeletingSessionId((current) => (current === targetSessionId ? null : current));
      }
    },
    [
      adAccountId,
      conversationSessions,
      isStreaming,
      loadConversationSession,
      sessionId,
      setUiMessages,
      setConversationSessionsWithCache,
      show,
      uiText,
      formatUiError,
    ],
  );

  React.useEffect(() => {
    if (prefersReducedMotion || shaderState === 'hidden') {
      setShaderReady(false);
      return;
    }

    const idleHandle =
      typeof requestIdleCallback === 'function'
        ? requestIdleCallback(() => setShaderReady(true), { timeout: 1200 })
        : setTimeout(() => setShaderReady(true), 800);

    return () => {
      if (typeof cancelIdleCallback === 'function') {
        cancelIdleCallback(idleHandle as number);
      } else {
        clearTimeout(idleHandle as ReturnType<typeof setTimeout>);
      }
    };
  }, [prefersReducedMotion, shaderState]);

  const handlePlanFeedback = React.useCallback(
    async (payload: PlanFeedbackPayload) => {
      const nextStatus =
        payload.type === 'approve'
          ? 'approved'
          : payload.type === 'abandon'
            ? 'rejected'
            : 'awaiting_approval';

      // Optimistic, and held OUTSIDE the transcript. The transcript is the SDK's now, and the
      // very turn that carries this decision restarts the run — a status written into a message
      // would be replaced by the next projection. Same shape as `optimisticApprovalDecisions`,
      // for the same reason: a decision that silently fails to land must still be visible.
      setOptimisticPlanStatusById((previous) => ({ ...previous, [payload.planId]: nextStatus }));

      const queryByType: Record<PlanFeedbackPayload['type'], string> = {
        approve: 'approved',
        abandon: 'abandoned',
        refine: 'refine plan',
      };

      await dispatchMessage({
        query: queryByType[payload.type],
        canvas: false,
        planAction: {
          type: payload.type,
          plan_id: payload.planId,
          ...(payload.type === 'refine' ? { edits: payload.edits } : {}),
        },
        silentUserMessage: payload.type !== 'refine',
      });
    },
    [dispatchMessage],
  );

  /**
   * A human's answer to ANY approval gate — the three paid-scaffold gates, which
   * carry their own ordered table, and every other gated tool, which does not.
   *
   * The two differ only in which typed field the answer travels on: a scaffold names
   * its version and gate row, everything else is keyed by `approval_id` alone. The
   * channel, the optimistic layer and the rollback are shared, because they are what
   * makes a dropped decision visible rather than silent.
   *
   * The optimistic layer lives HERE and not on the message: the transcript is the SDK's,
   * and the very turn that carries this decision re-projects every message from its parts,
   * so a decision written into a message would be replaced the instant it was set.
   * `onDispatchError` rolls it back — without that a dropped request leaves a card reading
   * "Approved" while nothing happened, which is exactly the silence the gate exists to
   * prevent.
   */
  const handleApprovalDecision = React.useCallback(
    (
      approval: JainaToolApprovalRequiredPayload,
      decision: ToolApprovalDecision,
      publicationMode?: JainaPublicationMode,
      approvalVariant?: JainaApprovalVariant,
    ) => {
      const gate = SCAFFOLD_GATE_BY_TOOL_NAME[approval.toolName];
      const input = approval.input as { scaffold_version_id?: unknown } | null;
      const scaffoldVersionId =
        input && typeof input.scaffold_version_id === 'string' ? input.scaffold_version_id : null;

      let action: { scaffoldAction: JainaScaffoldAction } | { toolAction: JainaToolAction };
      if (gate) {
        // A scaffold gate with no version id cannot name the row it would spend.
        if (!scaffoldVersionId) return;
        action = {
          scaffoldAction: {
            decision,
            approval_id: approval.approvalId,
            scaffold_version_id: scaffoldVersionId,
            gate,
            tool_call_id: approval.toolCallId,
          },
        };
      } else {
        action = {
          toolAction: {
            decision,
            approval_id: approval.approvalId,
            tool_call_id: approval.toolCallId,
            ...(approval.toolName === 'paid_scaffold_publish' && publicationMode
              ? { publication_mode: publicationMode }
              : {}),
            // Only a choice the tool declares travels; the Backend refuses any other.
            ...(approvalVariant && isApprovalVariantOffered(approval.toolName, approvalVariant)
              ? { approval_variant: approvalVariant }
              : {}),
          },
        };
      }

      setOptimisticApprovalDecisions((prev) => ({ ...prev, [approval.approvalId]: decision }));

      void dispatchMessage({
        // The backend reads the typed field; this string exists only because the
        // request schema requires a non-empty query, and silentUserMessage hides it.
        query: decision === 'approve' ? 'Approved.' : 'Declined.',
        canvas: false,
        silentUserMessage: true,
        ...action,
        onDispatchError: () => {
          setOptimisticApprovalDecisions((prev) => {
            const next = { ...prev };
            delete next[approval.approvalId];
            return next;
          });
          show({
            title:
              decision === 'approve'
                ? uiText('approval_not_delivered_3acddb8')
                : uiText('decision_not_delivered_e98e492'),
            description: uiText('jaina_did_not_receive_it_nothing_ran_please_a_c87270e'),
            variant: 'error',
          });
        },
      });
    },
    [dispatchMessage, show, uiText],
  );

  /**
   * Open one gate from a button — the scaffold card's "Deploy paused", the canvas's record bar.
   * No model turn: the Backend scripts the single tool call, and the approval card that comes
   * back is answered through `handleApprovalDecision` like every other gate.
   *
   * The caller learns how it ended — the gate opened, or the Backend refused it in words — so no
   * button is left on "Opening the approval…" after a refusal. Refused outright while a turn is
   * still streaming: a second request mid-turn would land in the middle of someone else's answer.
   */
  const pendingOperatorRef = React.useRef<{
    start: number;
    tool: string;
    settle: (outcome: OperatorActionOutcome) => void;
  } | null>(null);

  const handleOperatorAction = React.useCallback(
    (
      action: JainaOperatorAction,
      displayText: string,
      onSettled?: (outcome: OperatorActionOutcome) => void,
    ) => {
      let settled = false;
      const settle = (outcome: OperatorActionOutcome) => {
        if (settled) return;
        settled = true;
        if (pendingOperatorRef.current?.settle === settle) pendingOperatorRef.current = null;
        onSettled?.(outcome);
      };
      const busy = operatorDispatchRefusal({
        isStreaming,
        actionPending: pendingOperatorRef.current !== null,
      });
      if (busy) {
        settle({ ok: false, reason: busy });
        return;
      }
      pendingOperatorRef.current = { start: messages.length, tool: action.tool, settle };
      void dispatchMessage({
        query: displayText,
        canvas: false,
        operatorAction: action,
        onDispatchError: (message) => settle({ ok: false, reason: message }),
      }).then((dispatched) => {
        if (!dispatched)
          settle({ ok: false, reason: uiText('jaina_did_not_receive_the_request_f050631') });
      });
    },
    [dispatchMessage, isStreaming, messages.length, uiText],
  );

  // Settles the pending operator turn once it has answered — read off the same projected
  // messages the transcript renders, so "the gate opened" means the card is on screen.
  React.useEffect(() => {
    const pending = pendingOperatorRef.current;
    if (!pending || isStreaming) return;
    const outcome = operatorActionOutcome(messages.slice(pending.start), pending.tool);
    if (outcome) pending.settle(outcome);
  }, [isStreaming, messages]);

  const isQueueStreaming = isViewedStreaming || Boolean(activeResponseId);
  const consumedAutoSendRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    // Not before the thread has loaded: a panel opened BY this send would otherwise fire it into
    // the fresh session it mounted with, and the deep-linked thread would never see the turn.
    if (!autoSendPrompt || !adAccountId || isQueueStreaming) return;
    if (!historyReady || isHistoryLoading || isConversationSwitching) return;
    if (consumedAutoSendRef.current === autoSendPrompt.id) return;
    consumedAutoSendRef.current = autoSendPrompt.id;
    // Consumed once the turn has left, not when it starts to: the host keeps its button disabled
    // until then, so there is no gap in which the same click can be made again.
    void handleSubmit(autoSendPrompt.text).then(() => onAutoSendConsumed?.());
  }, [
    adAccountId,
    autoSendPrompt,
    handleSubmit,
    historyReady,
    isConversationSwitching,
    isHistoryLoading,
    isQueueStreaming,
    onAutoSendConsumed,
  ]);

  const runInFlight = isQueueStreaming || Boolean(outboxTurn) || queuedMessages.length > 0;
  React.useEffect(() => {
    onRunInFlightChange?.(runInFlight);
  }, [onRunInFlightChange, runInFlight]);

  // A deep link that arrives AFTER mount — "Back to chat", or a run toast's View onto a Scale page
  // Next kept alive — switches the thread. It is handed to the bootstrap rather than opened here:
  // the link can also move the ad account, and a conversation read under the account the surface
  // happened to hold opened the wrong account's history. The bootstrap reads it for whichever
  // account it settles on, and leaves it unspent while there is none.
  const lastDeepLinkRef = React.useRef(initialSessionId ?? null);
  React.useEffect(() => {
    if (!initialSessionId || initialSessionId === lastDeepLinkRef.current) return;
    lastDeepLinkRef.current = initialSessionId;
    if (initialSessionId === activeSessionIdRef.current) return;
    // Release the local reader first — the run keeps executing, exactly as on a sidebar switch.
    stopChat();
    deepLinkSessionIdRef.current = initialSessionId;
    retryHistory();
  }, [initialSessionId, retryHistory, stopChat]);

  // The companion canvas follows the thread's latest scaffold, once per proposed VERSION: a
  // second proposal (a new scaffold, or a new version of this one) is a new task for the
  // canvas, while a later card of the same version (its deploy gate) is not. The diff a copy's
  // structure part carries rides along, and a diff landing after its card re-points.
  const latestScaffold = React.useMemo(() => {
    for (let index = messages.length - 1; index >= 0; index -= 1) {
      const message = messages[index];
      const parentScaffoldId = message?.scaffold?.parentScaffoldId;
      if (message && parentScaffoldId) {
        return {
          parentScaffoldId,
          versionId: message.scaffold?.scaffoldId ?? parentScaffoldId,
          messageId: message.id,
          diff: latestStructureDiffFor(messages, parentScaffoldId),
        };
      }
    }
    return null;
  }, [messages]);
  // A correction in words saves a new version and a new card; the older cards say so.
  const supersededScaffoldVersions = React.useMemo(
    () =>
      supersedingVersionsOf(
        messages.flatMap((message) => (message.scaffold ? [message.scaffold] : [])),
      ),
    [messages],
  );
  const focusedScaffoldRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (!onScaffoldFocus || !latestScaffold) return;
    const key = `${latestScaffold.versionId}:${latestScaffold.diff?.scaffoldVersionId ?? ''}`;
    if (focusedScaffoldRef.current === key) return;
    focusedScaffoldRef.current = key;
    onScaffoldFocus(
      latestScaffold.parentScaffoldId,
      historyMessageIds.has(latestScaffold.messageId) ? 'thread' : 'proposed',
      latestScaffold.diff,
      scaffoldVersionsOf(messages, latestScaffold.parentScaffoldId),
    );
  }, [historyMessageIds, latestScaffold, messages, onScaffoldFocus]);

  // The companion canvas follows the thread's newest live edit too: it opens on the campaign
  // a pending pause, budget or copy touches, and tracks the approval's decision after.
  // What the canvas may do with a preview's approval: the card's own decision, its choices, and
  // the decision already in flight (so a failed send re-enables the canvas and a click on the
  // card disables it).
  const confirmFocusOf = React.useCallback(
    (
      preview: LiveChangePreviewPayload,
      decision: LiveChangeDecision,
      thread: typeof messages,
    ): {
      onDecide?: (answer: 'approve' | 'deny', variant?: JainaApprovalVariant) => void;
      pendingDecision: 'approve' | 'deny' | null;
      variants: ReadonlyArray<{ variant: JainaApprovalVariant; label: string }> | null;
    } => {
      if (decision !== 'pending') return { pendingDecision: null, variants: null };
      const approval = thread
        .flatMap((entry) => entry.pendingToolApprovals ?? [])
        .find((candidate) => candidate.approvalId === preview.approvalId);
      const choices = approval ? approvalVariantsOf(approval.toolName) : null;
      return {
        pendingDecision: optimisticApprovalDecisions[preview.approvalId] ?? null,
        variants: choices
          ? choices.map((choice) => ({ variant: choice.variant, label: choice.label }))
          : null,
        ...(approval
          ? {
              onDecide: (answer, variant) =>
                handleApprovalDecision(approval, answer, undefined, variant),
            }
          : {}),
      };
    },
    [handleApprovalDecision, optimisticApprovalDecisions],
  );
  const confirmFocusRef = React.useRef(confirmFocusOf);
  confirmFocusRef.current = confirmFocusOf;
  const latestLiveChange = React.useMemo(() => latestLiveChangeOf(messages), [messages]);
  const openedLiveChangeRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (!onLiveChangeFocus || !latestLiveChange) return;
    const { preview, decision, index } = latestLiveChange;
    const message = messages[index];
    // A turn that changes several campaigns opens its portfolio instead (below).
    const inPortfolio = Boolean(message && portfolioOfMessage(message));
    const fresh =
      !inPortfolio &&
      openedLiveChangeRef.current !== preview.partId &&
      Boolean(message && !historyMessageIds.has(message.id));
    if (fresh) openedLiveChangeRef.current = preview.partId;
    const campaignId = campaignIdsOfPreview(preview)[0];
    onLiveChangeFocus({
      preview,
      decision,
      opened: fresh,
      versions: campaignId ? liveChangeVersionsOf(messages, campaignId) : null,
      ...confirmFocusOf(preview, decision, messages),
    });
  }, [confirmFocusOf, historyMessageIds, latestLiveChange, messages, onLiveChangeFocus]);

  // A turn that changes several campaigns opens the canvas on its portfolio, once, live.
  const portfolioFocusOf = React.useCallback(
    (messageId: string, opened: boolean) => {
      const message = messages.find((entry) => entry.id === messageId);
      const portfolio = message ? portfolioOfMessage(message) : null;
      if (!portfolio) return null;
      const versionsByRow: Record<string, VersionLine> = {};
      for (const row of portfolio.rows) {
        versionsByRow[row.id] =
          row.source.kind === 'live'
            ? liveChangeVersionsOf(messages, row.source.campaignId)
            : scaffoldVersionsOf(messages, row.source.parentScaffoldId);
      }
      return { messageId, portfolio, versionsByRow, opened };
    },
    [messages],
  );
  const openedPortfolioRef = React.useRef<{ messageId: string; parts: string } | null>(null);
  React.useEffect(() => {
    if (!onPortfolioFocus) return;
    const message = messages.at(-1);
    if (!message || historyMessageIds.has(message.id)) return;
    // Re-read only when the turn's proposals change, not on every streamed token.
    const parts = [
      ...(message.campaignStructures ?? []).map((structure) => structure.partId),
      ...(message.liveChangePreviews ?? []).map((preview) => preview.partId),
    ].join('|');
    const opened = openedPortfolioRef.current;
    if (opened?.messageId === message.id && opened.parts === parts) return;
    const focus = portfolioFocusOf(message.id, opened?.messageId !== message.id);
    if (!focus) return;
    openedPortfolioRef.current = { messageId: message.id, parts };
    onPortfolioFocus(focus);
  }, [historyMessageIds, messages, onPortfolioFocus, portfolioFocusOf]);
  const portfolioFocusRef = React.useRef(portfolioFocusOf);
  portfolioFocusRef.current = portfolioFocusOf;

  // Read through a ref so the thread context (and every memoized message) does not change
  // on each streamed token just to keep "Open in canvas" pointed at the latest messages.
  const liveChangeMessagesRef = React.useRef(messages);
  liveChangeMessagesRef.current = messages;
  const scaffoldThread = React.useMemo<ScaffoldThread>(
    () => ({
      sessionId,
      ...(onScaffoldFocus
        ? {
            onScaffoldFocus: (parentScaffoldId: string) =>
              onScaffoldFocus(
                parentScaffoldId,
                'expand',
                latestStructureDiffFor(liveChangeMessagesRef.current, parentScaffoldId),
                scaffoldVersionsOf(liveChangeMessagesRef.current, parentScaffoldId),
              ),
          }
        : {}),
      ...(onLiveChangeFocus
        ? {
            onLiveChangeOpen: (partId: string) => {
              const found = liveChangeByPartIdOf(liveChangeMessagesRef.current, partId);
              const campaignId = found ? campaignIdsOfPreview(found.preview)[0] : undefined;
              if (found)
                onLiveChangeFocus({
                  ...found,
                  ...confirmFocusRef.current(
                    found.preview,
                    found.decision,
                    liveChangeMessagesRef.current,
                  ),
                  opened: true,
                  versions: campaignId
                    ? liveChangeVersionsOf(liveChangeMessagesRef.current, campaignId)
                    : null,
                });
            },
          }
        : {}),
      ...(onPortfolioFocus
        ? {
            onPortfolioOpen: (messageId: string) => {
              const focus = portfolioFocusRef.current(messageId, true);
              if (focus) onPortfolioFocus(focus);
            },
          }
        : {}),
    }),
    [onLiveChangeFocus, onPortfolioFocus, onScaffoldFocus, sessionId],
  );

  const consumedOperatorRequestRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (!operatorActionRequest || !adAccountId) return;
    // One request per id until it settles: a double-click must open one gate, not two.
    if (consumedOperatorRequestRef.current === operatorActionRequest.id) return;
    const { id, action, displayText } = operatorActionRequest;
    consumedOperatorRequestRef.current = id;
    handleOperatorAction(action, displayText, (outcome) => {
      if (consumedOperatorRequestRef.current === id) consumedOperatorRequestRef.current = null;
      onOperatorActionSettled?.(id, outcome);
    });
    onOperatorActionConsumed?.();
  }, [
    adAccountId,
    handleOperatorAction,
    onOperatorActionConsumed,
    onOperatorActionSettled,
    operatorActionRequest,
  ]);

  const handleClearMemory = React.useCallback(async () => {
    if (!adAccountId) return;
    try {
      await clearJainaMemory(adAccountId);
      show({
        title: uiText('memory_cleared_07bed0c'),
        description: uiText('jaina_will_start_fresh_for_this_ad_account_ef79368'),
        variant: 'success',
      });
    } catch (error) {
      const message = formatUiError(error);
      show({ title: uiText('clear_failed_0ddb9f1'), description: message, variant: 'error' });
    }
  }, [adAccountId, show, uiText, formatUiError]);

  const handleFocusInput = React.useCallback(() => {
    const textarea = promptInputWrapperRef.current?.querySelector('textarea');
    textarea?.focus();
    textarea?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, []);

  React.useEffect(() => {
    if (pendingClarificationId) {
      const textarea = promptInputWrapperRef.current?.querySelector('textarea');
      textarea?.focus();
    }
  }, [pendingClarificationId]);

  // "Regenerate" replays the user turn that preceded an assistant message. Resolved in one pass
  // rather than a reverse scan per assistant message, which was quadratic in transcript length on
  // every streaming frame. The values are strings, so a rebuilt map still leaves the items' props
  // equal and their memo intact.
  // Transcript items are memoized, so a handler that changes identity re-renders every one of them.
  // `handleSubmit` reads the transcript (new on every chunk) and the other two follow
  // `dispatchMessage`, which moves mid-turn. Items get forwarders that never change instead.
  const submitFromTranscript = useStableHandler((query: string) => handleSubmit(query));
  const consumedCreativeRequest = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (
      !requestedCreative ||
      requestedCreative.id === consumedCreativeRequest.current ||
      !adAccountId ||
      requestedCreative.brandId !== brandProfileId ||
      requestedCreative.adAccountId.replace(/^act_/, '') !== adAccountId.replace(/^act_/, '')
    )
      return;
    consumedCreativeRequest.current = requestedCreative.id;
    onCreativeRequestConsumed?.();
    void submitFromTranscript(requestedCreative.query);
  }, [
    requestedCreative,
    brandProfileId,
    adAccountId,
    onCreativeRequestConsumed,
    submitFromTranscript,
  ]);

  const processedCreativeBindings = React.useRef(new Set<string>());
  const applyCreativeFromTranscript = useStableHandler(async (creative: CreativeArtifact) => {
    if (!adAccountId) return;
    const key = JSON.stringify([
      brandProfileId,
      adAccountId,
      creative.asset_id,
      creative.canvas_target,
      creative.scaffold_target,
      creative.attachment_status,
    ]);
    if (processedCreativeBindings.current.has(key)) return;
    processedCreativeBindings.current.add(key);
    if (creative.scaffold_target)
      void queryClient.invalidateQueries({ queryKey: [PAID_SCAFFOLD_TREE_QUERY_ROOT] });
    const snapshot = useCampaignStore.getState();
    try {
      const update = await creativeCanvasUpdate(
        creative,
        { brandId: brandProfileId, adAccountId },
        snapshot,
      );
      const current = useCampaignStore.getState();
      if (
        !update ||
        current.nodes !== snapshot.nodes ||
        current.edges !== snapshot.edges ||
        current.hydration !== snapshot.hydration ||
        current.isDirty !== snapshot.isDirty
      )
        return;
      current.updateNodeData(update.nodeId, update.data);
      if (creative.scaffold_target && !snapshot.isDirty)
        useCampaignStore.setState({ isDirty: false });
    } catch (error) {
      console.warn('Generated creative is available in chat; canvas attachment skipped', error);
    }
  });
  React.useEffect(() => {
    for (const creative of liveChatMessage?.artifacts?.creatives ?? [])
      void applyCreativeFromTranscript(creative);
  }, [liveChatMessage?.artifacts?.creatives, applyCreativeFromTranscript]);

  const planFeedbackFromTranscript = useStableHandler(handlePlanFeedback);
  const approvalDecisionFromTranscript = useStableHandler(handleApprovalDecision);
  const operatorActionFromTranscript = useStableHandler(handleOperatorAction);

  const regeneratePromptByMessageId = React.useMemo(() => {
    const prompts = new Map<string, string>();
    let lastUserContent: string | undefined;
    for (const message of messages) {
      if (message.role === 'user') {
        lastUserContent = message.content;
        continue;
      }
      if (message.role === 'assistant' && lastUserContent) {
        prompts.set(message.id, lastUserContent);
      }
    }
    return prompts;
  }, [messages]);

  const isInputDisabled = isHistoryLoading || isConversationSwitching;
  // A stored question with no answer and no run answering it — checked with the Backend, not
  // assumed from a quiet stream (PP-DT-C-jaina-unanswered-run-blank-transcript).
  const unansweredQuestion =
    liveChatMessage?.role === 'user' &&
    resumeSettledSessionId === sessionId &&
    !isViewedStreaming &&
    !chatError &&
    !paymentRequired &&
    !isInputDisabled &&
    !outboxTurn &&
    queuedMessages.length === 0
      ? liveChatMessage.content
      : null;
  const canStartQueuedNow =
    !isQueueStreaming && !isHistoryLoading && !isConversationSwitching && !outboxTurn;
  // Retry waits for whatever holds the conversation, exactly as the queue does.
  const canRetryOutboxTurn = !isQueueStreaming && !isHistoryLoading && !isConversationSwitching;
  const hasPendingReportArtifactRequest =
    Boolean(pendingReportArtifactResponseId) &&
    Boolean(activeResponseId) &&
    pendingReportArtifactResponseId === activeResponseId &&
    isStreaming &&
    !reportArtifactJob;
  const reportArtifactStatusLabel = uiText('jainaProStatus', {
    state:
      reportArtifactJob?.status ??
      (hasPendingReportArtifactRequest ? 'starting' : isJainaProMode ? 'enabled' : 'other'),
  });
  const reportArtifactTooltip =
    reportArtifactJob?.status === 'failed' && reportArtifactJob.error
      ? reportArtifactJob.error
      : uiText('jainaProTooltip', { state: reportArtifactJob?.status ?? 'other' });
  const reportArtifactButtonDisabled =
    isInputDisabled ||
    hasPendingReportArtifactRequest ||
    reportArtifactJob?.status === 'pending' ||
    reportArtifactJob?.status === 'running' ||
    isReportArtifactDownloading;
  const ReportArtifactButtonIcon =
    hasPendingReportArtifactRequest ||
    reportArtifactJob?.status === 'pending' ||
    reportArtifactJob?.status === 'running' ||
    isReportArtifactDownloading
      ? Loader2Icon
      : reportArtifactJob?.status === 'done'
        ? DownloadIcon
        : FileTextIcon;

  if (!adAccountId) {
    return <JainaEmptyState adAccountId={null} brandId={brandProfileId} />;
  }

  return (
    <ScaffoldThreadContext.Provider value={scaffoldThread}>
      <DocumentInspectorProvider brandId={brandProfileId} scopeKey={attachmentScopeKey}>
        <div
          className={cn(
            'relative flex h-full min-h-0 w-full flex-col overflow-hidden rounded-lg border border-border/60 bg-background/70 backdrop-blur-xl',
            className,
          )}
        >
          <div className="pointer-events-none absolute inset-0 bg-background/80" />
          <AnimatePresence initial={false}>
            {shaderState !== 'hidden' ? (
              <motion.div
                key={shaderState}
                className="pointer-events-none absolute inset-0 z-0 origin-left"
                initial={{ opacity: 0.68, scaleX: 1, x: 0 }}
                animate={
                  shaderState === 'sweeping'
                    ? { opacity: 0, scaleX: 0.02, x: 96 }
                    : { opacity: 0.68, scaleX: 1, x: 0 }
                }
                transition={
                  shaderState === 'sweeping'
                    ? {
                        duration: prefersReducedMotion ? 0.12 : 0.82,
                        ease: [0.16, 1, 0.3, 1],
                      }
                    : { duration: 0.25, ease: [0.2, 0.8, 0.2, 1] }
                }
              >
                {shaderReady ? <AnimatedShaderBackground intensity={1} /> : null}
                <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(88,80,236,0.08),transparent_55%),radial-gradient(circle_at_20%_80%,rgba(14,116,144,0.12),transparent_50%)]" />
              </motion.div>
            ) : null}
          </AnimatePresence>

          <JainaHeader
            brandName={brandName}
            adAccountId={adAccountId}
            showAccountScope={showAccountScope}
            campaignId={campaignId}
            onClearMemory={handleClearMemory}
            onClearConversation={handleClearConversation}
            onStop={handleStop}
            isStreaming={isViewedStreaming}
          />

          {activeConversationSession ? (
            <ChatProvenanceBanner
              initiator={activeConversationSession.initiator}
              initiatorAgent={activeConversationSession.initiatorAgent}
              callerSessionId={activeConversationSession.callerSessionId}
              callerRunId={activeConversationSession.callerRunId}
            />
          ) : null}

          {/* Sized by the CONTAINER, not the viewport: this surface also lives in the canvas page's
          420px floating panel, where a viewport `md:` row put a 288px sidebar beside the
          transcript and crushed every card to ~25px. `jaina` names it for the sidebar below. */}
          <div className="@container/jaina relative z-0 flex min-h-0 flex-1 flex-col">
            <div className="flex min-h-0 flex-1 flex-col @3xl/jaina:flex-row">
              <JainaConversationSidebar
                sessions={conversationSessions}
                activeSessionId={sessionId}
                sessionTitleById={sessionTitleById}
                generatingSessionIds={generatingSessionIdsForSidebar}
                isLoading={isHistoryLoading}
                loadError={historyError}
                onRetryLoad={retryHistory}
                isInteractionDisabled={isConversationSwitching || Boolean(deletingSessionId)}
                deletingSessionId={deletingSessionId}
                brandId={brandProfileId}
                goalsAccessEnabled={goalsAccessEnabled}
                isCollapsed={isSidebarCollapsed}
                onToggleCollapsed={toggleSidebarCollapsed}
                onCreateConversation={handleClearConversation}
                onSelectConversation={handleSelectConversation}
                onDeleteConversation={handleDeleteConversation}
                onSearchConversations={searchConversations}
                onUpdateConversationTags={updateConversationTags}
              />
              <AutomationSheets agent="jaina" brandId={brandProfileId} />
              <div className="flex min-h-0 min-w-0 flex-1 flex-col">
                <div className="min-h-0 flex-1 overflow-hidden">
                  <ChatTranscript
                    anchors={anchors}
                    hasEarlier={hasEarlier}
                    isLoadingEarlier={isLoadingEarlier}
                    onLoadEarlier={loadEarlier}
                  >
                    {isConversationSwitching ? <ConversationSkeleton /> : null}

                    {paymentRequired ? (
                      <PaymentRequiredNotice
                        body={paymentRequired}
                        className="mx-auto my-3 w-full max-w-3xl"
                        from={`/scale?tab=jaina`}
                      />
                    ) : null}

                    {!isConversationSwitching && messages.length === 0 && !outboxTurn && (
                      <JainaEmptyState
                        adAccountId={adAccountId}
                        onExampleClick={(q) => handleSubmit(q)}
                      />
                    )}

                    {messages.map((message) => (
                      <React.Fragment key={message.id}>
                        <JainaAnalysisProgress message={uiMessageById.get(message.id)} />
                        <JainaMessageItem
                          message={message}
                          onCreativeReady={applyCreativeFromTranscript}
                          onSuggestionClick={submitFromTranscript}
                          onPlanFeedback={planFeedbackFromTranscript}
                          onFocusInput={handleFocusInput}
                          onApprovalDecision={approvalDecisionFromTranscript}
                          onOperatorAction={operatorActionFromTranscript}
                          optimisticApprovalDecisions={optimisticApprovalDecisions}
                          onRegenerate={submitFromTranscript}
                          regeneratePrompt={regeneratePromptByMessageId.get(message.id)}
                          onOpenAccountRead={onOpenAccountRead}
                          {...(message.scaffold &&
                          supersededScaffoldVersions.has(message.scaffold.scaffoldId)
                            ? {
                                scaffoldSupersededByVersion: supersededScaffoldVersions.get(
                                  message.scaffold.scaffoldId,
                                ),
                              }
                            : {})}
                        />
                        {milestonesForJainaMessage(message, uiText).map((milestone) => (
                          <ChatMarker
                            key={milestone.id}
                            id={milestone.id}
                            kind="milestone"
                            label={milestone.label}
                          />
                        ))}
                      </React.Fragment>
                    ))}

                    <JainaRunProgressIndicator
                      turnKey={lastUserMessage?.id ?? null}
                      message={liveMessage?.role === 'assistant' ? liveMessage : undefined}
                      question={lastUserQuestion}
                      active={isStreaming}
                    />

                    {unansweredQuestion ? (
                      <JainaUnansweredNotice
                        onAskAgain={() => void handleSubmit(unansweredQuestion)}
                      />
                    ) : null}

                    {outboxTurn ? (
                      <JainaOutboxTurn
                        text={outboxTurn.input.query}
                        status={outboxTurn.status}
                        reason={outboxTurn.status === 'failed' ? outboxTurn.reason : undefined}
                        canRetry={canRetryOutboxTurn}
                        onRetry={() => void dispatchFromOutbox(outboxTurn.input)}
                        onDiscard={() => setOutboxTurn(null)}
                      />
                    ) : null}
                  </ChatTranscript>
                </div>

                <div ref={promptInputWrapperRef} className="shrink-0">
                  <div className="px-2 py-2 sm:px-3">
                    {queuedMessages.length > 0 ? (
                      <div className="mx-auto mb-2 w-full max-w-[1600px] px-1 sm:px-2">
                        <Queue className="border-border/70 bg-card/80 shadow-none">
                          <QueueSection defaultOpen>
                            <QueueSectionTrigger>
                              <QueueSectionLabel
                                count={queuedMessages.length}
                                label={uiText('queued_messages_5ba0528')}
                              />
                              <span className="text-xs text-muted-foreground">
                                {isQueueStreaming
                                  ? uiText('waiting_for_current_response_f217d9e')
                                  : uiText('next_will_send_now_c55dd29')}
                              </span>
                            </QueueSectionTrigger>
                            <QueueSectionContent className="pt-2">
                              <QueueList className="h-[120px]">
                                {queuedMessages.map((queuedMessage, index) => {
                                  const isEditing = editingQueueMessageId === queuedMessage.id;
                                  return (
                                    <QueueItem key={queuedMessage.id}>
                                      <div className="flex items-start gap-2">
                                        <QueueItemIndicator completed={false} />
                                        <div className="flex min-w-0 flex-1 flex-col gap-2">
                                          {isEditing ? (
                                            <Textarea
                                              value={queueEditDraft}
                                              onChange={(event) =>
                                                setQueueEditDraft(event.target.value)
                                              }
                                              className="min-h-[74px] resize-none"
                                              aria-label={uiText('edit_queued_message_250ac6f')}
                                            />
                                          ) : (
                                            <QueueItemContent>
                                              {queuedMessage.content}
                                            </QueueItemContent>
                                          )}
                                          <div className="text-xs text-muted-foreground/90">
                                            {uiText.rich('sentence_c02bbe5326ce', {
                                              v0: index + 1,
                                              v1: queuedMessage.canvas
                                                ? uiText('plan_mode_0ba3f55')
                                                : '',
                                              v2: queuedMessage.forceReportArtifact
                                                ? uiText('jaina_pro_3e36c74')
                                                : '',
                                              v3: queuedMessage.clarificationId
                                                ? uiText('clarification_b7c73f2')
                                                : '',
                                            })}
                                          </div>
                                        </div>
                                        <QueueItemActions>
                                          {isEditing ? (
                                            <>
                                              <QueueItemAction
                                                aria-label={uiText('save_queued_message_3d52a0d')}
                                                onClick={handleQueueEditSave}
                                              >
                                                <SaveIcon className="size-3.5" />
                                              </QueueItemAction>
                                              <QueueItemAction
                                                aria-label={uiText(
                                                  'cancel_queued_message_edit_7fac411',
                                                )}
                                                onClick={handleQueueEditCancel}
                                              >
                                                <XIcon className="size-3.5" />
                                              </QueueItemAction>
                                            </>
                                          ) : (
                                            <>
                                              {index === 0 && canStartQueuedNow ? (
                                                <QueueItemAction
                                                  aria-label={uiText(
                                                    'send_queued_message_now_9a408bb',
                                                  )}
                                                  onClick={() => {
                                                    if (queueDispatchInFlightRef.current) return;
                                                    queueDispatchInFlightRef.current = true;
                                                    setQueuedMessages((previous) =>
                                                      removeQueuedMessage(
                                                        previous,
                                                        queuedMessage.id,
                                                      ),
                                                    );
                                                    void (async () => {
                                                      await dispatchFromOutbox(
                                                        dispatchInputOfQueued(queuedMessage),
                                                      );
                                                      queueDispatchInFlightRef.current = false;
                                                    })();
                                                  }}
                                                >
                                                  <PlayIcon className="size-3.5" />
                                                </QueueItemAction>
                                              ) : null}
                                              <QueueItemAction
                                                aria-label={uiText('edit_queued_message_250ac6f')}
                                                onClick={() => handleQueueEditStart(queuedMessage)}
                                              >
                                                <Edit2Icon className="size-3.5" />
                                              </QueueItemAction>
                                              <QueueItemAction
                                                aria-label={uiText('remove_queued_message_1c99e52')}
                                                onClick={() => handleQueueRemove(queuedMessage.id)}
                                              >
                                                <Trash2Icon className="size-3.5" />
                                              </QueueItemAction>
                                            </>
                                          )}
                                        </QueueItemActions>
                                      </div>
                                    </QueueItem>
                                  );
                                })}
                              </QueueList>
                            </QueueSectionContent>
                          </QueueSection>
                        </Queue>
                      </div>
                    ) : null}

                    {chatFailure && !isStreaming && !paymentRequired ? (
                      <p
                        className="mx-1 mb-2 flex flex-wrap items-center gap-x-2 text-destructive-ink text-xs"
                        data-testid="jaina-chat-error"
                        role="alert"
                      >
                        {chatFailure.text}
                        {chatFailure.canResume ? (
                          <button
                            className="font-medium underline underline-offset-4"
                            onClick={() => {
                              clearChatError();
                              void resumeStream();
                            }}
                            type="button"
                          >
                            {uiText('try_again_d8b8392')}
                          </button>
                        ) : null}
                      </p>
                    ) : null}

                    <div data-tour-id="paid-jaina-chat" className="w-full">
                      <div className="mb-1 px-1">
                        <AgentDataScopePicker
                          label={uiText('ad_accounts_f3e56c3')}
                          options={accountScopeOptions}
                          selectedIds={selectedAdAccountIds}
                          requiredIds={[adAccountId]}
                          maxSelected={JAINA_MAX_AD_ACCOUNTS}
                          disabled={isInputDisabled || isViewedStreaming}
                          onChange={setSelectedAdAccountIds}
                        />
                      </div>
                      <PromptInput
                        onSubmit={(value, submitted, references) =>
                          handleSubmit(value, submitted, references)
                        }
                        attachments={attachments}
                        inlinePastedText
                        attachmentOnlyPrompt="Analyze the attached media in the context of my paid media."
                        disabled={isInputDisabled}
                        ariaLabel={uiText('jainaMessageAria')}
                        mentionProvider={jainaMentionProvider}
                        mentionSource="jaina"
                        slashSkills={slashSkills}
                        queuedText={initialPrompt}
                        queuedTextMode="replace"
                        onQueuedTextConsumed={onInitialPromptConsumed}
                        queuedMentionSuggestions={queuedMentionSuggestions}
                        onQueuedMentionSuggestionsConsumed={() => setQueuedMentionSuggestions([])}
                        placeholder={
                          pendingClarificationId
                            ? uiText('reply_to_jaina_s_question_b2320e2')
                            : uiText('ask_jaina_anything_962f113')
                        }
                        actions={
                          <TooltipProvider delay={180}>
                            <div className="flex items-center gap-1.5">
                              <SessionContentTray
                                items={sessionContent}
                                onInsert={(item) =>
                                  setQueuedMentionSuggestions((current) => [...current, item])
                                }
                              />
                              <Tooltip>
                                <TooltipTrigger
                                  render={
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant={
                                        reportArtifactJob?.status === 'failed'
                                          ? 'destructive'
                                          : isJainaProMode || reportArtifactJob
                                            ? 'default'
                                            : 'secondary'
                                      }
                                      disabled={reportArtifactButtonDisabled}
                                      aria-pressed={isJainaProMode}
                                      aria-label={reportArtifactTooltip}
                                      onClick={handleReportArtifactAction}
                                      className="gap-1.5"
                                    >
                                      <ReportArtifactButtonIcon
                                        className={cn(
                                          'size-3.5',
                                          (hasPendingReportArtifactRequest ||
                                            reportArtifactJob?.status === 'pending' ||
                                            reportArtifactJob?.status === 'running' ||
                                            isReportArtifactDownloading) &&
                                            'animate-spin',
                                        )}
                                      />
                                      {reportArtifactStatusLabel}
                                    </Button>
                                  }
                                />
                                <TooltipContent side="top" className="text-xs">
                                  {reportArtifactTooltip}
                                </TooltipContent>
                              </Tooltip>
                            </div>
                          </TooltipProvider>
                        }
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </DocumentInspectorProvider>
    </ScaffoldThreadContext.Provider>
  );
}
