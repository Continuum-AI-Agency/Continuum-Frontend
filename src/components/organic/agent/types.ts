import type {
  AeoSnapshotCard,
  AgentAttachment,
  AgentDelegatedFrameData,
  AgentDocumentAttachment,
  BulkContentPlan,
  ChatMediaStripData,
  DraftMediaProgress,
  DraftMediaQuote,
  HeadlessBatchQuote,
  MediaCostPlan,
  MediaSearchResultsFrame,
  OrganicAccountScope,
  OrganicPostCardData,
  OrganicTrendChartData,
  PipelineQuality,
  PipelineStage,
  PlanItem,
  ProposedPlan,
  VideoEditorReview,
} from '@continuum/contracts';
import { pipelineStageEnum } from '@continuum/contracts';
import type { AgentMentionMetadata, AgentMentionReference } from '@/lib/agent-references';
import type { CalendarPlacement } from '@/lib/organic/calendar-generation';
import type { ReadHeadlessBatchStatus } from '@/lib/organic-agent/headlessBatch';

// Canonical agent plan types live in @continuum/contracts; re-export so existing
// `from "./types"` import sites (PlanCard, ConceptPlan, ...) stay unchanged and
// the Frontend can never drift from the Backend plan shape.
export type {
  BulkContentPlan,
  PipelineStage,
  PlanEvidence,
  PlanItem,
  PlanItemStatus,
  PlanStatus,
} from '@continuum/contracts';

export type AgentJobStatus = 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';

export type ToolCallEvent = {
  toolCallId: string;
  toolName: string;
  args: unknown;
  result?: unknown;
  // Derived from the tool envelope status on the Backend. ok:false marks a tool
  // that failed without throwing (returned an `error` envelope); `reason` is the
  // failure root cause so the tool chip can show why instead of a false success.
  ok?: boolean;
  reason?: string;
};

// Render shapes are owned by the contract (organicTrendChartDataSchema /
// organicPostCardDataSchema) — alias them so the Frontend can never drift from
// what the Backend emits.
export type UiTrendChart = OrganicTrendChartData;

export type UiPostCard = OrganicPostCardData;

export type UiAeoSnapshotCard = AeoSnapshotCard;

// PlanItem, PlanItemStatus, PlanEvidence, PlanStatus are re-exported from
// @continuum/contracts above. UiPlanCard is the canonical proposed-plan shape.
export type UiPlanCard = ProposedPlan;

export type PlanApprovalDecision =
  // clientKey collapses re-clicks to ONE job: it is the stable per-card identity
  // `${planId}:${itemId}`, threaded into the POST body so the Backend dedups a
  // double-dispatched item instead of over-creating jobs. `itemIds` is the group
  // approve: the kept cards in one action, enqueued in parallel on the Backend.
  | { decision: 'approve'; planId: string; itemId?: string; itemIds?: string[]; clientKey?: string }
  | { decision: 'edit'; planId: string; edits: PlanItem[] }
  | { decision: 'reject'; planId: string; reason?: string };

// Agent-proposed brand skill awaiting the user's confirm/edit/save (ui.skill_proposal).
export type SkillProposalCardData = {
  proposalId: string;
  brandId: string;
  name: string;
  kind: 'creative_direction';
  surface: 'copy' | 'visual' | 'both';
  description: string | null;
  directives: string;
  tags: string[];
};

export type UiCard =
  | { type: 'trend_chart'; data: UiTrendChart }
  | { type: 'plan_card'; data: UiPlanCard }
  | { type: 'bulk_plan_card'; data: BulkContentPlan }
  | { type: 'media_strip'; data: ChatMediaStripData }
  | { type: 'video_review'; data: VideoEditorReview }
  | { type: 'skill_proposal'; data: SkillProposalCardData }
  | { type: 'aeo_snapshot'; data: UiAeoSnapshotCard }
  | { type: 'agent_delegated'; data: AgentDelegatedFrameData }
  | { type: 'headless_batch'; data: ReadHeadlessBatchStatus }
  | { type: 'draft_media'; data: DraftMediaProgress };

export type BulkRunStatus = 'running' | 'completed' | 'failed';

/**
 * Aggregate state for a background bulk generation run, derived by the
 * BulkRunPanel from the v2 run-event envelopes it polls. Keyed by runId
 * (deterministic `run_<planId>`).
 */
export type BulkRunState = {
  runId: string;
  planId: string;
  brandId: string;
  total: number;
  completed: number;
  failed: number;
  byPlatform: Record<string, number>;
  byFormat: Record<string, number>;
  status: BulkRunStatus;
  /** When the run's run_completed event was written (database time). */
  completedAt?: string;
};

export type AgentJobState = {
  jobId: string;
  brandId: string;
  platform?: string;
  scheduledAt?: string;
  trendId?: string | null;
  status: AgentJobStatus;
  stage?: string;
  agentName?: string;
  message?: string;
  // Live progress percent mirrored from the pipeline card so the JobGrid bar
  // reflects real advancement instead of an indeterminate pulse.
  pct?: number;
  error?: { code?: string; message: string };
  draftId?: string;
  /** Completed, but its draft row no longer exists (deleted, or never saved). */
  draftMissing?: boolean;
  placement?: CalendarPlacement;
  uiPostCard?: UiPostCard;
  // Signed 512px storyboard URLs from draft.blueprint_ready, keyed to this job's
  // draft so the completed job card can show a thumbnail. Never base64.
  previewImages?: string[];
  // AI SDK tool-call id of the agent tool that dispatched this job (e.g.
  // generatePosts), so the chat can group this job's card under the tool call.
  toolCallId?: string | null;
  // Plan item this job executes, so a terminal job frame can settle the plan
  // card even when no pipeline card ever arrived for the job.
  planItemId?: string;
};

// Canonical ordering comes straight from the contract enum — no FE duplicate.
export const PIPELINE_STAGES: readonly PipelineStage[] = pipelineStageEnum.options;

export type PipelineStageNodeStatus = 'pending' | 'active' | 'done' | 'failed';

export type PipelineStageNode = {
  stage: PipelineStage;
  status: PipelineStageNodeStatus;
  agentName?: string;
};

export type PipelinePreview = {
  caption: string | null;
  imageUrl: string | null;
  images?: string[] | null;
  format: string | null;
};

// Defined once in @continuum/contracts and re-exported here so the emit side and this
// render shape cannot drift — the hand-rolled copy that used to live here is exactly how
// `blockingIssues`/`requiredFixes` reached the wire but never the screen.
export type { PipelineQuality };

export type PipelineCardStatus = 'running' | 'completed' | 'failed' | 'cancelled';

// Three-step checkpoint state surfaced on pipeline cards and the
// in-flight notification rows. Derived from `ui.pipeline_card.data.checkpoint` and
// from the `draft.text_ready` frame.
export type CheckpointState = {
  textReady?: boolean;
  blueprintReady?: boolean;
  // Mirrors organicMediaStageSchema's outcomes, `failed` included: the Backend really
  // stamps media_stage='failed' (jobs/poller.ts, jobs/worker.ts), and a checkpoint that
  // cannot represent it forces a media failure to hydrate as plain "copy ready".
  mediaStatus?: 'pending' | 'generating' | 'ready' | 'user_supplied' | 'skipped' | 'failed';
  awaitingMediaChoice?: boolean;
  previewRevision?: string;
};

export type PipelineCardState = {
  jobId: string;
  brandId?: string;
  planId?: string | null;
  planItemId?: string | null;
  // AI SDK tool-call id of the dispatching agent tool; when a tool.call node
  // with this id exists in the transcript, the card renders inline under it.
  toolCallId?: string | null;
  platform?: string;
  stages: PipelineStageNode[];
  currentStage?: PipelineStage;
  pct?: number;
  status: PipelineCardStatus;
  preview?: PipelinePreview;
  /**
   * The preview URLs were replayed from a persisted transcript, not minted this session.
   * They are 1h signatures, so media the draft can re-sign must outrank them.
   */
  previewStale?: boolean;
  quality?: PipelineQuality | null;
  draftId?: string | null;
  /**
   * The job finished but its draft row is gone (deleted from the calendar, or the write
   * never landed). `draftId` is null alongside it: the old id points at nothing.
   */
  draftMissing?: boolean;
  error?: { code?: string; message: string };
  checkpoint?: CheckpointState;
};

export type ToolApproval = {
  approvalId: string;
  toolCallId: string;
  toolName: string;
  input: unknown;
  /** headlessBatchCreate only: the bound, cost and cast step its one card shows. */
  batchPreview?: HeadlessBatchQuote;
  /** A headless media tool's priced pre-plan: every generation the approval pays for. */
  costPlan?: MediaCostPlan;
  /** generate_draft_media only: each draft it pays for and the set's price. */
  draftMediaQuote?: DraftMediaQuote;
};

export type ConversationMessage = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  metadata?: AgentMentionMetadata;
  toolCalls?: ToolCallEvent[];
  uiCards?: UiCard[];
  mediaSearchResults?: MediaSearchResultsFrame[];
  // Set when a turn failed; the partial `content` (if any) is preserved so the
  // user keeps what streamed, and a styled error row + Retry can render below it.
  error?: string;
  /**
   * Set when the connection to a run that is still going was lost. Retry re-attaches to that run
   * from `afterSeq` — the run never stopped, so re-sending the question would answer it twice.
   */
  resumeRun?: ResumableRun;
  /** The agent's reply to an approval: it has no user turn of its own to retry or regenerate. */
  approvalReply?: boolean;
  /** A question another person asked in this shared conversation: who, for the row's label. */
  author?: { name: string | null };
};

/** A durable run the client can re-attach to: its id and the last seq this view folded. */
export type ResumableRun = { runId: string; afterSeq: number };

export type AgentChatInput = {
  brandId: string;
  sessionId: string;
  messages: Array<{
    id: string;
    role: 'user' | 'assistant';
    content: string;
    metadata?: AgentMentionMetadata & { planApproval?: PlanApprovalDecision };
  }>;
  references?: AgentMentionReference[];
  approvals?: Array<{ id: string; approved: boolean; reason?: string }>;
  weekStart?: string;
  selectedDates?: string[];
  timezone?: string;
  // Contexto (read for analysis) and Publicar en (the only accounts a post may go to), with
  // the labels the agent names them by. Always sent; `postingAccountIds: {}` means none chosen,
  // and the Backend then refuses to place or publish rather than guess a destination.
  accountScope: OrganicAccountScope;
  // Composer attachments, already uploaded and signed. The backend folds them into the same image
  // path as @-mentioned library media. IMAGES ONLY — a document here would be dropped by
  // composerImagesToResolved, which is the bug this split exists to prevent.
  images?: AgentAttachment[];
  // Documents attached to the composer. Travel as identities; the backend resolves their
  // chunks through getDocumentChunks, the same path an @-mentioned document already uses.
  documents?: AgentDocumentAttachment[];
  // Scopes which ephemeral (one-off) documents this turn is allowed to resolve. A
  // server-derived session key, never a model-produced value.
  documentScopeKey?: string;
  assignmentId?: string;
  // The reader's own BCP-47 locale, so the agent answers and drafts in the language they are
  // actually working in rather than defaulting to English.
  locale?: string;
  // Asked from the Live chat: the canvas on screen, where the modules its reads back land.
  live?: { canvasId: string | null };
  // The Canvas room open when the turn is sent, with the nodes selected in it: Jaina binds the
  // thread to it before the organic side answers, so a creative ask lands in that room.
  canvasRoom?: { roomId: string; selection: string[] };
};
