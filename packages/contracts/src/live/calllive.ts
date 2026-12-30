// Continuum Live V3 — lane calllive: F38 Live durante la llamada. HTTP shapes and payloads for this lane (owned by the lane).
//
// "Live escucha y va armando los Modules mientras el cliente pregunta, para mostrarlos en pantalla
// compartida sin decir 'te lo mando después'."
//
// A call in progress is a STREAM. The browser sends the call's words in chunks: each finished
// phrase of its own speech recognition (the call's tab as the client, the microphone as the agency,
// v1 "Live escucha la llamada" 2026-12-28), or text pasted as the call goes. The Backend appends
// each chunk to the call's transcript (public.live_calls, the V2 table, `status = pending` while the
// call runs) and reads the new phrase against the last ~90 s of the call, the board and the
// catalog: at most one grey CARD per phrase (callcards.ts), within CALL_LIVE_PLACE_BUDGET_MS of the
// phrase. Nothing changes on the board or on any platform until a person approves a card. At close
// the V2 post-call review reads the whole call once; requests that got no card are handed back
// (`requests`) for the person to turn into Ejecutar tasks, and the call is then `extracted`.
//
// Stream rows live in public.live_call_streams (20261205000500_live_call_streams.sql).

import { z } from 'zod';
import {
  callCardSchema,
  callRequestSchema,
  callSpeakerSideSchema,
} from './callcards';
import { liveCallSchema } from './calls';

/** A card is on the board this long after its phrase ended, at most (the owner's 6 s, 2026-12-20). */
export const CALL_LIVE_PLACE_BUDGET_MS = 6_000;
/** One chunk's text, at most (a few sentences of speech or a pasted stretch of the call). */
export const CALL_LIVE_CHUNK_MAX = 20_000;
/** The whole call's transcript, at most (the live_calls column's own bound). */
export const CALL_LIVE_TRANSCRIPT_MAX = 400_000;
/** Questions placed per call, at most (the V2 extraction's own bound). */
export const CALL_LIVE_QUESTIONS_MAX = 30;

export const CALL_LIVE_PATHS = {
  /** POST start a stream · GET the brand's streams still live. */
  streams: '/api/live/calllive',
  /** GET one stream. */
  stream: '/api/live/calllive/:id',
  /** POST one chunk of the call's words. */
  chunks: '/api/live/calllive/:id/chunks',
  /** POST end the call: the V2 post-call review runs and closes the stream. */
  close: '/api/live/calllive/:id/close',
} as const;
export type CallLivePathName = keyof typeof CALL_LIVE_PATHS;

export function callLivePath(name: CallLivePathName, id?: string): string {
  const path: string = CALL_LIVE_PATHS[name];
  return id === undefined ? path : path.replace(':id', encodeURIComponent(id));
}

export const callLiveStatusSchema = z.enum(['live', 'closed']);
export type CallLiveStatus = z.infer<typeof callLiveStatusSchema>;

/** How a chunk was captured: the browser's speech recognition (one final result) or pasted text. */
export const callLiveViaSchema = z.enum(['speech', 'paste']);
export type CallLiveVia = z.infer<typeof callLiveViaSchema>;

/** A question heard on the call and the module placed for it. */
export const callLiveQuestionSchema = z.object({
  /** Its index in the call's extraction (`call-question` reads it by this index). */
  index: z.number().int().nonnegative(),
  text: z.string().min(1).max(500),
  /** The transcript's own words, [spanStart, spanEnd) of the stored plain text. Empty once the
   *  call's words were purged. */
  quote: z.string(),
  spanStart: z.number().int().nonnegative(),
  spanEnd: z.number().int().positive(),
  speaker: z.string().optional(),
  /** Seconds into the call. */
  atSeconds: z.number().nonnegative().optional(),
  /** The catalog type placed: a read that answers it, or `call-question`. */
  type: z.string().min(1),
  moduleId: z.string().nullable(),
  /** The chunk it arrived in (1-based). */
  chunkSeq: z.number().int().positive(),
  /** Chunk received → module placed, on the server. */
  placedMs: z.number().nonnegative(),
});
export type CallLiveQuestion = z.infer<typeof callLiveQuestionSchema>;

export const liveCallStreamSchema = z.object({
  id: z.string().uuid(),
  brandId: z.string().uuid(),
  title: z.string().min(1).max(200),
  status: callLiveStatusSchema,
  /** The canvas the questions are placed on (the one to share on screen). */
  canvasId: z.string().min(1),
  /** The V2 call row (public.live_calls) once the first words arrive. */
  callId: z.string().uuid().nullable(),
  /** Who started the call and shares its tab ("Ana comparte"); null on rows that predate it. */
  createdBy: z.string().uuid().nullable().default(null),
  /** Chunks taken so far; the next chunk is `chunks + 1`. */
  chunks: z.number().int().nonnegative(),
  transcriptChars: z.number().int().nonnegative(),
  /** How much of the transcript the extraction has read (the rest waits for its sentence to end). */
  settledChars: z.number().int().nonnegative(),
  questions: z.array(callLiveQuestionSchema).max(CALL_LIVE_QUESTIONS_MAX),
  startedAt: z.string(),
  closedAt: z.string().nullable(),
});
export type LiveCallStream = z.infer<typeof liveCallStreamSchema>;

// --- requests ----------------------------------------------------------------------------------

export const callLiveStartInputSchema = z.object({
  brandId: z.string().uuid(),
  title: z.string().trim().min(1).max(200),
  locale: z.enum(['es', 'en']).optional(),
  /** The board the cards go to: the one open, or one kept from an earlier call (read again on
   *  start). Absent = a new board "En vivo · <title>". */
  canvasId: z.string().uuid().optional(),
});
export type CallLiveStartInput = z.infer<typeof callLiveStartInputSchema>;

export const callLiveChunkInputSchema = z.object({
  brandId: z.string().uuid(),
  /** 1-based; a chunk already taken is answered again without being appended twice. */
  seq: z.number().int().positive(),
  text: z.string().trim().min(1).max(CALL_LIVE_CHUNK_MAX),
  via: callLiveViaSchema,
  locale: z.enum(['es', 'en']).optional(),
  /** Who said it: the call's tab is the client, the microphone the agency. */
  side: callSpeakerSideSchema.optional(),
});
export type CallLiveChunkInput = z.infer<typeof callLiveChunkInputSchema>;

export const callLiveCloseInputSchema = z.object({
  brandId: z.string().uuid(),
  locale: z.enum(['es', 'en']).optional(),
});
export type CallLiveCloseInput = z.infer<typeof callLiveCloseInputSchema>;

// --- responses ---------------------------------------------------------------------------------

export const callLiveStreamResponseSchema = z.object({ stream: liveCallStreamSchema });
export type CallLiveStreamResponse = z.infer<typeof callLiveStreamResponseSchema>;

export const callLiveStreamsResponseSchema = z.object({ streams: z.array(liveCallStreamSchema) });
export type CallLiveStreamsResponse = z.infer<typeof callLiveStreamsResponseSchema>;

export const callLiveChunkResponseSchema = z.object({
  stream: liveCallStreamSchema,
  /** The questions this chunk placed (none for a chunk already taken). */
  placed: z.array(callLiveQuestionSchema),
  /** True when this seq had already been taken: nothing was appended. */
  replayed: z.boolean(),
  /** True when the call reached CALL_LIVE_QUESTIONS_MAX: later questions wait for the review. */
  capped: z.boolean(),
  /** The grey cards this chunk proposed (at most one per phrase); nothing applied yet. */
  cards: z.array(callCardSchema).max(5).default([]),
  timings: z.object({
    totalMs: z.number().nonnegative(),
    /** How long reading the phrase for a card took (the fast path or the model). */
    detectMs: z.number().nonnegative().optional(),
  }),
});
export type CallLiveChunkResponse = z.infer<typeof callLiveChunkResponseSchema>;

export const callLiveCloseResponseSchema = z.object({
  stream: liveCallStreamSchema,
  /** The reviewed call (V2 CallReview shows it); null when no words ever arrived. */
  call: liveCallSchema.nullable(),
  /** What the close filed by itself: nothing in the inbox (requests become Ejecutar tasks only when
   *  a person confirms them), and no event (decisions are note cards a person approved). */
  filed: z.object({
    actions: z.number().int().nonnegative(),
    events: z.number().int().nonnegative(),
  }),
  /** Who read the requests and decisions: the content model, or the transcript's own sentences. */
  by: z.enum(['model', 'rules']).nullable(),
  /** Every card of the call, for the summary (callSummaryOf). */
  cards: z.array(callCardSchema).max(200).default([]),
  /** Requests that got no card: each becomes an Ejecutar task once a person confirms it. */
  requests: z.array(callRequestSchema).max(30).default([]),
});
export type CallLiveCloseResponse = z.infer<typeof callLiveCloseResponseSchema>;

// --- rows --------------------------------------------------------------------------------------

export const liveCallStreamRowSchema = z.object({
  id: z.string(),
  brand_id: z.string(),
  title: z.string(),
  status: z.string(),
  canvas_id: z.string(),
  call_id: z.string().nullable(),
  created_by: z.string().nullable().optional(),
  chunks: z.number(),
  transcript_chars: z.number(),
  settled_chars: z.number(),
  questions: z.unknown(),
  started_at: z.string(),
  closed_at: z.string().nullable(),
});
export type LiveCallStreamRow = z.infer<typeof liveCallStreamRowSchema>;

export function liveCallStreamFromRow(
  raw: unknown,
): { ok: true; value: LiveCallStream } | { ok: false; error: string } {
  const row = liveCallStreamRowSchema.safeParse(raw);
  if (!row.success) return { ok: false, error: row.error.message };
  const r = row.data;
  const parsed = liveCallStreamSchema.safeParse({
    id: r.id,
    brandId: r.brand_id,
    title: r.title,
    status: r.status,
    canvasId: r.canvas_id,
    callId: r.call_id,
    createdBy: r.created_by ?? null,
    chunks: r.chunks,
    transcriptChars: r.transcript_chars,
    settledChars: r.settled_chars,
    questions: r.questions ?? [],
    startedAt: r.started_at,
    closedAt: r.closed_at,
  });
  return parsed.success
    ? { ok: true, value: parsed.data }
    : { ok: false, error: parsed.error.message };
}
