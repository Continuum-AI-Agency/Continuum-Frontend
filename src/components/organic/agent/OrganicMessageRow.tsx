'use client';

import {
  type MediaSearchResultsFrame,
  stripChatActions,
  stripProseMarks,
} from '@continuum/contracts';
import { AnimatePresence, motion } from 'motion/react';
import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import { memo, useLayoutEffect, useMemo, useRef } from 'react';
import { AgentDelegatedCard } from '@/components/agents/AgentDelegatedCard';
import { SentDocumentAttachments } from '@/components/chat/attachments';
import { ChatMarker } from '@/components/chat/ChatMarker';
import { ChatMessage } from '@/components/chat/ChatMessage';
import { ChatMediaGrid } from '@/components/chat/media/ChatMedia';
import { MediaStrip } from '@/components/chat/media/MediaStrip';
import { mediaFromPersistedAttachments } from '@/components/chat/media/media';
import { MentionifiedText } from '@/components/chat/mentionified-text';
import { ArrowRight, RefreshCw } from '@/components/icons';
import { AgentButton } from '@/components/shared/agent-cards/agentCardKit';
import { SafeMarkdown } from '@/components/ui/SafeMarkdownLazy';
import { useOpenPlannerDraft } from '../openPlannerDraft';
import { ActiveStagesPanel } from './ActiveStagesPanel';
import { AeoSnapshotCard } from './AeoSnapshotCard';
import { AgentWorkingIndicator } from './AgentWorkingIndicator';
import { presentAgentError } from './agentNotices';
import { BulkPlanCard } from './BulkPlanCard';
import { BulkRunPanel } from './BulkRunPanel';
import { ClarificationChoices, clarificationQuestion } from './ClarificationChoices';
import { ComposedViewCard } from './ComposedViewCard';
import { ConceptPlan } from './ConceptPlan';
import { CreativeContextCard } from './CreativeContextCard';
import { DraftMediaProgressCard } from './DraftMediaCards';
import { milestonesForMessage } from './deriveOrganicAnchors';
import { HeadlessBatchCard } from './HeadlessBatchCard';
import { MediaLibrarySearchResults } from './MediaLibrarySearchResults';
import { MessageActions } from './MessageActions';
import { collectResults, OrganicResultCard } from './OrganicResultCard';
import { OrganicThinkingPanel } from './OrganicThinkingPanel';
import { ToolCallPipelineCards } from './PipelinePlacementGrid';
import { presentAgentMessage } from './presentAgentMessage';
import { SkillProposalCard } from './SkillProposalCard';
import { TrendChartCard } from './TrendChartCard';
import type {
  AgentJobState,
  ConversationMessage,
  PipelineCardState,
  PipelineStageNode,
  PlanApprovalDecision,
  PlanItemStatus,
  UiCard,
} from './types';
import { useAssetMediaRecovery } from './useAssetMediaRecovery';
import type { BulkRunRef } from './useOrganicAgentReducer';

// Wide children a markdown answer can legitimately contain — a code block, a data table —
// scroll inside their own box. Anything else and the bubble either clips the answer or the
// answer pushes the whole transcript sideways.
const ASSISTANT_MARKDOWN_CLASS =
  'text-base leading-7 text-foreground text-pretty [&_pre]:max-w-full [&_pre]:overflow-x-auto [&_table]:block [&_table]:max-w-full [&_table]:overflow-x-auto [&_a]:break-words [&_code]:break-words';

export const NO_ACTIVE_STAGES: PipelineStageNode[] = [];

/**
 * ONE actions object for every transcript row, for the life of the panel, forwarding to
 * the latest handlers. Several handlers close over `state.messages`, so handing rows the
 * handlers themselves would re-render every memoized row on every stream delta.
 */
export function useStableRowActions(actions: OrganicMessageRowActions): OrganicMessageRowActions {
  const latest = useRef(actions);
  useLayoutEffect(() => {
    latest.current = actions;
  });
  return useMemo(
    () => ({
      onEnrichDraft: (...args) => latest.current.onEnrichDraft(...args),
      onGenerateMedia: (...args) => latest.current.onGenerateMedia(...args),
      onRetryJob: (...args) => latest.current.onRetryJob(...args),
      onPlanDecision: (...args) => latest.current.onPlanDecision(...args),
      onStartBulkRun: (...args) => latest.current.onStartBulkRun(...args),
      onUseAsset: (...args) => latest.current.onUseAsset(...args),
      onSkillSaved: () => latest.current.onSkillSaved(),
      onRetryTurn: (...args) => latest.current.onRetryTurn(...args),
    }),
    [],
  );
}

// What each strip-producing tool found, as the strip's caption. A tool not listed gets none.
const MEDIA_STRIP_LABEL_KEYS = {
  searchMediaLibrary: 'library_dc20b3d',
  listDrafts: 'drafts_f592e6a',
  getDraft: 'draft_ebf12ef',
  listOwnInstagramMedia: 'stripRecentMedia',
  getTopPosts: 'tool_getTopPosts',
  getMediaDetails: 'media_d357175',
  getCalendarPostedContent: 'tool_getCalendarPostedContent',
  getCompetitorInstagramTopPosts: 'stripCompetitorPosts',
  listCompetitorInstagramPosts: 'stripCompetitorPosts',
  listCompetitorAds: 'stripCompetitorAds',
  headlessStillCreate: 'stripNewStills',
  headlessGuidedCreate: 'stripNewStills',
  headlessReelCreate: 'stripOpeningFrames',
  generateReelVideos: 'stripNewReels',
  getFacebookPostDetail: 'stripFacebookPost',
  getTikTokPostDetail: 'stripTikTokPost',
  getFacebookOrganicAnalytics: 'stripFacebookPosts',
  getTikTokOrganicAnalytics: 'stripTikTokPosts',
  getYouTubeOrganicAnalytics: 'stripYoutubeVideos',
  getOrganicAwarenessReport: 'tool_getTopPosts',
  correlateTrendsToPosts: 'stripMatchedPosts',
  generate_draft_media: 'chatMedia.stripLabel',
} as const;

export function organicMediaStripLabel(
  toolName: string,
  translate: ReturnType<typeof useTranslations<'organic'>>,
): string | undefined {
  if (toolName === 'unsplashSearch') return 'Unsplash';
  return Object.hasOwn(MEDIA_STRIP_LABEL_KEYS, toolName)
    ? translate(MEDIA_STRIP_LABEL_KEYS[toolName as keyof typeof MEDIA_STRIP_LABEL_KEYS])
    : undefined;
}

// Stable identity per rendered card so React reconciliation and enter-animations
// key off the card's own id instead of its array index (which shifts as cards
// interleave during a turn).
function cardKey(card: UiCard, index: number): string {
  switch (card.type) {
    case 'plan_card':
      return `plan_card:${card.data.planId}`;
    case 'bulk_plan_card':
      return `bulk_plan_card:${card.data.planId}`;
    case 'trend_chart':
      return `trend_chart:${card.data.title || index}`;
    case 'composed_view':
      return `composed_view:${card.data.toolCallId}`;
    case 'media_strip':
      return `media_strip:${card.data.toolCallId}`;
    case 'video_review':
      return `video_review:${card.data.reviewId}`;
    case 'skill_proposal':
      return `skill_proposal:${card.data.proposalId}`;
    case 'aeo_snapshot':
      return `aeo_snapshot:${card.data.snapshotId}`;
    case 'agent_delegated':
      return `agent_delegated:${card.data.callId}`;
    case 'headless_batch':
      return `headless_batch:${card.data.batchId}`;
    case 'draft_media':
      return `draft_media:${card.data.toolCallId}`;
    default:
      return String(index);
  }
}

/**
 * Everything a row can ask the panel to do. The panel hands over ONE object whose
 * identity never changes (each entry forwards to the latest handler), so a handler
 * closing over `state.messages` cannot re-render every row on every stream delta.
 */
export type OrganicMessageRowActions = {
  onEnrichDraft: (draftId: string) => void;
  onGenerateMedia: (draftId: string, format: string, previewRevision: string) => void;
  onRetryJob: (jobId: string) => void;
  onPlanDecision: (decision: PlanApprovalDecision) => void | Promise<void>;
  onStartBulkRun: (run: BulkRunRef) => void;
  onUseAsset: (item: MediaSearchResultsFrame['data']['items'][number]) => void;
  onSkillSaved: () => void;
  onRetryTurn: (messageId: string) => void;
};

export type OrganicMessageRowProps = {
  msg: ConversationMessage;
  brandId: string;
  /** This row is the one the stream is writing into. */
  isStreamingRow: boolean;
  /** Live stage strip; the panel passes NO_ACTIVE_STAGES to every other row. */
  activeStages: PipelineStageNode[];
  autoRetryPending: boolean;
  /** A turn is streaming somewhere in the session (disables retry/regenerate). */
  isStreaming: boolean;
  inputDisabled: boolean;
  /**
   * Sends a reply into this conversation. The panel passes it to the latest turn and to an
   * earlier question the person already answered, so that answer can be changed.
   */
  onReply?: (reply: string) => Promise<void>;
  /** The person's message right after this turn, when there is one: the answer to its question. */
  previousAnswer?: string;
  pipeline: Record<string, PipelineCardState>;
  pipelineCardsByToolCallId: Map<string, PipelineCardState[]>;
  planItemStatus: Record<string, PlanItemStatus>;
  bulkRuns: Record<string, BulkRunRef>;
  jobs: Record<string, AgentJobState>;
  actions: OrganicMessageRowActions;
};

/** The run-state slices a row reads. They change on pipeline and job frames. */
export type OrganicRowRunState = Pick<
  OrganicMessageRowProps,
  'pipeline' | 'pipelineCardsByToolCallId' | 'planItemStatus' | 'bulkRuns' | 'jobs'
>;

const NO_RUN_STATE: OrganicRowRunState = {
  pipeline: {},
  pipelineCardsByToolCallId: new Map(),
  planItemStatus: {},
  bulkRuns: {},
  jobs: {},
};

/**
 * Only an assistant turn with tool calls or cards reads run state. Every other row gets
 * frozen empties, so a pipeline or job frame skips it the way a text delta does.
 */
export function rowRunState(
  msg: ConversationMessage,
  live: OrganicRowRunState,
): OrganicRowRunState {
  const readsRunState =
    msg.role === 'assistant' &&
    ((msg.toolCalls?.length ?? 0) > 0 || (msg.uiCards?.length ?? 0) > 0);
  return readsRunState ? live : NO_RUN_STATE;
}

/**
 * One transcript turn. Memoized on shallow props: a text delta replaces only the
 * streaming message object (the reducer keeps every other message's identity), so
 * only the streaming row re-renders. Long threads stay cheap off-screen through the
 * `content-visibility: auto` every ChatMessage carries (MessageScrollerItem).
 */
const EditorReviewCard = dynamic(() =>
  import('@/components/video-studio/agent/EditorReviewCard').then((m) => m.EditorReviewCard),
);

export const OrganicMessageRow = memo(function OrganicMessageRow({
  msg,
  brandId,
  isStreamingRow,
  activeStages,
  autoRetryPending,
  isStreaming,
  inputDisabled,
  onReply,
  previousAnswer,
  pipeline,
  pipelineCardsByToolCallId,
  planItemStatus,
  bulkRuns,
  jobs,
  actions,
}: OrganicMessageRowProps) {
  const uiText = useTranslations('organic');
  const replyable = Boolean(onReply);
  const clarification = useMemo(
    () =>
      replyable && !isStreamingRow && msg.role === 'assistant' && !msg.error && !msg.approvalReply
        ? clarificationQuestion(msg.content)
        : null,
    [replyable, isStreamingRow, msg.role, msg.error, msg.approvalReply, msg.content],
  );
  const answered = Boolean(previousAnswer?.trim());
  const canReply = replyable && !inputDisabled && !isStreaming;
  // An unanswered question shows its choices only while a reply can be sent; an answered one
  // keeps showing that answer, and offers the change once the conversation is free again.
  const asking = clarification && (canReply || answered) ? clarification : null;
  const answer = msg.role === 'assistant' ? stripChatActions(asking?.body ?? msg.content) : '';
  // Composer uploads persist a 1h signed URL with their asset id: a failed tile re-signs.
  const { recover: recoverAttachment, resolve } = useAssetMediaRecovery(brandId);
  const attachments = useMemo(
    () => mediaFromPersistedAttachments(msg.id, msg.metadata?.attachments).map(resolve),
    [msg.id, msg.metadata?.attachments, resolve],
  );
  const openPlannerDraft = useOpenPlannerDraft();
  const { results, remaining } = useMemo(
    () => collectResults(msg.role === 'assistant' ? msg.toolCalls : undefined, msg.uiCards),
    [msg.role, msg.toolCalls, msg.uiCards],
  );

  return (
    <>
      <ChatMessage id={msg.id} role={msg.role}>
        {/* Chrome's page translation swaps text nodes for its own; a reply still streaming
            would keep writing into the detached originals. Translated once it settles. */}
        <div
          data-assistant-message={msg.role === 'assistant' && !isStreamingRow ? msg.id : undefined}
          className="space-y-2"
          translate={isStreamingRow ? 'no' : undefined}
        >
          {msg.role === 'assistant' ? (
            msg.content ? (
              <SafeMarkdown
                variant="chat"
                content={presentAgentMessage(answer, uiText)}
                className={ASSISTANT_MARKDOWN_CLASS}
                mode={isStreamingRow ? 'streaming' : 'static'}
                isAnimating={isStreamingRow}
              />
            ) : isStreamingRow && (msg.toolCalls?.length ?? 0) === 0 && !msg.error ? (
              <AgentWorkingIndicator />
            ) : null
          ) : (
            <>
              <p className="group whitespace-pre-wrap text-base leading-relaxed">
                <MentionifiedText
                  text={msg.content}
                  references={msg.metadata?.references}
                  brandId={brandId}
                />
              </p>
              <ChatMediaGrid
                items={attachments}
                lightboxTitle={uiText('attachmentLightboxTitle')}
                onRecoverItem={recoverAttachment}
              />
              <SentDocumentAttachments documents={msg.metadata?.documents} />
            </>
          )}
          <OrganicThinkingPanel toolCalls={msg.toolCalls ?? []} isStreaming={isStreamingRow} />
          {msg.role === 'assistant' && msg.toolCalls?.length ? (
            <CreativeContextCard brandId={brandId} toolCalls={msg.toolCalls} />
          ) : null}
          {Array.from(results, ([id, result]) => (
            <OrganicResultCard
              key={id}
              {...result}
              brandId={brandId}
              openDraft={openPlannerDraft}
            />
          ))}
          <ToolCallPipelineCards
            toolCalls={msg.toolCalls ?? []}
            cardsByToolCallId={pipelineCardsByToolCallId}
            onEnrichDraft={actions.onEnrichDraft}
            onGenerateMedia={actions.onGenerateMedia}
            onRetryJob={actions.onRetryJob}
            onOpenDraft={openPlannerDraft}
          />
          <ActiveStagesPanel stages={activeStages} isStreaming={isStreamingRow} />
          {msg.mediaSearchResults && msg.mediaSearchResults.length > 0 && (
            <div className="space-y-2">
              {msg.mediaSearchResults.map((frame, i) => (
                <MediaLibrarySearchResults
                  key={`media:${i}:${typeof frame.data?.query === 'string' ? frame.data.query : ''}`}
                  frame={frame}
                  disabled={inputDisabled}
                  onUseAsset={actions.onUseAsset}
                />
              ))}
            </div>
          )}
          {remaining && remaining.length > 0 && (
            <div className="space-y-2">
              <AnimatePresence initial={false}>
                {remaining.map((card, i) => {
                  const ease = [0.16, 1, 0.3, 1] as [number, number, number, number];
                  if (card.type === 'trend_chart') {
                    return (
                      <motion.div
                        key={cardKey(card, i)}
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: i * 0.08, duration: 0.18, ease }}
                      >
                        <TrendChartCard chart={card.data} />
                      </motion.div>
                    );
                  }
                  if (card.type === 'composed_view') {
                    return (
                      <ComposedViewCard
                        key={cardKey(card, i)}
                        onAsk={canReply ? onReply : undefined}
                        view={card.data.view}
                      />
                    );
                  }
                  if (card.type === 'plan_card') {
                    const planId = card.data.planId;
                    const pipelineCards = Object.values(pipeline).filter(
                      (p) => p.planId === planId,
                    );
                    return (
                      <motion.div
                        key={cardKey(card, i)}
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: i * 0.08, duration: 0.18, ease }}
                      >
                        <ConceptPlan
                          plan={card.data}
                          planItemStatus={planItemStatus}
                          pipeline={pipelineCards}
                          onGenerateItemAction={(itemId, clientKey) =>
                            actions.onPlanDecision({
                              decision: 'approve',
                              planId,
                              itemId,
                              clientKey,
                            })
                          }
                          onGenerateAllAction={(itemIds) =>
                            actions.onPlanDecision({ decision: 'approve', planId, itemIds })
                          }
                          onRejectAction={() =>
                            actions.onPlanDecision({ decision: 'reject', planId })
                          }
                          onOpenDraftAction={openPlannerDraft}
                          onEnrichDraftAction={actions.onEnrichDraft}
                          onGenerateMediaAction={actions.onGenerateMedia}
                          onRetryJobAction={actions.onRetryJob}
                        />
                      </motion.div>
                    );
                  }
                  if (card.type === 'bulk_plan_card') {
                    const planId = card.data.planId;
                    const runId = `run_${planId}`;
                    const run = bulkRuns[runId];
                    return (
                      <motion.div
                        key={cardKey(card, i)}
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: i * 0.08, duration: 0.18, ease }}
                        className="space-y-2"
                      >
                        <BulkPlanCard
                          plan={card.data}
                          onApproveAction={() => {
                            actions.onStartBulkRun({
                              runId,
                              planId,
                              total: card.data.placements.length,
                            });
                            actions.onPlanDecision({ decision: 'approve', planId });
                          }}
                          onRejectAction={() =>
                            actions.onPlanDecision({ decision: 'reject', planId })
                          }
                        />
                        {run && (
                          <BulkRunPanel
                            runId={run.runId}
                            total={run.total}
                            brandId={brandId}
                            expectsBatch={card.data.placements.some((spec) => spec.headless)}
                            onOpenDraft={openPlannerDraft}
                          />
                        )}
                      </motion.div>
                    );
                  }
                  if (card.type === 'media_strip') {
                    // No entrance animation: the tiles' fixed boxes are the reveal, and an
                    // opacity ramp would hold the first thumbnail back from the paint.
                    return (
                      <MediaStrip
                        key={cardKey(card, i)}
                        brandId={brandId}
                        items={card.data.items}
                        total={card.data.total}
                        label={organicMediaStripLabel(card.data.toolName, uiText)}
                        stripId={card.data.toolCallId}
                      />
                    );
                  }
                  if (card.type === 'headless_batch') {
                    // No entrance animation, like the media strip: the fixed rows are the reveal.
                    return (
                      <HeadlessBatchCard
                        key={cardKey(card, i)}
                        brandId={brandId}
                        status={card.data}
                        live={isStreamingRow}
                        onOpenDraft={openPlannerDraft}
                      />
                    );
                  }
                  if (card.type === 'draft_media') {
                    return (
                      <DraftMediaProgressCard
                        key={cardKey(card, i)}
                        progress={card.data}
                        onOpenDraft={openPlannerDraft}
                      />
                    );
                  }
                  if (card.type === 'video_review') {
                    return <EditorReviewCard key={cardKey(card, i)} review={card.data} />;
                  }
                  if (card.type === 'skill_proposal') {
                    return (
                      <motion.div
                        key={cardKey(card, i)}
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: i * 0.08, duration: 0.18, ease }}
                      >
                        <SkillProposalCard
                          proposal={card.data}
                          onSavedAction={actions.onSkillSaved}
                        />
                      </motion.div>
                    );
                  }
                  if (card.type === 'agent_delegated') {
                    return (
                      <motion.div
                        key={cardKey(card, i)}
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: i * 0.08, duration: 0.18, ease }}
                      >
                        <AgentDelegatedCard data={card.data} />
                      </motion.div>
                    );
                  }
                  if (card.type === 'aeo_snapshot') {
                    return (
                      <motion.div
                        key={cardKey(card, i)}
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: i * 0.08, duration: 0.18, ease }}
                      >
                        <AeoSnapshotCard snapshot={card.data} />
                      </motion.div>
                    );
                  }
                  return null;
                })}
              </AnimatePresence>
            </div>
          )}
          {msg.role === 'assistant' && !msg.error ? (
            <MessageDraftLinks
              message={msg}
              pipelineCardsByToolCallId={pipelineCardsByToolCallId}
              jobs={jobs}
              onOpenDraft={openPlannerDraft}
            />
          ) : null}
          {msg.role === 'assistant' && msg.error && !autoRetryPending ? (
            <div className="flex items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2">
              <span className="min-w-0 text-sm text-destructive">
                {presentAgentError(msg.error, uiText)}
              </span>
              {/* A reply to an approval has no prompt of its own: a retry would re-send the one before. */}
              {msg.approvalReply ? null : (
                <AgentButton
                  variant="ghost"
                  disabled={isStreaming}
                  onClick={() => actions.onRetryTurn(msg.id)}
                >
                  <RefreshCw className="size-3.5" />
                  {uiText('retry_942087c')}
                </AgentButton>
              )}
            </div>
          ) : null}
          {msg.role === 'assistant' && !msg.error && msg.content && !isStreamingRow ? (
            <>
              {asking && onReply ? (
                <ClarificationChoices
                  clarification={asking}
                  previousAnswer={previousAnswer}
                  disabled={!canReply}
                  onSend={onReply}
                />
              ) : null}
              <MessageActions
                content={stripProseMarks(stripChatActions(msg.content))}
                onRegenerate={msg.approvalReply ? undefined : () => actions.onRetryTurn(msg.id)}
                disabled={isStreaming}
              />
            </>
          ) : null}
        </div>
      </ChatMessage>
      {milestonesForMessage(msg, pipeline, uiText).map((milestone) => (
        <ChatMarker key={milestone.id} id={milestone.id} kind="milestone" label={milestone.label} />
      ))}
    </>
  );
});

// The planner draft(s) an assistant turn produced, resolved from the same
// tool-call linkage the transcript already uses to render pipeline cards inline:
// message tool call -> pipeline card / durable job -> draftId. Purely derived, so
// it works for live turns and restored sessions alike without any new plumbing.
function draftIdsForMessage(
  message: ConversationMessage,
  pipelineCardsByToolCallId: ReadonlyMap<string, PipelineCardState[]>,
  jobs: Readonly<Record<string, AgentJobState>>,
): string[] {
  if (message.role !== 'assistant') return [];
  const toolCallIds = new Set((message.toolCalls ?? []).map((call) => call.toolCallId));
  if (toolCallIds.size === 0) return [];

  const draftIds = new Set<string>();
  // A draft whose row is gone is never linked: its card offers Recreate draft instead.
  // Every path that marks a draft missing also clears its id, so skipping the flag is enough.
  for (const toolCallId of toolCallIds) {
    for (const card of pipelineCardsByToolCallId.get(toolCallId) ?? []) {
      if (card.draftId && !card.draftMissing) draftIds.add(card.draftId);
    }
  }
  for (const job of Object.values(jobs)) {
    if (job.toolCallId && toolCallIds.has(job.toolCallId) && job.draftId && !job.draftMissing) {
      draftIds.add(job.draftId);
    }
  }
  return Array.from(draftIds);
}

// Persistent "Open in Calendar" CTA(s) on an assistant turn that produced a draft, so the
// ready post is always one obvious click away from the chat — the old text-based
// linkifier never fired because the backend does not emit a "Draft ID:" line.
function MessageDraftLinks({
  message,
  pipelineCardsByToolCallId,
  jobs,
  onOpenDraft,
}: {
  message: ConversationMessage;
  pipelineCardsByToolCallId: ReadonlyMap<string, PipelineCardState[]>;
  jobs: Readonly<Record<string, AgentJobState>>;
  onOpenDraft: (draftId: string) => void;
}) {
  const uiText = useTranslations('organic');
  const draftIds = draftIdsForMessage(message, pipelineCardsByToolCallId, jobs);
  if (draftIds.length === 0) return null;
  const multiple = draftIds.length > 1;

  return (
    <div className="flex flex-wrap gap-2 pt-0.5">
      {draftIds.map((draftId, index) => (
        <button
          key={draftId}
          type="button"
          onClick={() => onOpenDraft(draftId)}
          title={draftId}
          className="inline-flex items-center gap-1.5 rounded-full border border-brand-primary/40 bg-brand-primary/5 px-3 py-1 text-xs font-medium text-brand-primary transition-colors hover:bg-brand-primary/10"
        >
          {multiple
            ? uiText('open_in_calendar_number_number_53f78d4', { number: index + 1 })
            : uiText('open_in_calendar_7c61a62')}
          <ArrowRight className="size-3" />
        </button>
      ))}
    </div>
  );
}
