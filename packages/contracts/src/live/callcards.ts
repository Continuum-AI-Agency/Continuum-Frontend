// Continuum Live — "Live escucha la llamada" v1 (owner approval 2026-12-28): the grey cards a call
// proposes on its board, who may approve them, the call's close, and the board kept for next time.
//
// While a call runs, every finished phrase is read against the last ~90 s of the call, the board
// and the catalog, and at most ONE card is proposed for it (Backend App/live/calllive/detect.ts).
// A card always quotes the call's exact words: no quote in the transcript, no card. Nothing on the
// board or on any ad platform changes until a person approves the card:
//   new_module       a figure someone asked for → a module placed on the call's board
//   change_module    "compáralo con TikTok" → a module on the board read again with new params
//   platform_change  "pausemos ese anuncio" → an Ejecutar plan (propose → approve → paid_manage)
//   note             a decision → a dated note (a decision event on the brand's timeline)
// The first tap wins and everyone sees who approved. "Agregado" / "Cambiado" only after the module
// was read; "Aplicado en Meta" only after the platform was read back (concept, firm rules).
// "Agregar todas" takes board cards only, never a platform change.
//
// At close the call's board can be kept under a name (it stays as a tab, can be refreshed with
// "Actualizar", which keeps the values from the end of the last call so the change shows, and can be
// the board of the next call) or archived. Requests that got no card become Ejecutar tasks with an
// owner and a date.
//
// Pure. Byte-identical in both contracts copies.

import { z } from 'zod';
import { type LiveFigure, liveFigureSchema } from './archetypes';
import { liveLocalizedSchema } from './catalog';
import { type LiveEnvelope, liveEnvelopeStatusSchema } from './envelope';
import { EXECUTION_CARD_STATES, type ExecutionCardState, executionDiffRowWords } from './executions';
import { LIVE_NOT_MEASURED, formatLiveMoney } from './format';
import { type LiveModule, liveParamsSchema } from './module';

const uuid = z.string().uuid();

// ── Vocabularies ─────────────────────────────────────────────────────────────────────────────

export const CALL_CARD_KINDS = ['new_module', 'change_module', 'platform_change', 'note'] as const;
export const callCardKindSchema = z.enum(CALL_CARD_KINDS);
export type CallCardKind = z.infer<typeof callCardKindSchema>;

/** Cards that change only the board: "Agregar todas" takes these, never a platform change. */
export const CALL_BOARD_CARD_KINDS: readonly CallCardKind[] = ['new_module', 'change_module', 'note'];

export const CALL_CARD_STATUSES = [
  /** Grey: waiting for a person. Nothing changed yet. */
  'proposed',
  /** Approved: placed or sent, waiting for the read ("Agregando…", "Aplicando…"). */
  'applying',
  /** A new module read, or a note filed: "Agregado". */
  'added',
  /** A module read again with the change: "Cambiado". */
  'changed',
  /** The platform read back with the new value: "Aplicado en Meta". */
  'applied',
  /** The module's read failed: "No se pudo leer". Nothing old is shown in its place. */
  'read_failed',
  /** The platform change did not apply: "No se aplicó" — "Nada cambió…". */
  'not_applied',
  'discarded',
  'undone',
] as const;
export const callCardStatusSchema = z.enum(CALL_CARD_STATUSES);
export type CallCardStatus = z.infer<typeof callCardStatusSchema>;

/** The statuses a card no longer moves from by itself (a person may still undo or retry). */
export const CALL_CARD_SETTLED: readonly CallCardStatus[] = [
  'added',
  'changed',
  'applied',
  'read_failed',
  'not_applied',
  'discarded',
  'undone',
];

/** Who spoke: the microphone is the agency, the call's tab is the client (two sources, v1). */
export const CALL_SPEAKER_SIDES = ['agency', 'client'] as const;
export const callSpeakerSideSchema = z.enum(CALL_SPEAKER_SIDES);
export type CallSpeakerSide = z.infer<typeof callSpeakerSideSchema>;

/** Where the approver tapped from (the card says "desde su celular"). */
export const callApproveViaSchema = z.enum(['desktop', 'phone']);
export type CallApproveVia = z.infer<typeof callApproveViaSchema>;

// ── The card ─────────────────────────────────────────────────────────────────────────────────

/** The call's exact words the card stands on: [spanStart, spanEnd) of the stored transcript.
 *  `text` is empty once the call's words were purged; who and the minute stay. */
export const callCardQuoteSchema = z.object({
  text: z.string().max(500),
  /** A name when the call named the speaker; else null (the side says who). */
  speaker: z.string().min(1).max(80).nullable(),
  side: callSpeakerSideSchema.nullable(),
  /** Seconds into the call ("min 07:40"). */
  atSeconds: z.number().nonnegative().nullable(),
  spanStart: z.number().int().nonnegative(),
  spanEnd: z.number().int().positive(),
});
export type CallCardQuote = z.infer<typeof callCardQuoteSchema>;

const moduleShapeSchema = z.object({ type: z.string().min(1), params: liveParamsSchema });

export const callCardTargetSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('new_module'),
    /** The catalog read that answers it. */
    type: z.string().min(1),
    title: z.string().min(1).max(120),
    params: liveParamsSchema,
    /** "Lee Meta y Google": what the read will read, in the brand's language. */
    reads: z.string().min(1).max(120).nullable(),
  }),
  z.object({
    kind: z.literal('change_module'),
    moduleId: uuid,
    moduleTitle: z.string().min(1).max(120),
    before: moduleShapeSchema,
    after: moduleShapeSchema,
    /** What the change adds, when it adds one thing ("TikTok"): drawn dashed until read. */
    adds: z.string().min(1).max(80).nullable(),
    reads: z.string().min(1).max(120).nullable(),
  }),
  z.object({
    kind: z.literal('platform_change'),
    platform: z.enum(['meta', 'google']),
    level: z.enum(['campaign', 'adset', 'ad']),
    entityId: z.string().min(1).max(64),
    entityName: z.string().min(1).max(200),
    /** The field and its value before/after as the platform spells them (PAUSED, 90000…). */
    field: z.enum(['status', 'daily_budget']),
    before: z.string().max(64).nullable(),
    after: z.string().min(1).max(64),
    /**
     * A daily budget's currency (ISO 4217), as Ejecutar reads it from the ad account: `before` and
     * `after` are in Meta's minor units for it, said by callCardBudgetWords ("$500 MXN"). Null when
     * Meta could not say it (the card is refused and `after` is the amount as said); absent on a
     * status change.
     */
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .nullable()
      .optional(),
    /** The Ejecutar plan behind the card (propose → approve → paid_manage); null until planned. */
    executionId: uuid.nullable(),
    /** What Ejecutar charges when it applies ("2 créditos"); null until planned. */
    credits: z.number().nonnegative().nullable(),
    /** Whether the change can be undone once applied ("Se puede deshacer"). */
    undoable: z.boolean(),
  }),
  z.object({
    kind: z.literal('note'),
    text: z.string().min(1).max(500),
    /** The day it was decided (ISO date). */
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  }),
]);
export type CallCardTarget = z.infer<typeof callCardTargetSchema>;

export const callCardApprovalSchema = z.object({
  userId: uuid,
  name: z.string().min(1).max(120),
  via: callApproveViaSchema,
  at: z.string(),
  /** When in the call it was approved ("min 08:31"). */
  atSeconds: z.number().nonnegative().nullable(),
});
export type CallCardApproval = z.infer<typeof callCardApprovalSchema>;

export const callCardOutcomeSchema = z.object({
  /** Why it failed ("Instagram no respondió a tiempo…"), in both languages; null when it worked. */
  reason: liveLocalizedSchema.nullable(),
  at: z.string(),
  /** What confirmed it: the module's own read, or the platform read back. */
  confirmedBy: z.enum(['module_read', 'platform_read', 'filed']).nullable(),
});
export type CallCardOutcome = z.infer<typeof callCardOutcomeSchema>;

export const callCardSchema = z.object({
  id: uuid,
  brandId: uuid,
  streamId: uuid,
  canvasId: z.string().min(1),
  status: callCardStatusSchema,
  /** "Clases de prueba por canal", "Sumar TikTok a «Inversión por canal»", "Pausar el anuncio «…»". */
  title: z.string().min(1).max(200),
  quote: callCardQuoteSchema,
  /** What a pronoun in the quote pointed at ("«lo» = Inversión por canal"); null when none. */
  resolves: z.string().min(1).max(200).nullable(),
  target: callCardTargetSchema,
  /** Who proposed it: the rules' fast path (a question a read answers) or the fast model. */
  by: z.enum(['rules', 'model']),
  /** The module placed or changed (new_module / change_module once approved). */
  moduleId: uuid.nullable(),
  /** The module on the board the call was talking about when it proposed the card: the card is
   *  drawn right after it, in its section (screen 12). Null or absent when none was. */
  aboutModuleId: uuid.nullable().optional(),
  approval: callCardApprovalSchema.nullable(),
  outcome: callCardOutcomeSchema.nullable(),
  /** Phrase received → card stored, on the server. */
  proposedMs: z.number().nonnegative(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type CallCard = z.infer<typeof callCardSchema>;

export const callCardIsBoard = (card: Pick<CallCard, 'target'>): boolean =>
  CALL_BOARD_CARD_KINDS.includes(card.target.kind);

/** The cards "Agregar todas" approves: board cards still waiting, in the order they came. */
export function callCardsForApproveAll(cards: readonly CallCard[]): CallCard[] {
  return cards
    .filter((card) => card.status === 'proposed' && callCardIsBoard(card))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/**
 * A budget card's amounts as people read them, the same on the card's title, its diff and the
 * Backend's words: the platform's minor units in the account's currency (Ejecutar's scale,
 * executionDiffRowWords) spelled by the Live money rule (formatLiveMoney): "$500 MXN" →
 * "$5000 MXN" in es, "$5,000 MXN" in en. With no currency the amount said goes bare and today's is
 * not known. Null for a status change.
 */
export function callCardBudgetWords(
  target: CallCardTarget,
  language: 'es' | 'en',
): { before: string; after: string } | null {
  if (target.kind !== 'platform_change' || target.field !== 'daily_budget') return null;
  const currency = target.currency ?? null;
  if (!currency) return { before: LIVE_NOT_MEASURED, after: target.after };
  const amount = (value: string | null) => (value === null ? null : Number(value));
  const words = executionDiffRowWords(
    {
      field: 'daily_budget',
      label: 'daily_budget',
      before: amount(target.before),
      after: amount(target.after),
    },
    {
      platform: target.platform === 'google' ? 'google_ads' : 'meta_ads',
      level: target.level,
      id: target.entityId,
      name: target.entityName,
      currency,
    },
    language,
    (major, code) => formatLiveMoney(major, code, language),
  );
  return { before: words.before, after: words.after };
}

const PLATFORM_NAME = { meta: 'Meta', google: 'Google' } as const;

/** The pill a card shows, in the brand's language. */
export function callCardLabel(card: Pick<CallCard, 'status' | 'target'>, lang: 'es' | 'en'): string {
  const where =
    card.target.kind === 'platform_change' ? PLATFORM_NAME[card.target.platform] : 'Meta';
  const isNote = card.target.kind === 'note';
  const words: Record<CallCardStatus, { es: string; en: string }> = {
    proposed: { es: 'Por aprobar', en: 'To approve' },
    applying:
      card.target.kind === 'platform_change'
        ? { es: 'Aplicando…', en: 'Applying…' }
        : card.target.kind === 'change_module'
          ? { es: 'Cambiando…', en: 'Changing…' }
          : { es: 'Agregando…', en: 'Adding…' },
    added: isNote ? { es: 'Agregada', en: 'Added' } : { es: 'Agregado', en: 'Added' },
    changed: { es: 'Cambiado', en: 'Changed' },
    applied: { es: `Aplicado en ${where}`, en: `Applied in ${where}` },
    read_failed: { es: 'No se pudo leer', en: "Couldn't read" },
    not_applied: { es: 'No se aplicó', en: 'Not applied' },
    discarded: isNote ? { es: 'Descartada', en: 'Discarded' } : { es: 'Descartado', en: 'Discarded' },
    undone: { es: 'Deshecho', en: 'Undone' },
  };
  return words[card.status][lang];
}

/** m:ss (or h:mm:ss) into the call, zero-padded minutes as the cards print them ("08:31"). */
export function callClockOf(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  const h = Math.floor(whole / 3600);
  const m = Math.floor((whole % 3600) / 60);
  const s = whole % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

// ── Who may approve (owner decision pending: the client) ─────────────────────────────────────

/**
 * The brand's call settings. `clientMayApprove` is the owner's open decision (screen 5c): until he
 * says otherwise only the agency's roles approve a call's cards (owner, admin, operator, viewer for
 * board cards; a platform change follows Ejecutar's own rule, which refuses viewers).
 */
export const callLiveSettingsSchema = z.object({
  clientMayApprove: z.boolean(),
});
export type CallLiveSettings = z.infer<typeof callLiveSettingsSchema>;

export const CALL_LIVE_SETTINGS_DEFAULT: CallLiveSettings = { clientMayApprove: false };

export type CallApproverRole = 'owner' | 'admin' | 'operator' | 'viewer' | 'client';

/** Whether a role may approve a card of this kind on a call, under the brand's settings. */
export function callRoleMayApprove(
  role: CallApproverRole | null,
  kind: CallCardKind,
  settings: CallLiveSettings,
): boolean {
  if (role === null) return false;
  if (role === 'client' && !settings.clientMayApprove) return false;
  // A platform change is Ejecutar's: any member but a viewer approves it there.
  if (kind === 'platform_change') return role !== 'viewer';
  return true;
}

// ── HTTP ─────────────────────────────────────────────────────────────────────────────────────

export const CALL_CARD_PATHS = {
  /** GET ?brandId= → CallCardsResponse: the call's cards, who shares, who is looking. */
  cards: '/api/live/calllive/:id/cards',
  /** POST CallCardApproveInput → CallCardApproveResponse (the first tap wins). */
  approve: '/api/live/calllive/:id/cards/:cardId/approve',
  /** POST CallCardApproveAllInput → CallCardApproveAllResponse (board cards only). */
  approveAll: '/api/live/calllive/:id/cards/approve-all',
  /** POST CallCardActionInput → CallCardResponse. */
  discard: '/api/live/calllive/:id/cards/:cardId/discard',
  /** POST CallCardActionInput → CallCardResponse: back to the module (or the platform) as it was. */
  undo: '/api/live/calllive/:id/cards/:cardId/undo',
  /** POST CallCardActionInput → CallCardResponse: "Volver a leer" / "Reintentar". */
  retry: '/api/live/calllive/:id/cards/:cardId/retry',
  /** POST CallCardActionInput → CallCardResponse: "Quitar del tablero" (a module that could not read). */
  remove: '/api/live/calllive/:id/cards/:cardId/remove',
  /** POST CallTasksInput → CallTasksResponse: requests with no card → Ejecutar tasks. */
  tasks: '/api/live/calllive/:id/tasks',
  /** POST CallBoardKeepInput → CallBoardKeepResponse: keep the call's board under a name, or archive it. */
  keep: '/api/live/calllive/:id/board',
  /** GET ?brandId= → CallBoardsResponse: the boards kept for next time. */
  boards: '/api/live/calllive/boards',
  /** GET ?brandId= → CallBoardResponse. */
  board: '/api/live/calllive/boards/:canvasId',
  /** POST CallBoardRefreshInput → CallBoardRefreshResponse: "Actualizar" re-reads every module
   *  ("Volver a leer" on one module re-reads that one). */
  refresh: '/api/live/calllive/boards/:canvasId/refresh',
  /** GET ?brandId= → CallTranscriptResponse: the call's stored transcript, read-only. */
  transcript: '/api/live/calllive/:id/transcript',
  /** GET ?brandId= → CallLiveSettingsResponse · PUT CallLiveSettingsInput (admin or owner). */
  settings: '/api/live/calllive/settings',
} as const;
export type CallCardPathName = keyof typeof CALL_CARD_PATHS;

export function callCardPath(
  name: CallCardPathName,
  ids: { id?: string; cardId?: string; canvasId?: string } = {},
): string {
  let path: string = CALL_CARD_PATHS[name];
  if (ids.id !== undefined) path = path.replace(':id', encodeURIComponent(ids.id));
  if (ids.cardId !== undefined) path = path.replace(':cardId', encodeURIComponent(ids.cardId));
  if (ids.canvasId !== undefined) path = path.replace(':canvasId', encodeURIComponent(ids.canvasId));
  return path;
}

const brandBody = {
  brandId: uuid,
  locale: z.enum(['es', 'en']).optional(),
};

export const callCardActionInputSchema = z.object(brandBody);
export type CallCardActionInput = z.infer<typeof callCardActionInputSchema>;

export const callBoardRefreshInputSchema = z.object({
  ...brandBody,
  /** "Volver a leer" on one module: only that one is read again. Absent = every module. */
  moduleId: uuid.optional(),
});
export type CallBoardRefreshInput = z.infer<typeof callBoardRefreshInputSchema>;

export const callCardApproveInputSchema = z.object({ ...brandBody, via: callApproveViaSchema });
export type CallCardApproveInput = z.infer<typeof callCardApproveInputSchema>;

export const callCardApproveAllInputSchema = z.object({
  ...brandBody,
  via: callApproveViaSchema,
  /** The cards the person saw ("Agregar todas (3)"); absent = every board card still waiting. */
  cardIds: z.array(uuid).min(1).max(30).optional(),
});
export type CallCardApproveAllInput = z.infer<typeof callCardApproveAllInputSchema>;

export const callViewerSchema = z.object({
  userId: uuid,
  name: z.string().min(1).max(120),
});
export type CallViewer = z.infer<typeof callViewerSchema>;

export const callCardsResponseSchema = z.object({
  cards: z.array(callCardSchema).max(200),
  /** The person who started the call and shares its tab ("Ana comparte"); null when unknown. */
  sharer: callViewerSchema.nullable(),
  /** People who opened the call's board in the last 30 s ("Viendo el tablero"). */
  viewers: z.array(callViewerSchema).max(20),
  /** What this reader may do. */
  you: z.object({
    canApproveBoard: z.boolean(),
    canApprovePlatform: z.boolean(),
    /** Only the person sharing stops the call ("Detener"). */
    canStop: z.boolean(),
  }),
});
export type CallCardsResponse = z.infer<typeof callCardsResponseSchema>;

export const callCardResponseSchema = z.object({ card: callCardSchema });
export type CallCardResponse = z.infer<typeof callCardResponseSchema>;

export const callCardApproveResponseSchema = z.object({
  /** approved = this tap won · already = someone tapped first (nothing done twice) · refused. */
  outcome: z.enum(['approved', 'already', 'refused']),
  card: callCardSchema,
  /** On `already`: who got there first ("ya lo había aprobado Marco"). */
  firstBy: callCardApprovalSchema.nullable(),
  /** On `refused`: why, in the reader's language. */
  reason: z.string().nullable(),
});
export type CallCardApproveResponse = z.infer<typeof callCardApproveResponseSchema>;

export const callCardApproveAllResponseSchema = z.object({
  approved: z.array(callCardSchema),
  /** Cards not taken: platform changes, and cards someone else decided first. */
  skipped: z.array(callCardSchema),
});
export type CallCardApproveAllResponse = z.infer<typeof callCardApproveAllResponseSchema>;

// ── Close: the summary and the requests with no card ─────────────────────────────────────────

export const callTaskOwnerSchema = z.object({
  userId: uuid.nullable(),
  name: z.string().min(1).max(120),
  /** `client` → Ejecutar lists it under "Qué falta del cliente". */
  side: z.enum(['team', 'client']),
});
export type CallTaskOwner = z.infer<typeof callTaskOwnerSchema>;

/** A request heard on the call that got no card: a task for Ejecutar, with an owner and a date. */
export const callRequestSchema = z.object({
  /** Its index in the reviewed call's requests. */
  index: z.number().int().nonnegative(),
  /** "Mandar el reporte de diciembre". */
  title: z.string().min(1).max(200),
  quote: callCardQuoteSchema,
  /** Suggested: the client when the client has to do it, else the person who started the call. */
  owner: callTaskOwnerSchema,
  /** Suggested due day (ISO date). */
  dueAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});
export type CallRequest = z.infer<typeof callRequestSchema>;

/** What screen 7 counts, from the call's cards alone. */
export type CallSummaryCounts = {
  added: CallCard[];
  changed: CallCard[];
  notes: CallCard[];
  readFailed: CallCard[];
  discarded: CallCard[];
  platform: CallCard[];
  /** Board cards a person approved (added, changed, notes, read failures). */
  approved: number;
};

export function callSummaryOf(cards: readonly CallCard[]): CallSummaryCounts {
  const of = (kind: CallCardKind, statuses: readonly CallCardStatus[]) =>
    cards.filter((card) => card.target.kind === kind && statuses.includes(card.status));
  const added = of('new_module', ['added', 'applying']);
  const changed = of('change_module', ['changed', 'applying']);
  const notes = of('note', ['added']);
  const readFailed = cards.filter(
    (card) => card.status === 'read_failed' && card.target.kind !== 'platform_change',
  );
  const discarded = cards.filter(
    (card) => card.status === 'discarded' && card.target.kind !== 'platform_change',
  );
  const platform = cards.filter(
    (card) => card.target.kind === 'platform_change' && card.approval !== null,
  );
  return {
    added,
    changed,
    notes,
    readFailed,
    discarded,
    platform,
    approved: added.length + changed.length + notes.length + readFailed.length,
  };
}

export const callTaskDraftSchema = z.object({
  /** The request it comes from (callRequestSchema.index). */
  index: z.number().int().nonnegative(),
  title: z.string().trim().min(1).max(200),
  owner: callTaskOwnerSchema,
  dueAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  /** The request's quote and who said it, so the owner knows what was asked. */
  instructions: z.string().trim().min(1).max(2000),
});
export type CallTaskDraft = z.infer<typeof callTaskDraftSchema>;

export const callTasksInputSchema = z.object({
  ...brandBody,
  tasks: z.array(callTaskDraftSchema).min(1).max(12),
});
export type CallTasksInput = z.infer<typeof callTasksInputSchema>;

export const callTasksResponseSchema = z.object({
  /** One Ejecutar task per request (a human_task step with its owner and date). */
  executions: z.array(
    z.object({
      id: uuid,
      title: z.string().min(1),
      category: z.enum(['weekly_task', 'client_blocker']),
    }),
  ),
});
export type CallTasksResponse = z.infer<typeof callTasksResponseSchema>;

// ── The board kept for next time ─────────────────────────────────────────────────────────────

/** A module's value at the end of the last call: what "desde la última llamada" is measured from. */
export const callBoardValueSchema = z.object({
  moduleId: uuid,
  type: z.string().min(1),
  title: z.string().min(1),
  status: liveEnvelopeStatusSchema,
  /** Its headline figure (callBoardFigureOf); null when the module has none or did not read. */
  figure: liveFigureSchema.nullable(),
  asOf: z.string().nullable(),
  /** "YYYY-MM" when the module counts the month so far ("Inversión del mes"): once the month
   *  turns, the change is "mes nuevo", never a percentage across two months. */
  month: z
    .string()
    .regex(/^\d{4}-\d{2}$/)
    .nullable(),
});
export type CallBoardValue = z.infer<typeof callBoardValueSchema>;

/** A dated note kept with the board. Notes are never read again: they stay as they were written. */
export const callBoardNoteSchema = z.object({
  cardId: uuid,
  text: z.string().min(1).max(500),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  /** Empty once the call's words were purged. */
  quote: z.string().max(500),
  speaker: z.string().min(1).max(80).nullable(),
});
export type CallBoardNote = z.infer<typeof callBoardNoteSchema>;

/**
 * How a month a module counts closed ("Diciembre cerró en $185,900"), read from the platform over
 * that month's own dates once the month turned. Never the value of the last call standing in.
 */
export const callBoardMonthCloseSchema = z.object({
  moduleId: uuid,
  month: z.string().regex(/^\d{4}-\d{2}$/),
  /** The read over that month: ready, or why there is no figure (missing, unavailable). */
  status: liveEnvelopeStatusSchema,
  figure: liveFigureSchema.nullable(),
  readAt: z.string(),
});
export type CallBoardMonthClose = z.infer<typeof callBoardMonthCloseSchema>;

export const callBoardSchema = z.object({
  canvasId: uuid,
  brandId: uuid,
  name: z.string().min(1).max(120),
  keptAt: z.string(),
  keptBy: uuid.nullable(),
  /** The last call held on this board ("De la llamada del lun 28 dic"). */
  lastStreamId: uuid.nullable(),
  lastCallAt: z.string().nullable(),
  /** The last "Actualizar" (or the read at a call's start). */
  refreshedAt: z.string().nullable(),
  /** Each module's value at the end of the last call. "Actualizar" never moves it: only the
   *  next call's close does, so the change always reads "desde la última llamada". */
  baseline: z.array(callBoardValueSchema).max(60),
  baselineAt: z.string(),
  notes: z.array(callBoardNoteSchema).max(30),
  /** How each "del mes" module's previous month closed, read once the month turned. */
  closes: z.array(callBoardMonthCloseSchema).max(60).optional(),
});
export type CallBoard = z.infer<typeof callBoardSchema>;

export const callBoardKeepInputSchema = z.discriminatedUnion('action', [
  z.object({ ...brandBody, action: z.literal('keep'), name: z.string().trim().min(1).max(120) }),
  z.object({ ...brandBody, action: z.literal('archive') }),
]);
export type CallBoardKeepInput = z.infer<typeof callBoardKeepInputSchema>;

export const callBoardKeepResponseSchema = z.object({
  /** The kept board (null when it was archived). */
  board: callBoardSchema.nullable(),
  archived: z.boolean(),
});
export type CallBoardKeepResponse = z.infer<typeof callBoardKeepResponseSchema>;

/** What changed in a module since the last call. */
export const callBoardChangeKindSchema = z.discriminatedUnion('kind', [
  /** "+12 %" — `good` colours it: a cost going down is good; null when neither. */
  z.object({ kind: z.literal('delta'), percent: z.number(), good: z.boolean().nullable() }),
  /** "mes nuevo": the module counts the month and the month turned since the last call. `closed`
   *  says how the previous month closed, read over that month's dates; null until it was read. */
  z.object({
    kind: z.literal('new_month'),
    month: z.string().regex(/^\d{4}-\d{2}$/),
    closed: callBoardMonthCloseSchema.nullable().optional(),
  }),
  /** "sin comparación": the last call had no value to compare with. */
  z.object({ kind: z.literal('no_baseline') }),
  /** "leyendo…": the read is still running. */
  z.object({ kind: z.literal('reading') }),
  /** "sin dato nuevo": the read failed or found nothing; nothing old stands in for it. `reconnect`
   *  when the connection expired: "Volver a conectar TikTok" sends the person to reconnect it. */
  z.object({
    kind: z.literal('no_new_data'),
    reason: z.string().max(500).nullable(),
    reconnect: z
      .object({ platform: z.string().min(1).max(40), href: z.string().min(1).max(300) })
      .nullable()
      .optional(),
  }),
]);
export type CallBoardChangeKind = z.infer<typeof callBoardChangeKindSchema>;

export const callBoardChangeSchema = z.object({
  moduleId: uuid,
  title: z.string().min(1),
  /** The module's read now: ready, missing, unavailable, or pending (still reading). */
  status: liveEnvelopeStatusSchema,
  /** At the end of the last call ("El 28 dic: 309"). */
  before: liveFigureSchema.nullable(),
  beforeAsOf: z.string().nullable(),
  /** Now (null while reading or when the read failed). */
  after: liveFigureSchema.nullable(),
  change: callBoardChangeKindSchema,
});
export type CallBoardChange = z.infer<typeof callBoardChangeSchema>;

/** One thing left from the last call ("Lo que quedó la vez pasada"), with its state in Ejecutar. */
export const CALL_LEFTOVER_STATES = ['done', 'in_progress', 'not_yet', 'none'] as const;
export const callLeftoverSchema = z.object({
  /** decision = a dated note · task = a request turned into a task at close · platform = a change
   *  on an ad platform that did not apply. */
  kind: z.enum(['decision', 'task', 'platform']),
  title: z.string().min(1).max(200),
  owner: z.object({ name: z.string().min(1).max(120), side: z.enum(['team', 'client']) }).nullable(),
  dueAt: z.string().nullable(),
  executionId: uuid.nullable(),
  /** Hecho · En curso · Todavía no; `none` = a decision nobody took to Ejecutar (no state). */
  state: z.enum(CALL_LEFTOVER_STATES),
  executionState: z.enum(EXECUTION_CARD_STATES).nullable(),
  /** A task past its date and not done ("era para el jue 31 dic"). */
  overdue: z.boolean(),
});
export type CallLeftover = z.infer<typeof callLeftoverSchema>;

/** Hecho / En curso / Todavía no, from Ejecutar's card state. */
export function callLeftoverStateOf(state: ExecutionCardState | null): CallLeftover['state'] {
  switch (state) {
    case null:
      return 'none';
    case 'applied':
    case 'task_done':
      return 'done';
    case 'to_approve':
    case 'applying':
    case 'waiting_admin':
    case 'sent_unconfirmed':
      return 'in_progress';
    default:
      return 'not_yet';
  }
}

export const callBoardViewSchema = z.object({
  board: callBoardSchema,
  /** One per module on the board now, measured against the baseline. Opening the board reads
   *  nothing: these are the modules as they were last read. */
  changes: z.array(callBoardChangeSchema).max(60),
  leftover: z.array(callLeftoverSchema).max(40),
  /** "4 actualizados · 1 leyendo · 1 no se pudo leer" since the last "Actualizar". */
  progress: z.object({
    updated: z.number().int().nonnegative(),
    reading: z.number().int().nonnegative(),
    failed: z.number().int().nonnegative(),
  }),
});
export type CallBoardView = z.infer<typeof callBoardViewSchema>;

export const callBoardsResponseSchema = z.object({
  boards: z.array(
    callBoardSchema.extend({
      moduleCount: z.number().int().nonnegative(),
    }),
  ).max(50),
});
export type CallBoardsResponse = z.infer<typeof callBoardsResponseSchema>;

export const callBoardResponseSchema = callBoardViewSchema;
export type CallBoardResponse = CallBoardView;

export const callBoardRefreshResponseSchema = callBoardViewSchema.extend({
  /** The modules read again (notes are never read again). */
  refreshed: z.array(uuid),
});
export type CallBoardRefreshResponse = z.infer<typeof callBoardRefreshResponseSchema>;

// ── The call's transcript, read-only ("Ver la transcripción") ───────────────────────────────

/** One line of the stored transcript: when it was said, who said it, and the words. */
export const callTranscriptLineSchema = z.object({
  atSeconds: z.number().nonnegative().nullable(),
  side: callSpeakerSideSchema.nullable(),
  /** The speaker's name when the call named one; null when only the side is known. */
  speaker: z.string().min(1).max(80).nullable(),
  text: z.string().max(20_000),
});
export type CallTranscriptLine = z.infer<typeof callTranscriptLineSchema>;

/**
 * `kept`: the transcript as stored. `gone`: the retention setting removed it (or it is past the
 * days the setting keeps); `retainDays` says how long transcripts are kept (null = no setting).
 */
export const callTranscriptResponseSchema = z.discriminatedUnion('state', [
  z.object({
    state: z.literal('kept'),
    title: z.string().min(1).max(200),
    startedAt: z.string(),
    retainDays: z.number().int().positive().nullable(),
    lines: z.array(callTranscriptLineSchema).max(5_000),
  }),
  z.object({
    state: z.literal('gone'),
    retainDays: z.number().int().positive().nullable(),
    /** When the words went, and why: the brand's retention or a person (absent when unknown). */
    at: z.string().optional(),
    reason: z.enum(['retention', 'person']).optional(),
  }),
]);
export type CallTranscriptResponse = z.infer<typeof callTranscriptResponseSchema>;

export const callLiveSettingsResponseSchema = z.object({ settings: callLiveSettingsSchema });
export type CallLiveSettingsResponse = z.infer<typeof callLiveSettingsResponseSchema>;

export const callLiveSettingsInputSchema = z.object({ ...brandBody, settings: callLiveSettingsSchema });
export type CallLiveSettingsInput = z.infer<typeof callLiveSettingsInputSchema>;

/**
 * A module's headline figure, the one "change since the last call" is measured on: the hero's
 * figure, a strip's first figure, a series' or breakdown's total, a gauge's figure. Null for the
 * rest (a list, a narrative…) and for anything not read.
 */
export function callBoardFigureOf(
  module: Pick<LiveModule, 'archetype' | 'envelope'>,
): LiveFigure | null {
  if (module.envelope.status !== 'ready' || !module.envelope.data) return null;
  const data = module.envelope.data as Record<string, unknown>;
  const figure = (value: unknown): LiveFigure | null => {
    const parsed = liveFigureSchema.safeParse(value);
    return parsed.success ? parsed.data : null;
  };
  switch (module.archetype) {
    case 'metric_hero':
    case 'gauge':
      return figure(data.figure);
    case 'kpi_strip':
      return Array.isArray(data.figures) ? figure(data.figures[0]) : null;
    case 'timeseries':
      return figure(data.summary);
    case 'breakdown':
      return figure(data.total);
    default:
      return null;
  }
}

const MONTH_WORDS = /\b(del mes|este mes|mes en curso|en el mes|this month|month to date|month so far|mtd)\b/i;

/** Whether a module counts the month so far: its title or its figure's label says so. */
export function callModuleCountsMonth(
  module: Pick<LiveModule, 'title'>,
  figure: Pick<LiveFigure, 'label' | 'note'> | null,
): boolean {
  return [module.title, figure?.label ?? '', figure?.note ?? ''].some((text) => MONTH_WORDS.test(text));
}

const monthOfDate = (iso: string | null | undefined): string | null =>
  iso && /^\d{4}-\d{2}/.test(iso) ? iso.slice(0, 7) : null;

/** The value a module holds now, for a board's baseline. */
export function callBoardValueOf(
  module: Pick<LiveModule, 'id' | 'type' | 'title' | 'archetype' | 'envelope'>,
  now: Date,
): CallBoardValue {
  const figure = callBoardFigureOf(module);
  const asOf = figure?.asOf ?? module.envelope.asOf ?? null;
  return {
    moduleId: module.id,
    type: module.type,
    title: module.title,
    status: module.envelope.status,
    figure,
    asOf,
    month: callModuleCountsMonth(module, figure)
      ? (monthOfDate(asOf) ?? now.toISOString().slice(0, 7))
      : null,
  };
}

/**
 * The month a "del mes" module reads now when it is not the month of the last call ("mes nuevo");
 * null when the module does not count the month or the month has not turned.
 */
export function callMonthOf(
  before: Pick<CallBoardValue, 'month'> | null,
  module: Pick<LiveModule, 'archetype' | 'envelope'>,
  now: Date,
): string | null {
  if (!before?.month) return null;
  const after = callBoardFigureOf(module);
  const month = monthOfDate(after?.asOf ?? module.envelope.asOf) ?? now.toISOString().slice(0, 7);
  return month !== before.month ? month : null;
}

const COST_WORDS = /\b(cost|costo|coste|cpa|cpc|cpm|cpl|cpr|precio por|por clase|per result|por resultado|cac)\b/i;

/**
 * Whether the figure going up is good, from the figure's own delta when it says so, else from its
 * words (a cost going down is good). Null when it is neither (a spend, a count of posts).
 */
export function callFigureUpIsGood(figure: LiveFigure): boolean | null {
  const delta = figure.delta;
  if (delta && typeof delta.good === 'boolean' && delta.direction !== 'flat')
    return delta.direction === 'up' ? delta.good : !delta.good;
  if (COST_WORDS.test(figure.label)) return false;
  if (figure.unit === 'currency') return null;
  return true;
}

/** "YYYY-MM" of the month before `month` ("2027-01" → "2026-12"). */
export function callPreviousMonth(month: string): string {
  const [year = 0, mon = 1] = month.split('-').map(Number);
  return mon === 1 ? `${year - 1}-12` : `${year}-${String(mon - 1).padStart(2, '0')}`;
}

/** A month's own dates ("2026-12" → 2026-12-01 … 2026-12-31). */
export function callMonthDates(month: string): { since: string; until: string } {
  const [year = 0, mon = 1] = month.split('-').map(Number);
  const last = new Date(Date.UTC(year, mon, 0)).getUTCDate();
  return { since: `${month}-01`, until: `${month}-${String(last).padStart(2, '0')}` };
}

const RECONNECT_WORDS = /^(volver a conectar|reconectar|reconecta|reconnect)\s+/i;

/**
 * The connection a failed read asks to reconnect ("Reconectar TikTok" → TikTok and where to do it),
 * from the read's own fix; null when the read did not say its connection expired.
 */
export function callReconnectOf(
  envelope: Pick<LiveEnvelope<unknown>, 'status' | 'fix'>,
): { platform: string; href: string } | null {
  if (envelope.status === 'ready' || envelope.status === 'pending' || !envelope.fix) return null;
  const { label, action } = envelope.fix;
  if (!RECONNECT_WORDS.test(label)) return null;
  const platform = label.replace(RECONNECT_WORDS, '').trim().slice(0, 40);
  if (!platform) return null;
  return { platform, href: action.startsWith('/') ? action.slice(0, 300) : '/settings/integrations' };
}

/**
 * What changed in a module since the last call: a percentage, "mes nuevo" when it counts the month
 * and the month turned (with how the previous month closed, when it was read), or why there is no
 * comparison. Never a figure the module did not read.
 */
export function callBoardChangeOf(
  before: CallBoardValue | null,
  module: Pick<LiveModule, 'id' | 'type' | 'title' | 'archetype' | 'envelope'>,
  now: Date,
  closes: readonly CallBoardMonthClose[] = [],
): CallBoardChange {
  const status = module.envelope.status;
  const after = callBoardFigureOf(module);
  const base = {
    moduleId: module.id,
    title: module.title,
    status,
    before: before?.figure ?? null,
    beforeAsOf: before?.asOf ?? null,
    after,
  };
  if (status === 'pending') return { ...base, after: null, change: { kind: 'reading' } };
  if (status !== 'ready' || !after || after.value === null) {
    const reason = module.envelope.reason?.slice(0, 500) ?? null;
    const reconnect = callReconnectOf(module.envelope);
    return {
      ...base,
      after: null,
      change: reconnect ? { kind: 'no_new_data', reason, reconnect } : { kind: 'no_new_data', reason },
    };
  }
  const month = callMonthOf(before, module, now);
  if (month) {
    const previous = callPreviousMonth(month);
    const closed = closes.find((c) => c.moduleId === module.id && c.month === previous) ?? null;
    return { ...base, change: { kind: 'new_month', month, closed } };
  }
  const was = before?.figure?.value;
  if (was === null || was === undefined || was === 0)
    return { ...base, change: { kind: 'no_baseline' } };
  const percent = Math.round(((after.value - was) / Math.abs(was)) * 1000) / 10;
  const upIsGood = callFigureUpIsGood(after);
  const good = percent === 0 || upIsGood === null ? null : percent > 0 === upIsGood;
  return { ...base, change: { kind: 'delta', percent, good } };
}
