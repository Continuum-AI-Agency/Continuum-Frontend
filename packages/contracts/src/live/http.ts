// Continuum Live — the HTTP envelopes the Frontend calls on the Backend.
//
// Every route takes the brand explicitly (`?brandId=` on GET, `brandId` in the body otherwise) and
// is authorised by brand membership, as the Home reads are. Paths are relative to
// NEXT_PUBLIC_API_URL. Lanes own their routes (B: core, I: context, H: watchman, J: execute); the
// shapes here are the seam they meet the Frontend on.

import { z } from 'zod';
import { liveInboxActionSchema } from './actions';
import { liveBoardVisibilitySchema, liveCanvasSchema } from './canvas';
import { contextMeterSchema, contextQuestionSchema, learnedFactSchema } from './facts';
import { liveModuleSchema } from './module';
import { liveAhoraPlanSchema, liveAhoraPrefsSchema } from './now/plan';
import {
  paidWatchActionSchema,
  paidWatchAlertSchema,
  paidWatchChannelSchema,
  paidWatchOpSchema,
  paidWatchRuleInputSchema,
  paidWatchRuleSchema,
  paidWatchScopeSchema,
  paidWatchWindowSchema,
  watchPinSchema,
} from './scout-paid';
import { liveSessionSchema } from './sessions';
import { liveTabHeadlineSchema } from './tabHeadline';

export const LIVE_HTTP_PATHS = {
  /** GET ?brandId= → LiveNowResponse. Seeds the Home default modules when Now is empty. */
  now: '/api/live/now',
  /**
   * POST LiveAhoraPrefsRequest → LiveAhoraPrefsResponse: the reader's own arrangement of Ahora
   * (pin, «Bajar al final», «Quitar de Ahora», restore) and the order they saw (`seen`).
   */
  nowPrefs: '/api/live/now/prefs',
  /** GET ?brandId=: the brand's pause for non-payment, as this reader sees it (every tab). */
  pause: '/api/live/pause',
  /** POST: an admin or operator asks the owner to update the card (once a day per brand). */
  pauseAsk: '/api/live/pause/ask',
  /** POST LiveOpEnvelope → LiveOpsResponse. */
  ops: '/api/live/ops',
  /** POST {brandId} → LiveModuleResponse. `:id` is the module id. */
  refreshModule: '/api/live/modules/:id/refresh',
  /**
   * GET ?brandId= → LiveCanvasesResponse (the rail: archived boards left out; `&archived=1` lists
   * only the Archivo's); POST LiveSaveCanvasRequest → LiveCanvasResponse.
   */
  canvases: '/api/live/canvases',
  /**
   * GET ?brandId= → LiveNowResponse (that canvas and its modules);
   * PATCH LiveRenameCanvasRequest → LiveCanvasResponse;
   * DELETE ?brandId= → LiveDeleteCanvasResponse (saved canvases only; Now answers 409).
   */
  canvas: '/api/live/canvases/:id',
  /** POST {brandId, locked} → LiveCanvasResponse. */
  canvasLock: '/api/live/canvases/:id/lock',
  /**
   * POST LiveCanvasOpRequest → LiveCanvasResponse: one canvas op (`set_board_visibility`,
   * `set_archived`). The maker of the board, or an admin / the owner, switches who sees it;
   * anyone who may change the board archives or restores it. Now answers 409 to both.
   */
  canvasOps: '/api/live/canvas-ops',
  /** GET ?brandId= → LiveSessionsResponse. */
  sessions: '/api/live/sessions',
  /** GET ?brandId= → LiveOpsResponse: the modules on Now that session produced. `:id` is the session id. */
  sessionModules: '/api/live/sessions/:id/modules',
  /** POST LiveSessionArchiveRequest → LiveSessionArchiveResponse: the reader's own Archivo. */
  sessionArchive: '/api/live/sessions/:id/archive',
  /** GET ?brandId= → LiveContextMeterResponse. */
  contextMeter: '/api/live/context/meter',
  /** GET ?brandId=&locale= → LiveContextQuestionsResponse. */
  contextQuestions: '/api/live/context/questions',
  /** POST LiveContextAnswerRequest → LiveContextAnswerResponse. */
  contextAnswers: '/api/live/context/answers',
  /** GET ?brandId=&scope=today|all → LiveFactsResponse. */
  contextFacts: '/api/live/context/facts',
  /** PATCH {brandId, text?, category?, archived?} / DELETE ?brandId= → LiveFactResponse. */
  contextFact: '/api/live/context/facts/:id',
  /** GET ?brandId= → LiveWatchRulesResponse; POST LiveWatchRuleCreateRequest → LiveWatchRuleResponse. */
  scoutRules: '/api/live/watchman/rules',
  /** PATCH {brandId, enabled?, threshold?, op?, window?, action?, channels?} / DELETE ?brandId= → LiveWatchRuleResponse. */
  scoutRule: '/api/live/watchman/rules/:id',
  /** GET ?brandId= → LiveWatchAlertsResponse. */
  scoutAlerts: '/api/live/watchman/alerts',
  /** GET ?brandId= → LiveWatchPinsResponse; POST LiveWatchPinCreateRequest → LiveWatchPinResponse. */
  scoutPins: '/api/live/watchman/pins',
  /** DELETE ?brandId= → {deleted: true}. */
  scoutPin: '/api/live/watchman/pins/:id',
  /** GET ?brandId= → LiveWatchScopesResponse: the accounts, portfolios, campaigns and ad sets a rule can watch. */
  scoutScopes: '/api/live/watchman/scopes',
  /** POST LiveExecutePreviewRequest → LiveExecutePreviewResponse. */
  executePreview: '/api/live/execute/preview',
  /**
   * POST LiveExecuteConfirmRequest → LiveExecuteConfirmResponse. The preview goes through the
   * inbox: it is filed as an Action and approved in the same step, or left waiting there when the
   * person's role cannot approve it.
   */
  executeConfirm: '/api/live/execute/confirm',

  // --- V2 route groups (paths only; each lane owns its routes, shapes live in the named file) ---
  /** events.ts — GET LiveEventsQuery → LiveEventsResponse; POST LiveEventCreateRequest → LiveEventResponse. */
  events: '/api/live/events',
  /** events.ts — DELETE ?brandId= → {deleted: true} (a mark a person added). */
  event: '/api/live/events/:id',
  /** events.ts — GET LiveLocalDatesQuery → LiveLocalDatesResponse (shared reference dates). */
  localDates: '/api/live/local-dates',
  /** share.ts — GET ?brandId= → LiveSnapshotsResponse; POST LiveSnapshotCreateRequest → LiveSnapshotResponse. */
  snapshots: '/api/live/snapshots',
  /** share.ts — DELETE ?brandId= → LiveSnapshotResponse (revoked). */
  snapshot: '/api/live/snapshots/:id',
  /** share.ts — GET, no auth → LiveSnapshotPublicResponse. `:id` is the snapshot token. */
  snapshotPublic: '/api/live/public/snapshots/:id',
  /** share.ts — PATCH LiveVisibilityUpdateRequest → LiveModuleResponse. */
  moduleVisibility: '/api/live/modules/:id/visibility',
  /** share.ts — PATCH LiveVisibilityUpdateRequest → LiveCanvasResponse (the retired agency /
   *  client mark; it changes nothing — who sees a board is the `set_board_visibility` op). */
  canvasVisibility: '/api/live/canvases/:id/visibility',
  /** scenario.ts — POST ScenarioInput → ScenarioResult. */
  scenario: '/api/live/scenario',
  /** offline.ts — GET ?brandId=&from=&to= → OfflineSalesListResponse; POST OfflineSalesUploadRequest → OfflineSalesUploadResponse. */
  offlineSales: '/api/live/offline-sales',
  /** calls.ts — GET ?brandId= → LiveCallsResponse; POST CallTranscriptInput → LiveCallResponse. */
  calls: '/api/live/calls',
  /** calls.ts — GET ?brandId= → LiveCallResponse. */
  call: '/api/live/calls/:id',
  /** agency.ts — GET → PortfolioResponse (every brand the caller belongs to). */
  agencyPortfolio: '/api/live/agency/portfolio',
  /** agency.ts — POST HandoffCreateRequest → HandoffResponse. */
  agencyHandoff: '/api/live/agency/handoff',
  /** agency.ts — POST SpokenRuleParseRequest → SpokenRuleParseResponse. */
  agencyRules: '/api/live/agency/rules',
} as const;
export type LiveHttpPathName = keyof typeof LIVE_HTTP_PATHS;

/** Fills `:id` in a Live path. */
export function liveHttpPath(name: LiveHttpPathName, id?: string): string {
  const path: string = LIVE_HTTP_PATHS[name];
  return id === undefined ? path : path.replace(':id', encodeURIComponent(id));
}

const brandIdSchema = z.string().uuid();

/**
 * Ahora paused for non-payment (S5, owner decision 2026-12-29): the brand's last payment failed and
 * its paid period ended (billing.payment_lock). `payer` is who can fix it: `you` (the owner:
 * «Actualizar tarjeta») or `owner` (anyone else on the team asks the owner). A client never gets it:
 * the client view says no billing words.
 */
/**
 * What the pause holds back, counted from stored rows (S5's summary; no platform is called). The
 * planner's paused line says the same `postsWaiting`.
 */
export const liveNowPauseSummarySchema = z.object({
  /** Posts scheduled this week (the brand's Monday to Sunday): none goes out until it is paid. */
  postsWaiting: z.number().int().nonnegative(),
  /** The week counted, as the brand's day ids. */
  week: z.object({ from: z.string(), to: z.string() }),
  /** Changes waiting for approval (posts going out aside); they apply once it is paid. */
  approvalsWaiting: z.number().int().nonnegative(),
  /**
   * Campaigns with an ad still running on the platform as the last stored sync saw them, which
   * nobody watches while paused; `asOf` is that sync, so an old read is never said as today's.
   * Null when no recent sync holds one.
   */
  campaignsRunning: z
    .object({
      count: z.number().int().nonnegative(),
      platforms: z.array(z.string().min(1)).max(6),
      asOf: z.string(),
    })
    .nullable(),
});
export type LiveNowPauseSummary = z.infer<typeof liveNowPauseSummarySchema>;

export const liveNowPauseSchema = z.object({
  since: z.string().nullable(),
  paidThrough: z.string().nullable(),
  payer: z.enum(['you', 'owner']),
  /** An admin or operator may ask the owner («Avisarle»); a viewer only reads who can pay. */
  canAsk: z.boolean().optional(),
  /** Someone on the team already asked the owner today (the brand's day): asked once a day. */
  askedToday: z.boolean().optional(),
  /** The brand's timezone, so every tab says the day as the brand lives it. */
  timeZone: z.string().optional(),
  /** What the pause holds back; absent when the counts could not be read in time. */
  summary: liveNowPauseSummarySchema.optional(),
});
export type LiveNowPause = z.infer<typeof liveNowPauseSchema>;

export const livePauseResponseSchema = z.object({ pause: liveNowPauseSchema.nullable() });
export type LivePauseResponse = z.infer<typeof livePauseResponseSchema>;

export const livePauseAskRequestSchema = z.object({ brandId: z.string().uuid() });
export type LivePauseAskRequest = z.infer<typeof livePauseAskRequestSchema>;

/** `asked`: the owner was told now; `already`: someone asked today, nothing sent again. */
export const livePauseAskResponseSchema = z.object({ outcome: z.enum(['asked', 'already']) });
export type LivePauseAskResponse = z.infer<typeof livePauseAskResponseSchema>;

export const liveNowResponseSchema = z.object({
  canvas: liveCanvasSchema,
  modules: z.array(liveModuleSchema),
  /** A base tab's opening (its conclusion, proof and one decision); only on a base tab. */
  headline: liveTabHeadlineSchema.optional(),
  /** Ahora's order for this reader (now/plan.ts); only on Now. */
  ahora: liveAhoraPlanSchema.optional(),
  /** Ahora paused for non-payment, for a team member (never a client); only on Now. */
  pause: liveNowPauseSchema.optional(),
});
export type LiveNowResponse = z.infer<typeof liveNowResponseSchema>;

const ahoraSlotKeySchema = z.string().min(1).max(80);

/** One change to the reader's arrangement of Ahora. */
export const liveAhoraPrefsOpSchema = z.discriminatedUnion('op', [
  /** Right under the summary, after the slots pinned before it (at most 3). */
  z.object({ op: z.literal('pin'), slot: ahoraSlotKeySchema }),
  z.object({ op: z.literal('unpin'), slot: ahoraSlotKeySchema }),
  /** «Bajar al final»: last for 7 days, unless it turns urgent. */
  z.object({ op: z.literal('demote'), slot: ahoraSlotKeySchema }),
  z.object({ op: z.literal('undemote'), slot: ahoraSlotKeySchema }),
  /** «Quitar de Ahora»: off for this reader until restored. */
  z.object({ op: z.literal('hide'), slot: ahoraSlotKeySchema }),
  z.object({ op: z.literal('restore'), slot: ahoraSlotKeySchema }),
  /** The order the reader is looking at (rank.ts rule 8 holds the next opening to it). */
  z.object({ op: z.literal('seen'), order: z.array(ahoraSlotKeySchema).max(60) }),
]);
export type LiveAhoraPrefsOp = z.infer<typeof liveAhoraPrefsOpSchema>;

export const liveAhoraPrefsRequestSchema = z.object({
  brandId: brandIdSchema,
  change: liveAhoraPrefsOpSchema,
});
export type LiveAhoraPrefsRequest = z.infer<typeof liveAhoraPrefsRequestSchema>;

export const liveAhoraPrefsResponseSchema = z.object({ prefs: liveAhoraPrefsSchema });
export type LiveAhoraPrefsResponse = z.infer<typeof liveAhoraPrefsResponseSchema>;

/** What the caller of a place is told when it named a retired catalog type (catalog/index.ts
 *  liveRetiredNote): the type, what was placed instead (null: nothing), and that in one line. */
export const liveRetiredNoteSchema = z.object({
  type: z.string().min(1),
  replacedBy: z.string().min(1).nullable(),
  note: z.string().min(1),
});
export type LiveRetiredNote = z.infer<typeof liveRetiredNoteSchema>;

export const liveOpsResponseSchema = z.object({
  modules: z.array(liveModuleSchema),
  /** Places that named a retired type: each landed as its replacement or placed nothing. */
  retired: z.array(liveRetiredNoteSchema).optional(),
});
export type LiveOpsResponse = z.infer<typeof liveOpsResponseSchema>;

export const liveModuleResponseSchema = z.object({ module: liveModuleSchema });
export type LiveModuleResponse = z.infer<typeof liveModuleResponseSchema>;

export const liveRefreshModuleRequestSchema = z.object({ brandId: brandIdSchema });
export type LiveRefreshModuleRequest = z.infer<typeof liveRefreshModuleRequestSchema>;

export const liveCanvasesResponseSchema = z.object({ canvases: z.array(liveCanvasSchema) });
export type LiveCanvasesResponse = z.infer<typeof liveCanvasesResponseSchema>;

export const liveCanvasResponseSchema = z.object({ canvas: liveCanvasSchema });
export type LiveCanvasResponse = z.infer<typeof liveCanvasResponseSchema>;

export const liveSaveCanvasRequestSchema = z.object({
  brandId: brandIdSchema,
  name: z.string().trim().min(1).max(120),
  locked: z.boolean(),
  /** Who sees the new board; absent is `private` (LIVE_DEFAULT_BOARD_VISIBILITY). */
  boardVisibility: liveBoardVisibilitySchema.optional(),
});
export type LiveSaveCanvasRequest = z.infer<typeof liveSaveCanvasRequestSchema>;

export const liveRenameCanvasRequestSchema = z.object({
  brandId: brandIdSchema,
  name: liveSaveCanvasRequestSchema.shape.name,
});
export type LiveRenameCanvasRequest = z.infer<typeof liveRenameCanvasRequestSchema>;

export const liveDeleteCanvasResponseSchema = z.object({ deleted: z.literal(true) });
export type LiveDeleteCanvasResponse = z.infer<typeof liveDeleteCanvasResponseSchema>;

/**
 * The ops a canvas itself takes (its modules' ops are ops.ts). One for now:
 *   set_board_visibility — who sees a saved board: `private` (its maker) or `account` (the brand).
 */
export const liveCanvasOpSchema = z.discriminatedUnion('op', [
  z.object({
    op: z.literal('set_board_visibility'),
    canvasId: z.string().uuid(),
    boardVisibility: liveBoardVisibilitySchema,
  }),
  /** Moves a saved board to the Archivo (`true`) or back to the rail (`false`). Never deletes. */
  z.object({
    op: z.literal('set_archived'),
    canvasId: z.string().uuid(),
    archived: z.boolean(),
  }),
]);
export type LiveCanvasOp = z.infer<typeof liveCanvasOpSchema>;
export type LiveCanvasOpKind = LiveCanvasOp['op'];

/** POST LIVE_HTTP_PATHS.canvasOps. */
export const liveCanvasOpRequestSchema = z.object({
  brandId: brandIdSchema,
  op: liveCanvasOpSchema,
});
export type LiveCanvasOpRequest = z.infer<typeof liveCanvasOpRequestSchema>;

export const liveCanvasLockRequestSchema = z.object({
  brandId: brandIdSchema,
  locked: z.boolean(),
});
export type LiveCanvasLockRequest = z.infer<typeof liveCanvasLockRequestSchema>;

export const liveSessionsResponseSchema = z.object({ sessions: z.array(liveSessionSchema) });

/** POST LIVE_HTTP_PATHS.sessionArchive: moves a conversation to the reader's Archivo or back. */
export const liveSessionArchiveRequestSchema = z.object({
  brandId: brandIdSchema,
  archived: z.boolean(),
});
export type LiveSessionArchiveRequest = z.infer<typeof liveSessionArchiveRequestSchema>;

export const liveSessionArchiveResponseSchema = z.object({
  sessionId: z.string().min(1),
  archivedAt: z.string().nullable(),
});
export type LiveSessionArchiveResponse = z.infer<typeof liveSessionArchiveResponseSchema>;
export type LiveSessionsResponse = z.infer<typeof liveSessionsResponseSchema>;

export const liveContextMeterResponseSchema = z.object({ meter: contextMeterSchema });
export type LiveContextMeterResponse = z.infer<typeof liveContextMeterResponseSchema>;

export const liveContextQuestionsResponseSchema = z.object({
  questions: z.array(contextQuestionSchema),
  meter: contextMeterSchema,
});
export type LiveContextQuestionsResponse = z.infer<typeof liveContextQuestionsResponseSchema>;

export const liveContextAnswerRequestSchema = z.object({
  brandId: brandIdSchema,
  questionKey: z.string().min(1),
  /** The chosen option or the free text, in the user's words. */
  answer: z.string().trim().min(1).max(2000),
  locale: z.enum(['es', 'en']),
  /**
   * The person said it does not matter for the brand ("No es importante"): the question closes and
   * counts as met, and the fact says so instead of filling the template with `answer`.
   */
  skip: z.boolean().optional(),
});
export type LiveContextAnswerRequest = z.infer<typeof liveContextAnswerRequestSchema>;

export const liveContextAnswerResponseSchema = z.object({
  fact: learnedFactSchema,
  meter: contextMeterSchema,
});
export type LiveContextAnswerResponse = z.infer<typeof liveContextAnswerResponseSchema>;

export const liveFactsResponseSchema = z.object({ facts: z.array(learnedFactSchema) });
export type LiveFactsResponse = z.infer<typeof liveFactsResponseSchema>;

export const liveFactPatchRequestSchema = z.object({
  brandId: brandIdSchema,
  text: z.string().trim().min(1).max(2000).optional(),
  category: z.string().min(1).optional(),
  archived: z.boolean().optional(),
});
export type LiveFactPatchRequest = z.infer<typeof liveFactPatchRequestSchema>;

export const liveFactResponseSchema = z.object({ fact: learnedFactSchema });
export type LiveFactResponse = z.infer<typeof liveFactResponseSchema>;

export const liveWatchRulesResponseSchema = z.object({ rules: z.array(paidWatchRuleSchema) });
export type LiveWatchRulesResponse = z.infer<typeof liveWatchRulesResponseSchema>;

export const liveWatchRuleCreateRequestSchema = paidWatchRuleInputSchema.extend({
  brandId: brandIdSchema,
});
export type LiveWatchRuleCreateRequest = z.infer<typeof liveWatchRuleCreateRequestSchema>;

export const liveWatchRulePatchRequestSchema = z.object({
  brandId: brandIdSchema,
  enabled: z.boolean().optional(),
  threshold: z.number().optional(),
  op: paidWatchOpSchema.optional(),
  window: paidWatchWindowSchema.optional(),
  action: paidWatchActionSchema.optional(),
  channels: z.array(paidWatchChannelSchema).min(1).optional(),
});
export type LiveWatchRulePatchRequest = z.infer<typeof liveWatchRulePatchRequestSchema>;

export const liveWatchRuleResponseSchema = z.object({ rule: paidWatchRuleSchema });
export type LiveWatchRuleResponse = z.infer<typeof liveWatchRuleResponseSchema>;

export const liveWatchAlertsResponseSchema = z.object({ alerts: z.array(paidWatchAlertSchema) });
export type LiveWatchAlertsResponse = z.infer<typeof liveWatchAlertsResponseSchema>;

export const liveWatchPinsResponseSchema = z.object({ pins: z.array(watchPinSchema) });
export type LiveWatchPinsResponse = z.infer<typeof liveWatchPinsResponseSchema>;

export const liveWatchPinCreateRequestSchema = z.object({
  brandId: brandIdSchema,
  kind: watchPinSchema.shape.kind,
  ref: z.string().min(1),
  label: z.string().min(1),
});
export type LiveWatchPinCreateRequest = z.infer<typeof liveWatchPinCreateRequestSchema>;

export const liveWatchPinResponseSchema = z.object({ pin: watchPinSchema });
export type LiveWatchPinResponse = z.infer<typeof liveWatchPinResponseSchema>;

export const liveWatchScopeOptionSchema = paidWatchScopeSchema.extend({
  platform: z.string().optional(),
  parentName: z.string().optional(),
});
export type LiveWatchScopeOption = z.infer<typeof liveWatchScopeOptionSchema>;

export const liveWatchScopesResponseSchema = z.object({
  scopes: z.array(liveWatchScopeOptionSchema),
});
export type LiveWatchScopesResponse = z.infer<typeof liveWatchScopesResponseSchema>;

/** The `values` key a receipt's Undo previews with: `values: {[LIVE_EXECUTE_UNDO_KEY]: 'true'}`. */
export const LIVE_EXECUTE_UNDO_KEY = '$undo';

export const liveExecutePreviewRequestSchema = z.object({
  brandId: brandIdSchema,
  moduleId: z.string().uuid(),
  /** Edited field values, keyed by field key, as strings (see liveExecFieldValueSchema). */
  values: z.record(z.string(), z.string().nullable()),
});
export type LiveExecutePreviewRequest = z.infer<typeof liveExecutePreviewRequestSchema>;

export const liveExecutePreviewResponseSchema = z.object({ module: liveModuleSchema });
export type LiveExecutePreviewResponse = z.infer<typeof liveExecutePreviewResponseSchema>;

export const liveExecuteConfirmRequestSchema = z.object({
  brandId: brandIdSchema,
  moduleId: z.string().uuid(),
  token: z.string().min(1),
});
export type LiveExecuteConfirmRequest = z.infer<typeof liveExecuteConfirmRequestSchema>;

export const liveExecuteConfirmResponseSchema = z.object({
  /** The module: its receipt once executed, or still its preview while the Action waits. */
  module: liveModuleSchema,
  /** The inbox Action the confirm filed: `executed`, `failed`, or `proposed` (waiting for an approver). */
  action: liveInboxActionSchema.optional(),
});
export type LiveExecuteConfirmResponse = z.infer<typeof liveExecuteConfirmResponseSchema>;
