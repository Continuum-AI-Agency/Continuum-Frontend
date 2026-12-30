// Continuum Live — «Llamadas» in the brand's Library: the library of a brand's call transcripts
// (owner approval 2026-12-29; design: handoffs 2026-12-28-w53/transcripciones.md).
//
// A section of the Library that reads the call tables (20261229120000_live_call_library.sql), never
// a kind of Library file: the Library does not tell the client apart, the call tables do (RLS, the
// Backend and the Frontend all refuse the client). Screens:
//   L1 the list           GET  CALL_LIBRARY_PATHS.library   → CallLibraryResponse
//   L2 search             GET  CALL_LIBRARY_PATHS.search    → CallSearchResponse
//   L3/L5 one call        GET  CALL_LIBRARY_PATHS.page      → CallPageResponse (kept | gone)
//   .txt                  GET  CALL_LIBRARY_PATHS.transcriptTxt (text/plain; kept only)
//   delete                DELETE CALL_LIBRARY_PATHS.call ?scope=words|all → CallDeleteResponse
//   L4 retention          GET|PUT CALL_LIBRARY_PATHS.retention → CallRetentionResponse
// Changing the retention or deleting a call is the brand's owner or admin; the agency's operators
// and viewers read. The client role reads nothing here.
//
// When a call's words expire only the words go: the transcript and every quoted phrase. The title,
// date, length, who took part, the decisions and requests (with who and the minute), the tasks and
// the kept board stay. A brand may choose that everything expires instead.

import { z } from 'zod';
import { callCardStatusSchema, callSpeakerSideSchema } from './callcards';
import { liveCallFormatSchema, liveCallSourceSchema, liveCallStatusSchema } from './calls';
import { EXECUTION_CARD_STATES } from './executions';

const uuid = z.string().uuid();

// ── Retention ────────────────────────────────────────────────────────────────────────────────

/** Days a brand keeps a call's words: 2 weeks, 3 months, 1 year; null = until someone deletes them. */
export const CALL_WORDS_RETAIN_DAYS = [14, 90, 365] as const;
export const callWordsRetainDaysSchema = z
  .union([z.literal(14), z.literal(90), z.literal(365)])
  .nullable();
export type CallWordsRetainDays = z.infer<typeof callWordsRetainDaysSchema>;

/** What goes when the words expire: only the words, or the whole call. */
export const callExpireScopeSchema = z.enum(['words', 'all']);
export type CallExpireScope = z.infer<typeof callExpireScopeSchema>;

export const callRetentionSchema = z.object({
  retainDays: callWordsRetainDaysSchema,
  scope: callExpireScopeSchema,
  /** Who changed it last and when; null while the brand keeps the default. */
  updatedAt: z.string().nullable(),
  updatedByName: z.string().max(120).nullable(),
});
export type CallRetention = z.infer<typeof callRetentionSchema>;

/** Every brand without a setting: 3 months, only the words (owner, 2026-12-29). */
export const CALL_RETENTION_DEFAULT: CallRetention = {
  retainDays: 90,
  scope: 'words',
  updatedAt: null,
  updatedByName: null,
};

export const callRetentionInputSchema = z.object({
  brandId: uuid,
  retainDays: callWordsRetainDaysSchema,
  scope: callExpireScopeSchema,
});
export type CallRetentionInput = z.infer<typeof callRetentionInputSchema>;

export const callRetentionResponseSchema = z.object({
  retention: callRetentionSchema,
  /** The caller may change it (the brand's owner or admin). */
  canChange: z.boolean(),
});
export type CallRetentionResponse = z.infer<typeof callRetentionResponseSchema>;

/** «3 meses» / «3 months»; null days → «hasta que alguien la borre». */
export function callRetentionLabel(days: CallWordsRetainDays, lang: 'es' | 'en'): string {
  const es = lang === 'es';
  switch (days) {
    case 14:
      return es ? '2 semanas' : '2 weeks';
    case 90:
      return es ? '3 meses' : '3 months';
    case 365:
      return es ? '1 año' : '1 year';
    default:
      return es ? 'hasta que alguien la borre' : 'until someone deletes it';
  }
}

/** The brand roles that change the retention or delete a call. */
export function callLibraryRoleMayChange(role: string | null | undefined): boolean {
  return role === 'owner' || role === 'admin';
}

const DAY_MS = 86_400_000;

/** The nightly job runs at 10:20 UTC (04:20 in Mexico City, which keeps no daylight saving time). */
export function callRetentionNextRun(now: Date): Date {
  const run = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 10, 20));
  return run.getTime() > now.getTime() ? run : new Date(run.getTime() + DAY_MS);
}

/** The day a call's words go (its day plus the days kept); null when they are kept until deleted. */
export function callWordsUntil(occurredAt: string, retainDays: CallWordsRetainDays): string | null {
  if (retainDays === null) return null;
  const at = Date.parse(occurredAt);
  if (!Number.isFinite(at)) return null;
  return new Date(at + retainDays * DAY_MS).toISOString();
}

/**
 * The calls whose words (or, with `all`, the whole call) the next nightly run would take under a
 * retention: what L4 lists before saving. Same rule as live_purge_call_words: counted from the day
 * of the call, finished calls only.
 */
export function callsDueNextRun<T extends Pick<CallLibraryRow, 'occurredAt' | 'words' | 'status'>>(
  calls: readonly T[],
  retention: Pick<CallRetention, 'retainDays' | 'scope'>,
  now: Date,
): T[] {
  if (retention.retainDays === null) return [];
  const cutoff = callRetentionNextRun(now).getTime() - retention.retainDays * DAY_MS;
  return calls.filter(
    (call) =>
      call.status !== 'pending' &&
      (retention.scope === 'all' || call.words.state === 'kept') &&
      Date.parse(call.occurredAt) < cutoff,
  );
}

// ── A call in the list (L1) ──────────────────────────────────────────────────────────────────

/** Someone on the call: a name said on it or the person who listened, and their side. Never an email. */
export const callParticipantSchema = z.object({
  name: z.string().min(1).max(80),
  side: callSpeakerSideSchema.nullable(),
});
export type CallParticipant = z.infer<typeof callParticipantSchema>;

/** Whether the call still has its words: until when, or when and why they went. */
export const callWordsSchema = z.discriminatedUnion('state', [
  z.object({
    state: z.literal('kept'),
    /** The day the words go; null when the brand keeps them until someone deletes them. */
    until: z.string().nullable(),
  }),
  z.object({
    state: z.literal('gone'),
    at: z.string(),
    reason: z.enum(['retention', 'person']),
    /** Who deleted them, when a person did. */
    byName: z.string().max(120).nullable(),
  }),
]);
export type CallWords = z.infer<typeof callWordsSchema>;

export const callLibraryRowSchema = z.object({
  id: uuid,
  title: z.string().min(1).max(200),
  source: liveCallSourceSchema,
  format: liveCallFormatSchema,
  status: liveCallStatusSchema,
  occurredAt: z.string(),
  /** When it ended (a call heard in Live: when it closed); null when not known. */
  endedAt: z.string().nullable(),
  /** From start to close, or the last cue time; null when the text had no minutes. */
  durationSeconds: z.number().int().nonnegative().nullable(),
  participants: z.array(callParticipantSchema).max(20),
  counts: z.object({
    decisions: z.number().int().nonnegative(),
    requests: z.number().int().nonnegative(),
    tasks: z.number().int().nonnegative(),
    tasksDone: z.number().int().nonnegative(),
  }),
  /** The board kept from the call, when one was. */
  board: z.object({ canvasId: uuid, name: z.string().min(1).max(120) }).nullable(),
  words: callWordsSchema,
});
export type CallLibraryRow = z.infer<typeof callLibraryRowSchema>;

export const callLibraryResponseSchema = z.object({
  calls: z.array(callLibraryRowSchema).max(500),
  retention: callRetentionSchema,
  /** The caller may change the retention and delete calls (owner or admin). */
  canChange: z.boolean(),
});
export type CallLibraryResponse = z.infer<typeof callLibraryResponseSchema>;

/** The list's filter by origin (L1). */
export const CALL_LIBRARY_ORIGINS = ['all', 'listen', 'file', 'granola'] as const;
export type CallLibraryOrigin = (typeof CALL_LIBRARY_ORIGINS)[number];
export function callLibraryOriginOf(source: CallLibraryRow['source']): Exclude<CallLibraryOrigin, 'all'> {
  if (source === 'listen') return 'listen';
  if (source === 'granola') return 'granola';
  return 'file';
}

// ── Search (L2) ──────────────────────────────────────────────────────────────────────────────

export const CALL_SEARCH_MIN = 3;
export const CALL_SEARCH_MAX = 80;

export const callSearchQuerySchema = z.object({
  brandId: uuid,
  q: z.string().trim().min(CALL_SEARCH_MIN).max(CALL_SEARCH_MAX),
  /** «Solo lo que dijo el cliente» · «Solo decisiones». */
  only: z.enum(['client', 'decisions']).optional(),
  /** ISO date: only calls from then on. */
  since: z.string().optional(),
  locale: z.enum(['es', 'en']).optional(),
});
export type CallSearchQuery = z.infer<typeof callSearchQuerySchema>;

/** [start, end) of a found word in the text as shown (marked yellow). */
export const callTextMarkSchema = z.object({
  start: z.number().int().nonnegative(),
  end: z.number().int().positive(),
});
export type CallTextMark = z.infer<typeof callTextMarkSchema>;

/** A thing left by a call, with its state in Ejecutar (`none`: nobody took it to Ejecutar). */
export const callItemStateSchema = z.enum(['done', 'in_progress', 'not_yet', 'none']);
export type CallItemState = z.infer<typeof callItemStateSchema>;

export const callSearchLineSchema = z.object({
  idx: z.number().int().nonnegative(),
  atSeconds: z.number().int().nonnegative().nullable(),
  side: callSpeakerSideSchema.nullable(),
  speaker: z.string().max(80).nullable(),
  text: z.string().min(1).max(20_000),
  marks: z.array(callTextMarkSchema).max(20),
});
export type CallSearchLine = z.infer<typeof callSearchLineSchema>;

export const callSearchDecisionSchema = z.object({
  index: z.number().int().nonnegative(),
  text: z.string().min(1).max(500),
  owner: z.string().max(80).nullable(),
  side: callSpeakerSideSchema.nullable(),
  atSeconds: z.number().int().nonnegative().nullable(),
  state: callItemStateSchema,
  executionState: z.enum(EXECUTION_CARD_STATES).nullable(),
  marks: z.array(callTextMarkSchema).max(20),
});
export type CallSearchDecision = z.infer<typeof callSearchDecisionSchema>;

export const callSearchGroupSchema = z.object({
  call: callLibraryRowSchema.pick({
    id: true,
    title: true,
    source: true,
    format: true,
    occurredAt: true,
    durationSeconds: true,
    words: true,
  }),
  lines: z.array(callSearchLineSchema).max(50),
  decisions: z.array(callSearchDecisionSchema).max(50),
});
export type CallSearchGroup = z.infer<typeof callSearchGroupSchema>;

export const callSearchResponseSchema = z.object({
  q: z.string(),
  groups: z.array(callSearchGroupSchema).max(50),
  counts: z.object({
    lines: z.number().int().nonnegative(),
    linesCalls: z.number().int().nonnegative(),
    decisions: z.number().int().nonnegative(),
    decisionsCalls: z.number().int().nonnegative(),
  }),
});
export type CallSearchResponse = z.infer<typeof callSearchResponseSchema>;

// ── One call (L3 kept, L5 gone) ──────────────────────────────────────────────────────────────

/** What a line gave: a decision, a request turned into a task, a change on an ad platform. */
export const callLineMarkSchema = z.enum(['decision', 'request', 'platform']);
export type CallLineMark = z.infer<typeof callLineMarkSchema>;

export const callPageLineSchema = z.object({
  idx: z.number().int().nonnegative(),
  atSeconds: z.number().int().nonnegative().nullable(),
  side: callSpeakerSideSchema.nullable(),
  speaker: z.string().max(80).nullable(),
  text: z.string().min(1).max(20_000),
  mark: callLineMarkSchema.nullable(),
});
export type CallPageLine = z.infer<typeof callPageLineSchema>;

/** A decision, a change on a platform or a task, with who, the minute and its line (when kept). */
export const callPageItemSchema = z.object({
  title: z.string().min(1).max(500),
  /** Who said it or owns it, and their side. */
  who: z.string().max(120).nullable(),
  side: callSpeakerSideSchema.nullable(),
  atSeconds: z.number().int().nonnegative().nullable(),
  /** The line it stands on, while the words are kept. */
  lineIdx: z.number().int().nonnegative().nullable(),
  /** The exact phrase, while the words are kept. */
  quote: z.string().max(500).nullable(),
  state: callItemStateSchema,
  executionId: uuid.nullable(),
  executionState: z.enum(EXECUTION_CARD_STATES).nullable(),
  /** A platform change's card status (Aplicado en Meta · No se aplicó). */
  cardStatus: callCardStatusSchema.nullable(),
  /** The platform a platform change is on («Cambios en Meta»); null for every other item. */
  platform: z.enum(['meta', 'google']).nullable(),
  /** A task's day (ISO date). */
  dueAt: z.string().nullable(),
});
export type CallPageItem = z.infer<typeof callPageItemSchema>;

export const callPageResponseSchema = z.object({
  call: callLibraryRowSchema.extend({
    language: z.enum(['es', 'en']).nullable(),
    /** Who listened (a call heard in Live) or who pasted / uploaded it. */
    byName: z.string().max(120).nullable(),
  }),
  retention: callRetentionSchema,
  /** The caller may delete it (owner or admin). */
  canDelete: z.boolean(),
  /** The transcript line by line while the words are kept; empty once they are gone. */
  lines: z.array(callPageLineSchema).max(5_000),
  decisions: z.array(callPageItemSchema).max(30),
  platform: z.array(callPageItemSchema).max(30),
  tasks: z.array(callPageItemSchema).max(30),
  board: z
    .object({
      canvasId: uuid,
      name: z.string().min(1).max(120),
      modules: z.number().int().nonnegative(),
      notes: z.number().int().nonnegative(),
    })
    .nullable(),
});
export type CallPageResponse = z.infer<typeof callPageResponseSchema>;

// ── Delete (owner or admin) ──────────────────────────────────────────────────────────────────

export const callDeleteQuerySchema = z.object({
  brandId: uuid,
  scope: callExpireScopeSchema,
  locale: z.enum(['es', 'en']).optional(),
});
export type CallDeleteQuery = z.infer<typeof callDeleteQuerySchema>;

export const callDeleteResponseSchema = z.object({
  scope: callExpireScopeSchema,
  /** The call as it stays (words gone), or null when it went whole. */
  call: callLibraryRowSchema.nullable(),
});
export type CallDeleteResponse = z.infer<typeof callDeleteResponseSchema>;

// ── Paths ────────────────────────────────────────────────────────────────────────────────────

export const CALL_LIBRARY_PATHS = {
  /** GET ?brandId= → CallLibraryResponse. */
  library: '/api/live/calls/library',
  /** GET CallSearchQuery → CallSearchResponse. */
  search: '/api/live/calls/search',
  /** GET|PUT ?brandId= / CallRetentionInput → CallRetentionResponse. */
  retention: '/api/live/calls/retention',
  /** GET ?brandId= → CallPageResponse. */
  page: '/api/live/calls/:id/page',
  /** GET ?brandId= → text/plain, one line per phrase: «[mm:ss] Name (side): words». */
  transcriptTxt: '/api/live/calls/:id/transcript.txt',
  /** DELETE CallDeleteQuery → CallDeleteResponse. */
  call: '/api/live/calls/:id',
} as const;
export type CallLibraryPathName = keyof typeof CALL_LIBRARY_PATHS;

export function callLibraryPath(name: CallLibraryPathName, id?: string): string {
  const path: string = CALL_LIBRARY_PATHS[name];
  return id === undefined ? path : path.replace(':id', encodeURIComponent(id));
}

/** The Library section's own link: `/library?section=calls&call=<id>&at=<seconds>`. */
export function callLibraryHref(callId?: string, atSeconds?: number | null): string {
  const params = new URLSearchParams({ section: 'calls' });
  if (callId) params.set('call', callId);
  if (callId && typeof atSeconds === 'number') params.set('at', String(Math.floor(atSeconds)));
  return `/library?${params.toString()}`;
}

/** The .txt file: «[mm:ss] Name (side): words», one line per phrase. */
export function callTranscriptTxt(
  title: string,
  lines: readonly Pick<CallPageLine, 'atSeconds' | 'side' | 'speaker' | 'text'>[],
  lang: 'es' | 'en',
): string {
  const sideWord = (side: CallPageLine['side']) =>
    side === null ? null : lang === 'es' ? (side === 'client' ? 'cliente' : 'agencia') : side;
  const clock = (seconds: number) => {
    const whole = Math.max(0, Math.floor(seconds));
    const h = Math.floor(whole / 3600);
    const m = String(Math.floor((whole % 3600) / 60)).padStart(2, '0');
    const s = String(whole % 60).padStart(2, '0');
    return h > 0 ? `${h}:${m}:${s}` : `${m}:${s}`;
  };
  const body = lines.map((line) => {
    const who = [line.speaker, sideWord(line.side)].filter(Boolean);
    const label = who.length === 2 ? `${who[0]} (${who[1]})` : (who[0] ?? null);
    const at = line.atSeconds === null ? '' : `[${clock(line.atSeconds)}] `;
    return `${at}${label ? `${label}: ` : ''}${line.text}`;
  });
  return `${title}\n\n${body.join('\n')}\n`;
}
