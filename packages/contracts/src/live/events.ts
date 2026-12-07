// Continuum Live — marked events and local dates (V2: F12 events on the charts, F33 quincenas and
// local dates, F13 session replay reads the same rows).
//
// A LiveEvent is one dated thing that happened to a brand: a budget change, a creative launch, an
// alert that fired, an external date the brand cares about, a decision someone took, a receipt
// from the inbox. Rows live in `public.live_events` (20261204000000_live_v2_events.sql) and
// broadcast on the brand's `live:<brandId>` topic with `record._table = 'live_events'`.
//
// A LocalDate is a shared reference date per country (MX, CO, AR): quincenas, national holidays,
// commercial dates (Buen Fin, Hot Sale, Día de las Madres), seasons (regreso a clases). Rows live
// in `public.live_local_dates` (20261204000100_live_v2_local_dates.sql), readable by every signed-in
// user. A brand's own dates are LiveEvents of type `external_date`, not LocalDates.
//
// Both become chart marks through liveEventToMark / localDateToMark (archetypes.ts LiveEventMark).
// The event type enum (liveEventTypeSchema) lives in archetypes.ts, which the marks also use.

import { z } from 'zod';
import { type LiveEventMark, liveEventTypeSchema } from './archetypes';
import { type LiveLocale, liveLocalizedSchema } from './catalog';

/** Who or what recorded an event. */
export const liveEventSourceSchema = z.enum([
  'inbox',
  'optimizer',
  'watchman',
  'jaina',
  'organic',
  'mcp',
  'calendar',
  'platform',
  'user',
]);
export type LiveEventSource = z.infer<typeof liveEventSourceSchema>;

export const liveEventSchema = z.object({
  id: z.string().uuid(),
  brandId: z.string().uuid(),
  type: liveEventTypeSchema,
  /** ISO datetime (or date, YYYY-MM-DD, for an all-day event) it happened. */
  occurredAt: z.string().min(1),
  label: liveLocalizedSchema,
  /** What the event points at: `action:<uuid>`, `alert:<uuid>`, `ad:<platform id>`,
   *  `campaign:<platform id>`, `session:<id>`, `module:<uuid>`, `custom:<slug>` for a brand date. */
  ref: z.string().min(1).max(300),
  source: liveEventSourceSchema,
  note: z.string().max(2000).optional(),
  createdAt: z.string(),
});
export type LiveEvent = z.infer<typeof liveEventSchema>;

export const liveCountrySchema = z.enum(['MX', 'CO', 'AR']);
export type LiveCountry = z.infer<typeof liveCountrySchema>;

export const localDateKindSchema = z.enum([
  'quincena',
  'holiday',
  'commercial',
  'season',
  'custom',
]);
export type LocalDateKind = z.infer<typeof localDateKindSchema>;

export const localDateSchema = z.object({
  id: z.string().uuid(),
  country: liveCountrySchema,
  /** YYYY-MM-DD. */
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  kind: localDateKindSchema,
  label: liveLocalizedSchema,
});
export type LocalDate = z.infer<typeof localDateSchema>;

// --- rows ------------------------------------------------------------------------------------

export const liveEventRowSchema = z.object({
  id: z.string(),
  brand_id: z.string(),
  type: z.string(),
  occurred_at: z.string(),
  label_es: z.string(),
  label_en: z.string(),
  ref: z.string(),
  source: z.string(),
  note: z.string().nullable(),
  created_at: z.string(),
});
export type LiveEventRow = z.infer<typeof liveEventRowSchema>;

export const localDateRowSchema = z.object({
  id: z.string(),
  country: z.string(),
  date: z.string(),
  kind: z.string(),
  label_es: z.string(),
  label_en: z.string(),
});
export type LocalDateRow = z.infer<typeof localDateRowSchema>;

type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

export function liveEventFromRow(raw: unknown): Parsed<LiveEvent> {
  const row = liveEventRowSchema.safeParse(raw);
  if (!row.success) return { ok: false, error: row.error.message };
  const r = row.data;
  const parsed = liveEventSchema.safeParse({
    id: r.id,
    brandId: r.brand_id,
    type: r.type,
    occurredAt: r.occurred_at,
    label: { es: r.label_es, en: r.label_en },
    ref: r.ref,
    source: r.source,
    ...(r.note ? { note: r.note } : {}),
    createdAt: r.created_at,
  });
  return parsed.success
    ? { ok: true, value: parsed.data }
    : { ok: false, error: parsed.error.message };
}

/** The columns a store writes for an event (id and created_at default in the database). */
export function liveEventToRow(event: Omit<LiveEvent, 'id' | 'createdAt'> & { id?: string }) {
  return {
    ...(event.id ? { id: event.id } : {}),
    brand_id: event.brandId,
    type: event.type,
    occurred_at: event.occurredAt,
    label_es: event.label.es,
    label_en: event.label.en,
    ref: event.ref,
    source: event.source,
    note: event.note ?? null,
  };
}

export function localDateFromRow(raw: unknown): Parsed<LocalDate> {
  const row = localDateRowSchema.safeParse(raw);
  if (!row.success) return { ok: false, error: row.error.message };
  const r = row.data;
  const parsed = localDateSchema.safeParse({
    id: r.id,
    country: r.country,
    date: r.date,
    kind: r.kind,
    label: { es: r.label_es, en: r.label_en },
  });
  return parsed.success
    ? { ok: true, value: parsed.data }
    : { ok: false, error: parsed.error.message };
}

// --- marks -----------------------------------------------------------------------------------

const SOURCE_WORDS: Record<LiveEventSource, { es: string; en: string }> = {
  inbox: { es: 'Bandeja', en: 'Inbox' },
  optimizer: { es: 'Optimizer', en: 'Optimizer' },
  watchman: { es: 'Watchman', en: 'Watchman' },
  jaina: { es: 'Jaina', en: 'Jaina' },
  organic: { es: 'Agente orgánico', en: 'Organic agent' },
  mcp: { es: 'Claude (MCP)', en: 'Claude (MCP)' },
  calendar: { es: 'Calendario', en: 'Calendar' },
  platform: { es: 'Plataforma', en: 'Platform' },
  user: { es: 'Equipo', en: 'Team' },
};

/** A brand event as a chart mark, in the reader's language. */
export function liveEventToMark(event: LiveEvent, locale: LiveLocale): LiveEventMark {
  return {
    date: event.occurredAt,
    type: event.type,
    label: event.label[locale],
    ref: `event:${event.id}`,
    source: SOURCE_WORDS[event.source][locale],
  };
}

/** A country date as a chart mark ("Calendario MX"). */
export function localDateToMark(date: LocalDate, locale: LiveLocale): LiveEventMark {
  return {
    date: date.date,
    type: 'external_date',
    label: date.label[locale],
    ref: `date:${date.id}`,
    source: `${SOURCE_WORDS.calendar[locale]} ${date.country}`,
  };
}

// --- HTTP ------------------------------------------------------------------------------------

const brandIdSchema = z.string().uuid();
const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** GET LIVE_HTTP_PATHS.events ?brandId=&from=&to=&country= */
export const liveEventsQuerySchema = z.object({
  brandId: brandIdSchema,
  from: isoDateSchema,
  to: isoDateSchema,
  /** The brand's market; local dates are included for it. Omit for the brand's own events only. */
  country: liveCountrySchema.optional(),
});
export type LiveEventsQuery = z.infer<typeof liveEventsQuerySchema>;

export const liveEventsResponseSchema = z.object({
  events: z.array(liveEventSchema),
  localDates: z.array(localDateSchema),
});
export type LiveEventsResponse = z.infer<typeof liveEventsResponseSchema>;

/** POST LIVE_HTTP_PATHS.events — a person marks a decision or a brand date. Flat (agent-safe). */
export const liveEventCreateRequestSchema = z.object({
  brandId: brandIdSchema,
  type: z.enum(['decision', 'external_date']),
  occurredAt: z.string().min(1),
  labelEs: z.string().trim().min(1).max(200),
  labelEn: z.string().trim().min(1).max(200),
  ref: z.string().min(1).max(300).optional(),
  note: z.string().max(2000).optional(),
});
export type LiveEventCreateRequest = z.infer<typeof liveEventCreateRequestSchema>;

export const liveEventResponseSchema = z.object({ event: liveEventSchema });
export type LiveEventResponse = z.infer<typeof liveEventResponseSchema>;

/** GET LIVE_HTTP_PATHS.localDates ?country=&from=&to= (no brand: a shared reference table). */
export const liveLocalDatesQuerySchema = z.object({
  country: liveCountrySchema,
  from: isoDateSchema,
  to: isoDateSchema,
});
export type LiveLocalDatesQuery = z.infer<typeof liveLocalDatesQuerySchema>;

export const liveLocalDatesResponseSchema = z.object({ localDates: z.array(localDateSchema) });
export type LiveLocalDatesResponse = z.infer<typeof liveLocalDatesResponseSchema>;
