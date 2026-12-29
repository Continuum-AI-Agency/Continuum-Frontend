// The Organic studio's chat talks to Jaina (`POST /api/jaina/chat/stream`), not to the organic
// route: one Jaina everywhere, so a paid question asked in the studio is answered there too, and
// the thread reads the same in /jaina and Live.
//
// The panel still folds organic NDJSON frames (`applyOrganicFrame`), so this module is the whole
// change of transport: it builds the facade's request from the studio's own turn input, and turns
// the facade's AI SDK chunks back into the frames the panel already draws. A studio turn
// (`context.organic`) gets the studio's own frames and whole tool results from the facade
// (`JAINA_ORGANIC_STUDIO_FRAME_TYPES`); organic text and tool chunks keep their frame's `seq`
// (`providerMetadata.organic.seq`), so a dropped stream re-attaches to the organic run's durable
// log where it left off.

import {
  type JainaCanvasRoom,
  type JainaLeg,
  type JainaTurnRequest,
  jainaTurnRequestSchema,
  organicAccountScopeSchema,
} from '@continuum/contracts';
import type { AgentChatInput } from '@/components/organic/agent/types';
import { jainaTurnLocaleOf } from '@/lib/jaina/turnRequest';

/** The facade needs words; a turn that only answers an approval card sends this. */
export const STUDIO_APPROVAL_QUERY = 'Approval decision';

export type StudioFrame = Record<string, unknown> & { type: string };

/**
 * The facade request for one studio turn. A card's answer (an approval, a plan verdict) is pinned
 * to the organic leg by its own field; a typed question is routed by the facade, and follows the
 * previous turn's leg when its words do not decide (the studio's first turn starts organic).
 */
export function buildStudioJainaTurn(
  input: AgentChatInput,
  previous: { lastLeg?: JainaLeg } = {},
): JainaTurnRequest {
  const message = input.messages.findLast((m) => m.role === 'user');
  const approvals = input.approvals?.length ? input.approvals : undefined;
  const planApproval = message?.metadata?.planApproval;
  const references = input.references ?? message?.metadata?.references ?? [];
  const attachments = message?.metadata?.attachments;
  const documents = message?.metadata?.documents;
  const scope = organicAccountScopeSchema.parse(input.accountScope);
  const room: JainaCanvasRoom | undefined = input.canvasRoom
    ? { roomId: input.canvasRoom.roomId, selection: input.canvasRoom.selection.slice(0, 32) }
    : undefined;
  return jainaTurnRequestSchema.parse({
    query: message?.content.trim() || STUDIO_APPROVAL_QUERY,
    context: {
      brandId: input.brandId,
      sessionId: input.sessionId,
      ...(input.timezone ? { timezone: input.timezone } : {}),
      ...(input.locale ? { locale: jainaTurnLocaleOf(input.locale) } : {}),
      ...(input.live ? { live: { canvasId: input.live.canvasId } } : {}),
      ...(input.weekStart ? { weekStart: input.weekStart } : {}),
      ...(references.length > 0 ? { references } : {}),
      ...(input.images?.length ? { images: input.images } : {}),
      ...(input.documents?.length ? { documents: input.documents } : {}),
      ...(room ? { canvasRoom: room } : {}),
      organic: {
        ...scope,
        ...(input.selectedDates?.length ? { selectedDates: input.selectedDates } : {}),
        ...(input.documentScopeKey ? { documentScopeKey: input.documentScopeKey } : {}),
        ...(input.assignmentId ? { assignmentId: input.assignmentId } : {}),
      },
    },
    ...(approvals || planApproval
      ? { leg: 'organic' }
      : { lastLeg: previous.lastLeg ?? 'organic' }),
    ...(approvals ? { approvals } : {}),
    ...(planApproval ? { planApproval } : {}),
    ...(references.length > 0 || attachments?.length || documents?.length
      ? {
          message_metadata: {
            references,
            ...(attachments?.length ? { attachments } : {}),
            ...(documents?.length ? { documents } : {}),
          },
        }
      : {}),
  });
}

/** One SSE line of the facade's stream as its chunk, or null (comments, `[DONE]`, torn JSON). */
export function sseChunkOf(line: string): Record<string, unknown> | null {
  if (!line.startsWith('data:')) return null;
  const payload = line.slice(5).trim();
  if (!payload || payload === '[DONE]') return null;
  try {
    const chunk = JSON.parse(payload) as unknown;
    return chunk && typeof chunk === 'object' ? (chunk as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const record = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value.length > 0 ? value : undefined;

/** The organic frame seq a chunk carries, when it came from the organic leg. */
const organicSeqOf = (chunk: Record<string, unknown>): number | undefined => {
  const seq = record(record(chunk.providerMetadata)?.organic)?.seq;
  return typeof seq === 'number' && Number.isInteger(seq) && seq >= 0 ? seq : undefined;
};

export type StudioFrameReader = {
  /** The organic frames one facade chunk stands for (none for what the studio does not draw). */
  frames(chunk: Record<string, unknown>): StudioFrame[];
  /** The leg the next typed turn follows: the one that answered this turn, when it was one. */
  lastLeg(): JainaLeg | undefined;
  /**
   * Why the turn ended before the organic run started (a refused approval, a busy session), if
   * it did. The organic route answered that with an HTTP error, which the panel shows without
   * offering to re-attach; the caller throws it to keep that.
   */
  refusal(): string | null;
};

/**
 * Turns the facade's chunks into the organic frames the panel folds. Paid text is drawn as text;
 * the paid side's tool steps and report blocks are not drawn here (they show in /jaina).
 */
export function createStudioFrameReader(): StudioFrameReader {
  const toolNames = new Map<string, string>();
  let legs: JainaLeg[] = [];
  let organicRunId: string | null = null;
  let refusal: string | null = null;

  const withSeq = (frame: StudioFrame, seq: number | undefined): StudioFrame =>
    seq === undefined ? frame : { ...frame, seq };

  return {
    frames(chunk) {
      const type = text(chunk.type);
      const seq = organicSeqOf(chunk);
      switch (type) {
        case 'text-delta': {
          const delta = typeof chunk.delta === 'string' ? chunk.delta : '';
          return delta
            ? [withSeq({ type: 'response.output_text.delta', data: { delta } }, seq)]
            : [];
        }
        case 'tool-input-available': {
          const toolCallId = text(chunk.toolCallId);
          const toolName = text(chunk.toolName);
          // Only the organic leg's steps carry a seq; the paid side's are drawn in /jaina.
          if (!toolCallId || !toolName || seq === undefined) return [];
          toolNames.set(toolCallId, toolName);
          return [
            withSeq(
              { type: 'tool.call', data: { toolCallId, toolName, args: chunk.input ?? {} } },
              seq,
            ),
          ];
        }
        case 'tool-output-available':
        case 'tool-output-error':
        case 'tool-output-denied': {
          const toolCallId = text(chunk.toolCallId);
          const toolName = toolCallId ? toolNames.get(toolCallId) : undefined;
          if (!toolCallId || !toolName) return [];
          if (type === 'tool-output-denied') {
            return [withSeq({ type: 'tool.output_denied', data: { toolCallId, toolName } }, seq)];
          }
          const ok = type === 'tool-output-available';
          return [
            withSeq(
              {
                type: 'tool.result',
                data: ok
                  ? { toolCallId, toolName, ok, result: chunk.output ?? null }
                  : {
                      toolCallId,
                      toolName,
                      ok,
                      result: null,
                      reason: text(chunk.errorText) ?? 'The tool call failed.',
                    },
              },
              seq,
            ),
          ];
        }
        case 'data-jaina-organic': {
          const part = record(chunk.data);
          const frameType = text(part?.type);
          if (!part || !frameType) return [];
          if (frameType === 'agent.chat_started') {
            organicRunId = text(record(part.data)?.runId) ?? organicRunId;
          }
          const frameSeq = typeof part.seq === 'number' ? part.seq : undefined;
          return [withSeq({ type: frameType, data: part.data ?? {} }, frameSeq)];
        }
        case 'data-jaina-route': {
          const route = record(chunk.data);
          legs = Array.isArray(route?.legs)
            ? route.legs.filter((leg): leg is JainaLeg => leg === 'paid' || leg === 'organic')
            : [];
          return [];
        }
        case 'data-jaina-leg': {
          const leg = record(chunk.data);
          if (leg?.leg === 'organic') organicRunId = text(leg.runId) ?? organicRunId;
          return [];
        }
        case 'data-jaina-notice': {
          const notice = record(chunk.data);
          if (notice?.leg !== 'organic') return [];
          if (notice.type === 'agent.run_queued') {
            return [
              {
                type: 'agent.run_queued',
                data: { aheadOf: typeof notice.aheadOf === 'number' ? notice.aheadOf : 1 },
              },
            ];
          }
          if (notice.type === 'response.retrying') {
            return [
              {
                type: 'response.retrying',
                data: {
                  attempt: typeof notice.attempt === 'number' ? notice.attempt : 1,
                  ...(text(notice.reason) ? { reason: notice.reason } : {}),
                },
              },
            ];
          }
          return [];
        }
        case 'finish': {
          const status = record(chunk.messageMetadata)?.status;
          return [{ type: status === 'cancelled' ? 'response.cancelled' : 'response.done', data: {} }];
        }
        case 'abort':
          return [{ type: 'response.cancelled', data: {} }];
        case 'error': {
          const message = text(chunk.errorText) ?? 'Jaina could not finish this answer.';
          // An organic turn refused before its run started has no run to show the error on.
          if (!organicRunId && legs.length === 1 && legs[0] === 'organic') {
            refusal = message;
            return [];
          }
          return [{ type: 'response.error', data: { message } }];
        }
        default:
          return [];
      }
    },
    lastLeg: () => (legs.length === 1 ? legs[0] : undefined),
    refusal: () => refusal,
  };
}
