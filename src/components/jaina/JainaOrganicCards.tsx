'use client';

// The organic runtime's cards inside one Jaina answer: the content plan, a post, its pipeline, a
// bulk run, a trend chart, an approval it waits on. They are drawn with the Organic panel's own
// components, fed the same way: each `data-jaina-organic` frame is folded through
// `applyOrganicFrame` into the panel's reducer, so a card renders here exactly as it did in the
// Organic Studio. The answer's words and tool steps are the chat's (ChatAnswer, TurnSteps); this
// draws the cards only.
//
// The cards answer back through the chat, on the same thread: an approval and a plan verdict are
// silent turns the organic runtime continues (`{approvals}`, `{planApproval}`), and a card's
// follow-up (a draft's creative brief, a retry) is asked as a new question. An approval seen only
// in a reopened conversation is not offered again (the Organic panel never restored one either):
// whatever it waited on was answered or expired with the run.
//
// Loaded as its own chunk, only when an answer carries a card. The Organic panel's rows sit in a
// MessageScroller (each ChatMessage registers with it); this chat has none, so the cards carry the
// scroller's registry (MessageScrollerProvider, no DOM) or the first card throws.

import { useTranslations } from 'next-intl';
import { useEffect, useMemo, useReducer, useRef } from 'react';
import type { OrganicCardsSlotProps } from '@/components/live/composer/LiveChat';
import { applyOrganicFrame } from '@/components/organic/agent/applyOrganicFrame';
import { OrganicMessageRow } from '@/components/organic/agent/OrganicMessageRow';
import { ToolApprovalCard } from '@/components/organic/agent/ToolApprovalCard';
import type { PlanApprovalDecision } from '@/components/organic/agent/types';
import { initialPanelState, panelReducer } from '@/components/organic/agent/useOrganicAgentReducer';
import { MessageScrollerProvider } from '@/components/ui/message-scroller';

const NO_STAGES: never[] = [];

/** A frame's identity as last folded: a part re-sent with new data is folded again. */
const signatureOf = (frame: OrganicCardsSlotProps['frames'][number]) =>
  JSON.stringify([frame.type, frame.seq ?? null, frame.data]);

export default function JainaOrganicCards({
  turnKey,
  brandId,
  frames,
  streaming,
  busy,
  onApprove,
  onPlanDecision,
  onAsk,
}: OrganicCardsSlotProps) {
  const uiText = useTranslations('organic');
  const [state, dispatch] = useReducer(panelReducer, undefined, () =>
    panelReducer(initialPanelState(), { type: 'BEGIN_STREAMING', messageId: turnKey }),
  );
  const folded = useRef(new Map<string, string>());
  // Approvals already in the conversation when it was reopened: not offered again.
  const historic = useRef<Set<string> | null>(null);
  if (historic.current === null) {
    historic.current = new Set(
      streaming
        ? []
        : frames.filter((f) => f.type === 'tool.approval_required').map((f) => f.partId),
    );
  }

  useEffect(() => {
    for (const frame of frames) {
      const signature = signatureOf(frame);
      if (folded.current.get(frame.partId) === signature) continue;
      folded.current.set(frame.partId, signature);
      if (historic.current?.has(frame.partId)) continue;
      applyOrganicFrame(
        {
          type: frame.type,
          data: frame.data,
          ...(frame.seq !== undefined ? { seq: frame.seq } : {}),
        },
        dispatch,
        'chat',
      );
    }
  }, [frames]);

  const message = state.messages.find((m) => m.id === turnKey);
  const pipelineCardsByToolCallId = useMemo(() => {
    const byToolCallId = new Map<string, (typeof state.pipeline)[string][]>();
    for (const card of Object.values(state.pipeline)) {
      if (!card.toolCallId) continue;
      byToolCallId.set(card.toolCallId, [...(byToolCallId.get(card.toolCallId) ?? []), card]);
    }
    return byToolCallId;
  }, [state.pipeline]);

  const decidePlan = (decision: PlanApprovalDecision) => {
    const ids =
      decision.decision === 'approve'
        ? (decision.itemIds ?? (decision.itemId ? [decision.itemId] : []))
        : [];
    for (const itemId of ids) {
      dispatch({
        type: 'PLAN_STATUS',
        event: { planId: decision.planId, itemId, status: 'executing' },
      });
    }
    onPlanDecision(
      decision,
      uiText('planDecisionMessage', {
        decision:
          decision.decision === 'approve'
            ? decision.itemId
              ? 'approve_one'
              : 'approve_all'
            : 'dismiss',
      }),
    );
  };

  const hasCards = Boolean(message?.uiCards?.length) || Object.keys(state.pipeline).length > 0;
  if (!hasCards && state.pendingToolApprovals.length === 0) return null;

  return (
    <MessageScrollerProvider>
      <div className="flex flex-col gap-2" data-testid="jaina-organic-cards">
        {message && hasCards ? (
          <OrganicMessageRow
            msg={{ ...message, content: '' }}
            brandId={brandId}
            isStreamingRow={false}
            activeStages={NO_STAGES}
            autoRetryPending={false}
            isStreaming={streaming}
            inputDisabled={busy}
            pipeline={state.pipeline}
            pipelineCardsByToolCallId={pipelineCardsByToolCallId}
            planItemStatus={state.planItemStatus}
            bulkRuns={state.bulkRuns}
            jobs={state.jobs}
            actions={{
              onEnrichDraft: (draftId) => onAsk(uiText('creativeDraftBlueprint', { draftId })),
              onGenerateMedia: (draftId, format) =>
                onAsk(uiText('creativeDraftBrief', { draftId, format: format || 'post' })),
              onRetryJob: (jobId) => {
                const draftId = state.pipeline[jobId]?.draftId ?? state.jobs[jobId]?.draftId;
                onAsk(
                  draftId
                    ? uiText('creativeDraftBlueprint', { draftId })
                    : uiText('creativeRetry', { jobId }),
                );
              },
              onPlanDecision: decidePlan,
              onStartBulkRun: (run) => dispatch({ type: 'BULK_RUN_START', run }),
              onUseAsset: () => {},
              onSkillSaved: () => {},
              onRetryTurn: () => {},
            }}
          />
        ) : null}
        {state.pendingToolApprovals.length > 0 ? (
          <div className="flex gap-3 overflow-x-auto pb-1">
            {state.pendingToolApprovals.map((approval) => (
              <ToolApprovalCard
                key={approval.approvalId}
                approval={approval}
                brandId={brandId}
                disabled={busy}
                onApproveAction={() => {
                  dispatch({ type: 'TOOL_APPROVAL_RESOLVE', approvalId: approval.approvalId });
                  onApprove(approval.approvalId, true);
                }}
                onDenyAction={() => {
                  dispatch({ type: 'TOOL_APPROVAL_RESOLVE', approvalId: approval.approvalId });
                  onApprove(approval.approvalId, false);
                }}
              />
            ))}
          </div>
        ) : null}
      </div>
    </MessageScrollerProvider>
  );
}
