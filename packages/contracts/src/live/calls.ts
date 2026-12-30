// Continuum Live — a session from a call (V2, F38, post-call only; live-in-call is V3).
//
// A person pastes or uploads a transcript (txt, vtt, srt, or a .docx's text). The Backend (lane A)
// extracts what the client asked, what they requested and what was decided, each item tied to the
// exact span of the transcript it came from, and opens a Live session from it. Rows live in
// `public.live_calls` (20261204000400_live_v2_calls.sql) and broadcast on `live:<brandId>` with
// `record._table = 'live_calls'`, so the extraction appears when it lands.
//
// CallExtraction is what a model fills: flat, union-free (Gemini-safe). Every item's span must be
// grounded — `quote` is exactly `text.slice(start, end)` of the stored plain text — and
// callSpanIsGrounded is the check both sides run, so nothing is shown that the call did not say.

import { z } from 'zod';

// The Granola call picker's contracts ride with the calls (they become calls).
export * from './granola';

/** `listen` = heard in Live (V3); stored as `paste` before 2026-12-29. */
export const liveCallSourceSchema = z.enum(['paste', 'upload', 'granola', 'listen']);
export type LiveCallSource = z.infer<typeof liveCallSourceSchema>;

export const liveCallFormatSchema = z.enum(['txt', 'vtt', 'srt', 'docx']);
export type LiveCallFormat = z.infer<typeof liveCallFormatSchema>;

/** POST LIVE_HTTP_PATHS.calls. `text` is the transcript as pasted or as the file's text. */
export const callTranscriptInputSchema = z.object({
  brandId: z.string().uuid(),
  source: liveCallSourceSchema,
  format: liveCallFormatSchema,
  text: z.string().trim().min(1).max(400_000),
  title: z.string().trim().min(1).max(200),
  /** ISO datetime (or date) the call took place. */
  occurredAt: z.string().min(1),
  /** The person who pastes or uploads it confirms the people on the call know it is transcribed and
   *  kept (owner decision 2026-12-29). The web asks for it; it is stored as `consented_at`. Required
   *  for a paste, an upload and anything posted to LIVE_HTTP_PATHS.calls: the Backend refuses one
   *  without it (400 `consent_required`, in the reader's language). A Granola import and a call heard
   *  in Live (its own notice) do not ask. */
  consent: z.boolean().optional(),
});
export type CallTranscriptInput = z.infer<typeof callTranscriptInputSchema>;

/** Where an item came from in the stored plain text (character offsets, end exclusive). */
export const callTranscriptSpanSchema = z.object({
  start: z.number().int().nonnegative(),
  end: z.number().int().positive(),
  /** The transcript's own words at [start, end). Empty once the call's words were purged (its
   *  retention, or a person): the item keeps its text, who and the minute, never the phrase. */
  quote: z.string(),
  speaker: z.string().optional(),
  /** Seconds into the call, when the transcript had cue times (vtt/srt). */
  atSeconds: z.number().nonnegative().optional(),
});
export type CallTranscriptSpan = z.infer<typeof callTranscriptSpanSchema>;

export const callExtractionItemSchema = z.object({
  /** The item in one sentence, in the call's language. */
  text: z.string().min(1).max(500),
  /** Who said it or who owns it, when the transcript names them. */
  owner: z.string().optional(),
  span: callTranscriptSpanSchema,
});
export type CallExtractionItem = z.infer<typeof callExtractionItemSchema>;

export const callExtractionSchema = z.object({
  /** What the client asked. */
  questions: z.array(callExtractionItemSchema).max(30),
  /** What the client asked the agency to do. */
  requests: z.array(callExtractionItemSchema).max(30),
  /** What was agreed. */
  decisions: z.array(callExtractionItemSchema).max(30),
  summary: z.string().max(1200).optional(),
});
export type CallExtraction = z.infer<typeof callExtractionSchema>;

export const liveCallStatusSchema = z.enum(['pending', 'extracted', 'failed']);
export type LiveCallStatus = z.infer<typeof liveCallStatusSchema>;

export const liveCallSchema = z.object({
  id: z.string().uuid(),
  brandId: z.string().uuid(),
  title: z.string().min(1),
  source: liveCallSourceSchema,
  format: liveCallFormatSchema,
  occurredAt: z.string(),
  status: liveCallStatusSchema,
  extraction: callExtractionSchema.optional(),
  error: z.string().optional(),
  /** The Live session opened from the call, once there is one. */
  sessionId: z.string().optional(),
  createdBy: z.string().uuid().nullable(),
  createdAt: z.string(),
});
export type LiveCall = z.infer<typeof liveCallSchema>;

// --- rows ------------------------------------------------------------------------------------

export const liveCallRowSchema = z.object({
  id: z.string(),
  brand_id: z.string(),
  title: z.string(),
  source: z.string(),
  format: z.string(),
  occurred_at: z.string(),
  status: z.string(),
  extraction: z.unknown().nullable(),
  error: z.string().nullable(),
  session_id: z.string().nullable(),
  created_by: z.string().nullable(),
  created_at: z.string(),
});
export type LiveCallRow = z.infer<typeof liveCallRowSchema>;

export function liveCallFromRow(
  raw: unknown,
): { ok: true; value: LiveCall } | { ok: false; error: string } {
  const row = liveCallRowSchema.safeParse(raw);
  if (!row.success) return { ok: false, error: row.error.message };
  const r = row.data;
  const parsed = liveCallSchema.safeParse({
    id: r.id,
    brandId: r.brand_id,
    title: r.title,
    source: r.source,
    format: r.format,
    occurredAt: r.occurred_at,
    status: r.status,
    ...(r.extraction ? { extraction: r.extraction } : {}),
    ...(r.error ? { error: r.error } : {}),
    ...(r.session_id ? { sessionId: r.session_id } : {}),
    createdBy: r.created_by,
    createdAt: r.created_at,
  });
  return parsed.success
    ? { ok: true, value: parsed.data }
    : { ok: false, error: parsed.error.message };
}

// --- HTTP ------------------------------------------------------------------------------------

export const liveCallResponseSchema = z.object({ call: liveCallSchema });
export type LiveCallResponse = z.infer<typeof liveCallResponseSchema>;

/** GET LIVE_HTTP_PATHS.calls ?brandId= */
export const liveCallsResponseSchema = z.object({ calls: z.array(liveCallSchema) });
export type LiveCallsResponse = z.infer<typeof liveCallsResponseSchema>;

// --- text --------------------------------------------------------------------------------------

const CUE_TIME = /^(\d{1,2}:)?\d{1,2}:\d{2}[.,]\d{3}\s+-->\s+(\d{1,2}:)?\d{1,2}:\d{2}[.,]\d{3}/;

/** The transcript as plain text: a vtt/srt loses its header, cue numbers and cue times; txt and
 *  docx text keep their words. Spans index THIS text. */
export function callPlainText(text: string, format: LiveCallFormat): string {
  const normalized = text.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  if (format === 'txt' || format === 'docx') return normalized.trim();
  const kept: string[] = [];
  for (const line of normalized.split('\n')) {
    const trimmed = line.trim();
    if (trimmed === '' || trimmed === 'WEBVTT' || /^NOTE\b/.test(trimmed)) continue;
    if (/^\d+$/.test(trimmed) || CUE_TIME.test(trimmed)) continue;
    kept.push(trimmed.replace(/<[^>]+>/g, ''));
  }
  return kept.join('\n');
}

/** True when the span quotes the plain text exactly where it says. */
export function callSpanIsGrounded(plainText: string, span: CallTranscriptSpan): boolean {
  return (
    span.end > span.start &&
    span.end <= plainText.length &&
    plainText.slice(span.start, span.end) === span.quote
  );
}
