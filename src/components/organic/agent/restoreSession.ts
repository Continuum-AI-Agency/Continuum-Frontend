import type { MediaSearchResultsFrame } from '@continuum/contracts';
import type { OrganicSessionMessage } from '@/lib/organic/agent-sessions';
import type { ReadHeadlessBatchStatus } from '@/lib/organic-agent/headlessBatch';
import { type ParsedPlanStatus, parseOrganicStreamEvent } from './streamEventParser';
import type {
  AgentJobState,
  ConversationMessage,
  PipelineCardState,
  ToolCallEvent,
  UiCard,
} from './types';
import { type BulkRunRef, upsertUiCard } from './useOrganicAgentReducer';

export type RestoredSession = {
  messages: ConversationMessage[];
  pipelineCards: Array<Partial<PipelineCardState> & { jobId: string }>;
  bulkRuns: BulkRunRef[];
  planStatuses: ParsedPlanStatus[];
  // Terminal job.* frames (last one per job) so a reload replays terminality onto
  // the cards — discarding them left reloaded cards spinning against finished jobs.
  jobUpdates: Array<Partial<AgentJobState> & { jobId: string }>;
};

const TERMINAL_JOB_STATUSES = new Set(['completed', 'failed', 'cancelled']);

/**
 * Rebuild reducer state from persisted messages. Embedded frames are replayed
 * through the SAME parser used for the live stream and routed exactly as the live
 * dispatcher (useOrganicAgentStream.dispatchParsed) does — plan/bulk/trend/post
 * cards, tool-call thinking trace, and media-search results re-attach to their
 * message; pipeline/bulk-run state is reseeded. One mapping, no drift.
 */
export function restoreSessionFromMessages(msgs: OrganicSessionMessage[]): RestoredSession {
  const pipelineCards: RestoredSession['pipelineCards'] = [];
  const bulkRuns: BulkRunRef[] = [];
  const planStatuses: ParsedPlanStatus[] = [];
  const terminalJobUpdatesById = new Map<string, Partial<AgentJobState> & { jobId: string }>();
  // Storyboard frames arrive from the (separate) blueprint job, usually after the
  // live stream closed, so on reload they're merged into the restored card by draftId.
  const blueprintsByDraftId = new Map<string, { previews: string[]; previewRevision: string }>();
  // A batch's status frames land in several turns (its create, each status call): every card of
  // it restores to the last one, not to whatever its own turn held.
  const latestBatchById = new Map<string, ReadHeadlessBatchStatus>();

  const messages = msgs.map((m) => {
    let uiCards: UiCard[] = [];
    const toolCallsById = new Map<string, ToolCallEvent>();
    const mediaSearchResults: MediaSearchResultsFrame[] = [];

    for (const frame of m.uiCardFrames) {
      const parsed = parseOrganicStreamEvent(frame);
      switch (parsed.kind) {
        case 'uiCard':
          uiCards = upsertUiCard(uiCards, parsed.card);
          if (parsed.card.type === 'headless_batch') {
            latestBatchById.set(parsed.card.data.batchId, parsed.card.data);
          }
          break;
        case 'pipelineCard':
          pipelineCards.push(parsed.card);
          break;
        case 'draftBlueprint':
          // Kept regardless of preview count: `previewRevision` is the approval token
          // the Generate-media action needs, and preview signing fails independently of
          // the blueprint. Gating on previews dropped the token on reload.
          blueprintsByDraftId.set(parsed.draftId, {
            previews: parsed.previews,
            previewRevision: parsed.previewRevision,
          });
          break;
        case 'bulkRun':
          bulkRuns.push({
            runId: parsed.run.runId,
            planId: parsed.run.planId,
            total: parsed.run.total,
          });
          break;
        case 'planStatus':
          planStatuses.push(parsed.event);
          break;
        case 'toolCall':
          toolCallsById.set(parsed.event.toolCallId, parsed.event);
          break;
        case 'toolResult': {
          const existing = toolCallsById.get(parsed.toolCallId);
          if (existing) {
            existing.result = parsed.result;
            existing.ok = parsed.ok;
            existing.reason = parsed.reason;
          } else {
            toolCallsById.set(parsed.toolCallId, {
              toolCallId: parsed.toolCallId,
              toolName: parsed.toolName,
              args: undefined,
              result: parsed.result,
              ok: parsed.ok,
              reason: parsed.reason,
            });
          }
          break;
        }
        case 'mediaSearchResults':
          mediaSearchResults.push(parsed.frame);
          break;
        case 'jobUpdate':
          if (parsed.job.status && TERMINAL_JOB_STATUSES.has(parsed.job.status)) {
            terminalJobUpdatesById.set(parsed.job.jobId, parsed.job);
          }
          break;
        default:
          break;
      }
    }

    const toolCalls = Array.from(toolCallsById.values());
    return {
      id: m.id,
      role: m.role,
      content: m.content,
      metadata: m.metadata,
      ...(m.unprompted ? { unprompted: true } : {}),
      ...(toolCalls.length > 0 ? { toolCalls } : {}),
      ...(uiCards.length > 0 ? { uiCards } : {}),
      ...(mediaSearchResults.length > 0 ? { mediaSearchResults } : {}),
    } satisfies ConversationMessage;
  });

  // Merge restored storyboard frames onto their card (by draftId) so a reloaded
  // session shows the 512px preview that the blueprint job produced.
  if (blueprintsByDraftId.size > 0) {
    for (const card of pipelineCards) {
      const blueprint = card.draftId ? blueprintsByDraftId.get(card.draftId) : undefined;
      if (!blueprint) continue;
      if (blueprint.previews.length > 0) {
        card.preview = {
          caption: card.preview?.caption ?? null,
          imageUrl: card.preview?.imageUrl ?? blueprint.previews[0] ?? null,
          images: blueprint.previews,
          format: card.preview?.format ?? null,
        };
      }
      // The blueprint frame is older than a realize that followed it, so it must not
      // walk a settled card back to "awaiting choice". The approval token is still
      // carried — it is the draft's, not the stage's.
      const settled =
        card.checkpoint?.mediaStatus === 'ready' ||
        card.checkpoint?.mediaStatus === 'user_supplied' ||
        card.checkpoint?.mediaStatus === 'generating';
      card.checkpoint = {
        ...card.checkpoint,
        blueprintReady: true,
        previewRevision: blueprint.previewRevision,
        ...(settled ? {} : { mediaStatus: 'pending', awaitingMediaChoice: true }),
      };
    }
  }

  // Every URL replayed from history was a 1h signature when it was written. Flagging it
  // lets the card rank the draft's re-signed media above it instead of showing it expired.
  for (const card of pipelineCards) {
    if (card.preview) card.previewStale = true;
  }

  if (latestBatchById.size > 0) {
    for (const message of messages) {
      if (!message.uiCards) continue;
      message.uiCards = message.uiCards.map((card) =>
        card.type === 'headless_batch'
          ? { ...card, data: latestBatchById.get(card.data.batchId) ?? card.data }
          : card,
      );
    }
  }

  return {
    messages,
    pipelineCards,
    bulkRuns,
    planStatuses,
    jobUpdates: Array.from(terminalJobUpdatesById.values()),
  };
}
