// Shapes the retired automation builder leaves to live surfaces: the schedule shape
// Watchman tasks canonicalize, the recipients of an emailed Continuum Report, and the
// brand-member feed the report's recipient picker reads.
// Boundary shapes are camelCase; the API layer maps the snake_case rows.

import { z } from 'zod';

// 24h wall-clock time in the automation's timezone, e.g. "09:30".
const automationTimeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'expected HH:MM (24h)');

// IANA timezone name. Shape-validated here; existence is enforced server-side
// against Intl.supportedValuesOf('timeZone').
const timezoneSchema = z.string().min(1).max(64);

// User-facing schedule. Presets cover the common cases; `cron` is the advanced
// escape hatch. `dayOfWeek` follows cron convention (0 = Sunday .. 6 = Saturday).
// `dayOfMonth` is capped at 28 so monthly schedules never skip short months.
// The backend canonicalizes every variant to a cron expression + timezone and
// owns next-run computation; this object round-trips for the builder UI.
export const automationScheduleSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('daily'),
      time: automationTimeSchema,
      timezone: timezoneSchema,
    })
    .strict(),
  z
    .object({
      kind: z.literal('weekly'),
      dayOfWeek: z.number().int().min(0).max(6),
      time: automationTimeSchema,
      timezone: timezoneSchema,
    })
    .strict(),
  z
    .object({
      kind: z.literal('monthly'),
      dayOfMonth: z.number().int().min(1).max(28),
      time: automationTimeSchema,
      timezone: timezoneSchema,
    })
    .strict(),
  z
    .object({
      kind: z.literal('cron'),
      expr: z.string().min(1).max(120),
      timezone: timezoneSchema,
    })
    .strict(),
]);
export type AutomationSchedule = z.infer<typeof automationScheduleSchema>;

// Who receives the emailed report. Members are referenced by user id and
// resolved to their current email at send time (removed members stop
// receiving); external stakeholders are stored as raw addresses.
export const automationRecipientsSchema = z
  .object({
    memberUserIds: z.array(z.string().min(1)).max(50).default([]),
    externalEmails: z.array(z.string().email().max(254)).max(20).default([]),
  })
  .strict();

// Member picker feed for the recipients field: brand members the caller may
// send a report to.
export const recipientCandidateSchema = z
  .object({
    userId: z.string().min(1),
    email: z.string().min(1),
    role: z.string().min(1),
  })
  .strict();
export type RecipientCandidate = z.infer<typeof recipientCandidateSchema>;

export const listRecipientCandidatesResponseSchema = z
  .object({
    candidates: z.array(recipientCandidateSchema),
  })
  .strict();
export type ListRecipientCandidatesResponse = z.infer<typeof listRecipientCandidatesResponseSchema>;
