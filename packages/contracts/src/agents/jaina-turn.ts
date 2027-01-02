// One Jaina, two runtimes. The person talks to Jaina everywhere (Live chat, the Jaina page, MCP
// agent_ask). Behind her a facade sends each turn to one or both of the two existing runtimes,
// called LEGS here:
//   paid     the Jaina runtime (analyst + pipeline): campaigns, spend, results, the Optimizer.
//   organic  the Organic runtime: posts, content, the planner, competitors' organic.
// The leg ids are internal. They are never shown as agent names.
//
// The wire is the AI SDK UI message stream the Jaina client already reads (`jaina-ui.ts`): the
// paid leg's chunks pass through unchanged, the organic leg's NDJSON frames are adapted into the
// same stream, and four parts say what the facade did (route, legs, plan gates, organic cards).
// So the Frontend needs one client for both runtimes.

import { z } from 'zod';
import {
  type PlanCode,
  type ProductCode,
  planCodeSchema,
  productCodeSchema,
} from '../billing/index';
import { jainaLiveContextSchema } from '../live/agentCanvas';
import { liveSelectionSchema } from '../live/ask';
import { executionPlanKindSchema } from '../live/executions';
import {
  organicAccountIdSchema,
  organicAccountLabelSchema,
  organicPostingAccountsSchema,
  organicResearchAccountsSchema,
} from '../organic/account-scope';
import { assignmentIdSchema, plannerSelectionSchema } from '../organic/assignments';
import {
  agentAttachmentSchema,
  agentDocumentAttachmentSchema,
  agentMentionMetadataSchema,
  agentMentionReferenceSchema,
} from '../streaming/agent-references';
import { jainaScaffoldActionSchema, jainaToolActionSchema } from '../streaming/jaina-scaffold';
import type { JainaUIDataTypes, JainaUIMessageMetadata } from '../streaming/jaina-ui';
import { conversationDataScopeV1Schema } from './conversation-data-scope';
import { crossAgentProvenanceSchema } from './cross-agent';
import { jainaOperatorActionSchema, jainaPlanActionSchema } from './jaina-chat';
import type { JainaProgressPart } from './jaina-progress';

export const JAINA_TURN_STREAM_PATH = '/api/jaina/chat/stream';
export const JAINA_THREADS_PATH = '/api/jaina/chat/threads';
export const jainaThreadMessagesPath = (threadId: string): string =>
  `${JAINA_THREADS_PATH}/${encodeURIComponent(threadId)}/messages`;

/** The two runtimes behind Jaina. Internal ids: never an agent name on screen. */
export const JAINA_LEGS = ['paid', 'organic'] as const;
export const jainaLegSchema = z.enum(JAINA_LEGS);
export type JainaLeg = z.infer<typeof jainaLegSchema>;

/** The product each leg needs, and the plan that sells it. */
export const JAINA_LEG_PRODUCT: Readonly<Record<JainaLeg, ProductCode>> = {
  paid: 'paid_media',
  organic: 'organic_agent',
};
export const JAINA_LEG_PLAN: Readonly<Record<JainaLeg, { code: PlanCode; name: string }>> = {
  paid: { code: 'paid_media', name: 'Performance Plus' },
  organic: { code: 'organic_studio', name: 'Organic Plus' },
};

/** Settings → Billing with the plan that grants `product` highlighted (FE `billingHref`). */
export const jainaSubscribeHref = (product: ProductCode): string =>
  `/settings?section=billing&need=${product}`;

/** What one turn routes to: one leg, both (mixed), or only a plan answer (gated). */
export const jainaRouteModeSchema = z.enum(['paid', 'organic', 'mixed', 'gated']);
export type JainaRouteMode = z.infer<typeof jainaRouteModeSchema>;

/** Paid platforms go to the paid leg; the rest are organic accounts. */
export const JAINA_PAID_DATA_PLATFORMS = ['meta', 'google_ads', 'tiktok'] as const;

/**
 * The data a turn may read. `{ level: 'brand' }` is everything the brand has connected; an
 * account list may name any platform, and the facade splits it between the legs.
 */
export const jainaTurnDataScopeSchema = z.union([
  z.object({ level: z.literal('brand') }).strict(),
  conversationDataScopeV1Schema,
]);
export type JainaTurnDataScope = z.infer<typeof jainaTurnDataScopeSchema>;

export const jainaTurnLocaleSchema = z.enum(['es', 'en', 'pt-BR']);
export type JainaTurnLocale = z.infer<typeof jainaTurnLocaleSchema>;

const roomKey = z.string().trim().min(1).max(200);

/**
 * The Canvas room the person has open when they ask (the Organic studio's Canvas pane). The
 * facade binds the thread to it before the organic leg runs, so a creative ask lands as a
 * proposal in THAT room: the room on screen at the time of the turn is the one used, and moving
 * to another room or tab between turns re-binds instead of breaking the conversation. Same shape
 * as the workspace `bind` context (`organic/creative-workspace.ts`).
 */
export const jainaCanvasRoomSchema = z
  .object({
    roomId: z.string().uuid(),
    /** The Canvas nodes the person selected, in order. */
    selection: z.array(roomKey).max(32).default([]),
  })
  .strict();
export type JainaCanvasRoom = z.infer<typeof jainaCanvasRoomSchema>;

/**
 * What the Organic studio's own chat sends besides the question (the organic route's
 * `AgentChatRequestSchema` fields): the two account scopes kept apart (research vs reviewed
 * destinations), the Planner days picked, the document scope and the delegated task. Only the
 * organic leg reads it; absent, the organic leg reads the scope from `dataScope` as before.
 */
export const jainaOrganicTurnSchema = z
  .object({
    /** Research context: accounts whose posts and metrics may be read. Never a destination. */
    platformAccountIds: organicResearchAccountsSchema.optional(),
    /** Reviewed destinations; `{}` means none chosen, and nothing is placed. */
    postingAccountIds: organicPostingAccountsSchema.optional(),
    accountLabels: z.record(organicAccountIdSchema, organicAccountLabelSchema).optional(),
    selectedDates: plannerSelectionSchema.optional(),
    documentScopeKey: z.string().min(1).max(200).optional(),
    assignmentId: assignmentIdSchema.optional(),
  })
  .strict();
export type JainaOrganicTurn = z.infer<typeof jainaOrganicTurnSchema>;

export const jainaTurnContextSchema = z.object({
  brandId: z.string().min(1),
  /** The THREAD id. Both legs write under it; minted when absent and returned in the stream. */
  sessionId: z.string().min(1).max(200).optional(),
  timezone: z.string().min(1).max(64).optional(),
  locale: jainaTurnLocaleSchema.optional(),
  live: jainaLiveContextSchema.optional(),
  /** The opt-in Ejecutar cards this chat draws (EXECUTION_OPT_IN_KINDS); the paid leg reads it. */
  planKinds: z.array(executionPlanKindSchema).max(8).optional(),
  /** The module part the person pointed at: a routing signal and the paid leg's focus. */
  selection: liveSelectionSchema.optional(),
  dataScope: jainaTurnDataScopeSchema.optional(),
  /** Legacy account pickers: the primary paid account, and the selected set. */
  adAccountId: z.string().min(1).optional(),
  adAccountIds: z.array(z.string().min(1)).min(1).max(10).optional(),
  projectId: z.string().uuid().optional(),
  /** YYYY-MM-DD, the organic planning week. */
  weekStart: z.string().min(1).optional(),
  references: z.array(agentMentionReferenceSchema).optional(),
  images: z.array(agentAttachmentSchema).optional(),
  documents: z.array(agentDocumentAttachmentSchema).optional(),
  /** The Canvas room on screen: the organic leg proposes creative there. */
  canvasRoom: jainaCanvasRoomSchema.optional(),
  /** The Organic studio's own turn fields, for the organic leg. */
  organic: jainaOrganicTurnSchema.optional(),
});
export type JainaTurnContext = z.infer<typeof jainaTurnContextSchema>;

const organicApprovalSchema = z.object({
  id: z.string().min(1),
  approved: z.boolean(),
  reason: z.string().optional(),
});

/** The organic plan-card verdict (organic `PlanApprovalDecisionSchema`, kept loose here). */
const organicPlanApprovalSchema = z
  .object({ planId: z.string().min(1), decision: z.enum(['approve', 'reject', 'edit']) })
  .loose();

/** The longest question a chat sends (Live, /jaina). */
export const JAINA_TURN_QUERY_MAX = 8_000;
/**
 * The longest question the Organic studio sends: its composer appends pasted text to the message,
 * and the organic route it used to call took any length.
 */
export const JAINA_STUDIO_TURN_QUERY_MAX = 32_000;

/** Fields that answer one leg's own card: each pins the turn to that leg. */
export const JAINA_PAID_PROTOCOL_FIELDS = [
  'clarification',
  'plan_action',
  'scaffold_action',
  'tool_action',
  'operator_action',
] as const;
export const JAINA_ORGANIC_PROTOCOL_FIELDS = ['approvals', 'planApproval'] as const;

export const jainaTurnRequestSchema = z
  .object({
    /**
     * The person's words. Approval-only turns send a short non-empty placeholder. At most
     * `JAINA_TURN_QUERY_MAX` characters, or `JAINA_STUDIO_TURN_QUERY_MAX` on a turn from the Organic
     * studio (`context.organic`), whose composer appends pasted text to the message.
     */
    query: z.string().trim().min(1).max(JAINA_STUDIO_TURN_QUERY_MAX),
    context: jainaTurnContextSchema,
    /** Pin the leg. Required to answer a leg's card when no protocol field already implies it. */
    leg: jainaLegSchema.optional(),
    /** The leg(s) that answered the previous turn: lets a bare follow-up stay where it was. */
    lastLeg: jainaLegSchema.optional(),
    clarification: z.object({ id: z.string().min(1) }).optional(),
    plan_action: jainaPlanActionSchema.optional(),
    scaffold_action: jainaScaffoldActionSchema.optional(),
    tool_action: jainaToolActionSchema.optional(),
    operator_action: jainaOperatorActionSchema.optional(),
    approvals: z.array(organicApprovalSchema).optional(),
    planApproval: organicPlanApprovalSchema.optional(),
    message_metadata: agentMentionMetadataSchema.optional(),
    provenance: crossAgentProvenanceSchema.optional(),
  })
  .superRefine((value, ctx) => {
    if (!value.context.organic && value.query.length > JAINA_TURN_QUERY_MAX) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['query'],
        message: `query is at most ${JAINA_TURN_QUERY_MAX} characters outside the Organic studio`,
      });
    }
    const paid = JAINA_PAID_PROTOCOL_FIELDS.filter((field) => value[field] !== undefined);
    const organic = JAINA_ORGANIC_PROTOCOL_FIELDS.filter((field) => value[field] !== undefined);
    if (paid.length > 0 && organic.length > 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['leg'],
        message: `a turn answers one leg: ${[...paid, ...organic].join(', ')} cannot travel together`,
      });
    }
    const implied = paid.length > 0 ? 'paid' : organic.length > 0 ? 'organic' : null;
    if (implied && value.leg && value.leg !== implied) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['leg'],
        message: `leg ${value.leg} contradicts ${implied}-leg protocol fields`,
      });
    }
  });
export type JainaTurnRequest = z.infer<typeof jainaTurnRequestSchema>;

/** The leg a request is pinned to by its own fields, or null when the facade routes it. */
export function pinnedJainaLeg(request: JainaTurnRequest): JainaLeg | null {
  if (request.leg) return request.leg;
  if (JAINA_PAID_PROTOCOL_FIELDS.some((field) => request[field] !== undefined)) return 'paid';
  if (JAINA_ORGANIC_PROTOCOL_FIELDS.some((field) => request[field] !== undefined)) return 'organic';
  return null;
}

/* -------------------------------------------------------------------------- */
/*  Stream parts                                                               */
/* -------------------------------------------------------------------------- */

const localizedSchema = z.object({ es: z.string(), en: z.string() });

/**
 * A module the facade places for the turn before any runtime answers (speed plan S2): the card's
 * own recipe when the ask came from an app card, else the account KPIs prior. Its data arrives as
 * an ordinary `data-jaina-report-block` (a `live_module` block) once read.
 */
export const jainaPlacedModuleSchema = z.object({
  type: z.string().min(1),
  /** `card`: the recipe of the app card the ask came from; `prior`: the account KPIs prior. */
  from: z.enum(['card', 'prior']),
});
export type JainaPlacedModule = z.infer<typeof jainaPlacedModuleSchema>;

/**
 * The text part id of the turn's lead (speed plan S3): one bold sentence the facade writes from
 * the placed modules' figures, money-guarded, as the message's FIRST text part, before any leg's
 * text. Absent when no lead could be written from figures; the legs' text then opens the answer.
 */
export const JAINA_LEAD_TEXT_PART_ID = 'lead';

/** `data-jaina-route`, id `route`: the first part of every turn. */
export const jainaRoutePartSchema = z.object({
  threadId: z.string().min(1),
  mode: jainaRouteModeSchema,
  /** The legs that run this turn. Empty only for a gated turn. */
  legs: z.array(jainaLegSchema).max(2),
  /** Legs the question needs that the brand's plan does not include. */
  gated: z.array(jainaLegSchema).max(2),
  reason: localizedSchema,
  confidence: z.number().min(0).max(1),
  classifierMs: z.number().nonnegative(),
  signals: z
    .array(
      z.object({
        kind: z.string(),
        leg: jainaLegSchema,
        weight: z.number().nonnegative(),
        evidence: z.string(),
      }),
    )
    .max(16)
    .optional(),
  /** The modules the facade is placing for this turn, in order (speed plan S2). */
  placed: z.array(jainaPlacedModuleSchema).max(4).optional(),
});
export type JainaRoutePart = z.infer<typeof jainaRoutePartSchema>;

export const jainaLegStatusSchema = z.enum(['running', 'done', 'failed', 'cancelled']);
export type JainaLegStatus = z.infer<typeof jainaLegStatusSchema>;

/** `data-jaina-leg`, id `leg:<leg>`: replaced in place as the leg moves. */
export const jainaLegPartSchema = z.object({
  leg: jainaLegSchema,
  status: jainaLegStatusSchema,
  /** The leg's own durable run id, for the legacy resume routes. */
  runId: z.string().min(1).optional(),
  sessionId: z.string().min(1),
  /** Mixed turns: whose text came first. Null on a one-leg turn. */
  position: z.enum(['lead', 'append']).nullable(),
  ttftMs: z.number().nonnegative().optional(),
  durationMs: z.number().nonnegative().optional(),
  error: z.string().optional(),
});
export type JainaLegPart = z.infer<typeof jainaLegPartSchema>;

/** `data-jaina-plan-required`, id `plan:<product>`: what a plan the brand lacks would answer. */
export const jainaPlanRequiredPartSchema = z.object({
  leg: jainaLegSchema,
  product: productCodeSchema,
  planCode: planCodeSchema,
  planName: z.string().min(1),
  locale: jainaTurnLocaleSchema,
  /** The same sentence the answer's text carries. */
  text: z.string().min(1),
  action: z.object({ kind: z.literal('subscribe'), href: z.string().min(1) }),
});
export type JainaPlanRequiredPart = z.infer<typeof jainaPlanRequiredPartSchema>;

/** `data-jaina-organic`: an organic frame with no Jaina equivalent (cards, jobs, drafts…). */
export const jainaOrganicFramePartSchema = z.object({
  type: z.string().min(1),
  data: z.unknown(),
  seq: z.number().int().nonnegative().optional(),
});
export type JainaOrganicFramePart = z.infer<typeof jainaOrganicFramePartSchema>;

/** Organic frame types that cross as `data-jaina-organic` (the rest are adapted or dropped). */
export const JAINA_ORGANIC_CARD_FRAME_TYPES = [
  'ui.plan_card',
  'ui.post_card',
  'ui.pipeline_card',
  'ui.bulk_run',
  'ui.trend_chart',
  'ui.skill_proposal',
  'ui.aeo_snapshot_card',
  'ui.plan_status',
  'ui.post_enqueued',
  'job.enqueued',
  'job.progress',
  'job.completed',
  'job.failed',
  'job.cancelled',
  'draft.text_ready',
  'draft.blueprint_ready',
  'draft.ready',
  'pipeline.stage',
  'tool.approval_required',
  'agent.delegated',
  'response.lane',
  'creative_approval',
  'context.media_resolution',
  // A Canvas proposal filed in the thread's room (`ui.creative_proposal`, streaming/organic.ts).
  'ui.creative_proposal',
  // A creative was asked for with no project chosen: Live shows its project picker.
  'ui.creative_project_needed',
  // A Video Studio edit waiting for review (proposeVideoEdit's card).
  'ui.video_review',
] as const;

/**
 * Frames that cross as `data-jaina-organic` only on a turn from the Organic studio (a request
 * with `context.organic`), whose chat draws them as it did when it read the organic route itself.
 * Other chats (Live, /jaina) do not get them, so their answers look as before.
 */
export const JAINA_ORGANIC_STUDIO_FRAME_TYPES = [
  // The organic run's first frame (run id, the stored question's id): the studio adopts its
  // question bubble and re-attaches a dropped stream with it.
  'agent.chat_started',
  // The per-post run a plan approval starts (it carries a jobId): the Planner follows it.
  'agent.run_started',
  // Media a read or a generation showed: strips of refs, batch and draft media progress.
  'ui.media_strip',
  'ui.headless_batch',
  'ui.draft_media',
  'media.search_results',
] as const;

/** Jaina's parts plus the facade's five. */
export type JainaTurnDataTypes = JainaUIDataTypes & {
  'jaina-route': JainaRoutePart;
  'jaina-leg': JainaLegPart;
  'jaina-plan-required': JainaPlanRequiredPart;
  'jaina-organic': JainaOrganicFramePart;
  'jaina-progress': JainaProgressPart;
};

export const JAINA_TURN_DATA_PART = {
  route: 'data-jaina-route',
  leg: 'data-jaina-leg',
  planRequired: 'data-jaina-plan-required',
  organic: 'data-jaina-organic',
  progress: 'data-jaina-progress',
} as const;

export type JainaTurnMessageMetadata = JainaUIMessageMetadata;

/* -------------------------------------------------------------------------- */
/*  Threads                                                                     */
/* -------------------------------------------------------------------------- */

export const jainaThreadSummarySchema = z.object({
  threadId: z.string().min(1),
  title: z.string().nullable(),
  preview: z.string().nullable(),
  /** Which legs wrote into this thread. */
  legs: z.array(jainaLegSchema).min(1).max(2),
  lastMessageAt: z.string().nullable(),
  createdAt: z.string(),
});
export type JainaThreadSummary = z.infer<typeof jainaThreadSummarySchema>;

export const jainaThreadListResponseSchema = z.object({
  threads: z.array(jainaThreadSummarySchema),
});
export type JainaThreadListResponse = z.infer<typeof jainaThreadListResponseSchema>;

/**
 * Who asked a question someone else asked in the thread. A thread's organic rows are the brand's
 * (a teammate can continue a studio conversation), so the reader can see another person's turn.
 * `name` is null when no name is shown: the account has none, or it is staff kept out of the
 * team's view.
 */
export const jainaThreadAuthorSchema = z.object({
  name: z.string().min(1).nullable(),
});
export type JainaThreadAuthor = z.infer<typeof jainaThreadAuthorSchema>;

export const jainaThreadMessageSchema = z.object({
  /** `<leg>:<row id>`: unique across both stores. */
  id: z.string().min(1),
  threadId: z.string().min(1),
  leg: jainaLegSchema,
  role: z.enum(['user', 'assistant']),
  content: z.string(),
  createdAt: z.string(),
  metadata: z.record(z.string(), z.unknown()).nullable().optional(),
  /** Organic cards stored with the turn (plan, post, pipeline…). */
  uiCards: z.array(z.unknown()).nullable().optional(),
  /** On a question another person asked; absent on the reader's own turns and on answers. */
  author: jainaThreadAuthorSchema.optional(),
});
export type JainaThreadMessage = z.infer<typeof jainaThreadMessageSchema>;

/**
 * One thread's messages, oldest first: the newest page, or the page just older than `?before=`
 * (the `nextCursor` of the page after it). Paging is how the Organic studio reads its transcript
 * here; a reader that sends no `before` gets the newest page, as before.
 */
export const jainaThreadMessagesResponseSchema = z.object({
  threadId: z.string().min(1),
  title: z.string().nullable(),
  legs: z.array(jainaLegSchema).max(2),
  messages: z.array(jainaThreadMessageSchema),
  /** Pass as `before` to read the older page; null (or absent) when nothing older is stored. */
  nextCursor: z.string().min(1).nullable().optional(),
});
export type JainaThreadMessagesResponse = z.infer<typeof jainaThreadMessagesResponseSchema>;
