// Continuum Live — the ops that change a canvas (A2UI-shaped).
//
//   place   ≈ createSurface/updateComponents — add a module, or replace one with the same id
//   update  ≈ updateDataModel — patch a module in place (envelope, title, reason, size, zone)
//   remove  ≈ deleteSurface — the module leaves the canvas (state `removed`)
//   pin / lock — hold a module where it is / freeze its envelope
//   move    — the module takes another place in the canvas order (`position`, 0 is the headline)
//   refresh — re-run the module's spec and replace its envelope in place
//
// Two shapes:
//   liveOpEnvelopeSchema — what the Backend service and the HTTP route accept (nested, typed).
//   liveToolOpInputSchema — what an LLM tool takes: one flat object, no unions, string params, so
//     Gemini and the MCP can carry it. `liveOpFromToolInput` lifts it into a LiveOp.

import { z } from 'zod';
import { type LiveSwitchableRange, liveSizeSchema } from './catalog';
import { liveEnvelopeSchema } from './envelope';
import {
  liveModuleSpecSchema,
  liveModuleStateSchema,
  liveOriginSchema,
  liveParamsSchema,
  liveSessionRefSchema,
  liveZoneSchema,
} from './module';

export const liveOpKindSchema = z.enum([
  'place',
  'update',
  'remove',
  'pin',
  'lock',
  'move',
  'refresh',
]);
export type LiveOpKind = z.infer<typeof liveOpKindSchema>;

/** A module to place. The Backend fills archetype from the catalog, and id/zone/turn/seq. */
export const liveModuleDraftSchema = z.object({
  /** Stable id: placing with an existing id transforms that module in place. */
  id: z.string().uuid().optional(),
  type: z.string().min(1),
  title: z.string().min(1).optional(),
  reason: z.string().optional(),
  params: liveParamsSchema.optional(),
  spec: liveModuleSpecSchema.optional(),
  /** When the producer already holds the read (a tool just ran), the envelope it produced. */
  envelope: liveEnvelopeSchema.optional(),
  zone: liveZoneSchema.optional(),
  size: liveSizeSchema.optional(),
  pinned: z.boolean().optional(),
  locked: z.boolean().optional(),
});
export type LiveModuleDraft = z.infer<typeof liveModuleDraftSchema>;

export const liveModulePatchSchema = z.object({
  title: z.string().min(1).optional(),
  reason: z.string().optional(),
  params: liveParamsSchema.optional(),
  spec: liveModuleSpecSchema.optional(),
  envelope: liveEnvelopeSchema.optional(),
  zone: liveZoneSchema.optional(),
  size: liveSizeSchema.optional(),
  pinned: z.boolean().optional(),
  locked: z.boolean().optional(),
  state: liveModuleStateSchema.optional(),
});
export type LiveModulePatch = z.infer<typeof liveModulePatchSchema>;

export const liveOpSchema = z
  .object({
    op: liveOpKindSchema,
    /** Required for every op but `place`. */
    moduleId: z.string().uuid().optional(),
    /** Required for `place`. */
    module: liveModuleDraftSchema.optional(),
    /** For `update`; for `pin`/`lock` the Backend reads `patch.pinned` / `patch.locked` (default true). */
    patch: liveModulePatchSchema.optional(),
    /** Required for `move`: the place it takes in the canvas order, from 0; past the end is last. */
    position: z.number().int().min(0).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.op === 'place' && !value.module) {
      ctx.addIssue({ code: 'custom', message: 'place needs module', path: ['module'] });
    }
    if (value.op !== 'place' && !value.moduleId) {
      ctx.addIssue({ code: 'custom', message: `${value.op} needs moduleId`, path: ['moduleId'] });
    }
    if (value.op === 'move' && value.position === undefined) {
      ctx.addIssue({ code: 'custom', message: 'move needs position', path: ['position'] });
    }
  });
export type LiveOp = z.infer<typeof liveOpSchema>;

/**
 * The person switches a module's window: an `update` whose `patch.params` holds only `range`. A
 * patch of window keys only is merged over the module's params (its subject stays); any other
 * `patch.params` replaces them. The Backend re-reads the module for the new window in place (same
 * id) and stores the read; as the person's op (origin `user`) it is not an agent turn and does not
 * mark the module as touched by the latest turn. Only types whose catalog entry takes `range`
 * (liveEntrySwitchesWindow) qualify, and only LIVE_SWITCHABLE_RANGES: anything else is a 400.
 */
export function liveWindowSwitchOp(moduleId: string, range: LiveSwitchableRange): LiveOp {
  return { op: 'update', moduleId, patch: { params: { range } } };
}

/** Calendar months a person can switch a module to (owner decision 2026-12-11), on entries whose
 *  read takes explicit `since`/`until`: the month so far (to yesterday) and the whole last month. */
export const LIVE_MONTH_WINDOWS = ['this_month', 'last_month'] as const;
export type LiveMonthWindow = (typeof LIVE_MONTH_WINDOWS)[number];

/** Whether an entry's read takes explicit calendar days, so it can read a month. */
export function liveEntryReadsMonths(entry: { params: readonly string[] }): boolean {
  return entry.params.includes('since') && entry.params.includes('until');
}

const isoDay = (date: Date): string => date.toISOString().slice(0, 10);

/**
 * The days a month window covers on `today` (an ISO date, the reader's calendar day): this month
 * runs from its first day to yesterday, so it is null on the first of the month; last month is
 * the whole previous month.
 */
export function liveMonthDates(
  window: LiveMonthWindow,
  today: string,
): { since: string; until: string } | null {
  const [year, month, day] = today.split('-').map(Number);
  if (!year || !month || !day) return null;
  if (window === 'this_month') {
    if (day === 1) return null;
    return {
      since: isoDay(new Date(Date.UTC(year, month - 1, 1))),
      until: isoDay(new Date(Date.UTC(year, month - 1, day - 1))),
    };
  }
  return {
    since: isoDay(new Date(Date.UTC(year, month - 2, 1))),
    until: isoDay(new Date(Date.UTC(year, month - 1, 0))),
  };
}

/** The person's op that re-reads a module over a calendar month. */
export function liveMonthSwitchOp(
  moduleId: string,
  dates: { since: string; until: string },
): LiveOp {
  return { op: 'update', moduleId, patch: { params: { since: dates.since, until: dates.until } } };
}

export const LIVE_OP_VERSION = '1' as const;

export const liveOpEnvelopeSchema = z.object({
  version: z.literal(LIVE_OP_VERSION),
  brandId: z.string().uuid(),
  /** Omitted = the brand's Now canvas. */
  canvasId: z.string().uuid().optional(),
  ops: z.array(liveOpSchema).min(1).max(20),
  origin: liveOriginSchema,
  sessionRef: liveSessionRefSchema.optional(),
});
export type LiveOpEnvelope = z.infer<typeof liveOpEnvelopeSchema>;

/**
 * The flat, union-free input an LLM tool takes to change the canvas. One op per call; `params`
 * values are strings. Safe as a Gemini function declaration and as an MCP input schema.
 */
export const liveToolOpInputSchema = z.object({
  op: liveOpKindSchema,
  /** Required for every op but `place`. */
  moduleId: z.string().optional(),
  /** Catalog type, required for `place`. */
  type: z.string().optional(),
  title: z.string().optional(),
  /** Why the module belongs on the canvas, citing the figure or the turn. */
  reason: z.string().optional(),
  params: z.record(z.string(), z.string()).optional(),
  size: liveSizeSchema.optional(),
  /** For `pin` / `lock`: false un-pins / un-locks. Defaults to true. */
  value: z.boolean().optional(),
  /** For `move`: the place in the canvas order, from 0 (the headline). */
  position: z.number().int().min(0).optional(),
});
export type LiveToolOpInput = z.infer<typeof liveToolOpInputSchema>;

/** Lifts a flat tool input into a typed op, or says what is missing. */
export function liveOpFromToolInput(
  input: LiveToolOpInput,
): { ok: true; op: LiveOp } | { ok: false; error: string } {
  const flag = input.value ?? true;
  switch (input.op) {
    case 'place': {
      if (!input.type) return { ok: false, error: 'place needs type' };
      const module: LiveModuleDraft = { type: input.type };
      if (input.moduleId) module.id = input.moduleId;
      if (input.title) module.title = input.title;
      if (input.reason) module.reason = input.reason;
      if (input.params) module.params = input.params;
      if (input.size) module.size = input.size;
      const parsed = liveOpSchema.safeParse({ op: 'place', module });
      return parsed.success
        ? { ok: true, op: parsed.data }
        : { ok: false, error: parsed.error.message };
    }
    case 'update': {
      const patch: LiveModulePatch = {};
      if (input.title) patch.title = input.title;
      if (input.reason) patch.reason = input.reason;
      if (input.params) patch.params = input.params;
      if (input.size) patch.size = input.size;
      const parsed = liveOpSchema.safeParse({ op: 'update', moduleId: input.moduleId, patch });
      return parsed.success
        ? { ok: true, op: parsed.data }
        : { ok: false, error: parsed.error.message };
    }
    case 'pin':
    case 'lock': {
      const patch: LiveModulePatch = input.op === 'pin' ? { pinned: flag } : { locked: flag };
      const parsed = liveOpSchema.safeParse({ op: input.op, moduleId: input.moduleId, patch });
      return parsed.success
        ? { ok: true, op: parsed.data }
        : { ok: false, error: parsed.error.message };
    }
    case 'move': {
      const parsed = liveOpSchema.safeParse({
        op: 'move',
        moduleId: input.moduleId,
        position: input.position,
      });
      return parsed.success
        ? { ok: true, op: parsed.data }
        : { ok: false, error: parsed.error.message };
    }
    case 'remove':
    case 'refresh': {
      const parsed = liveOpSchema.safeParse({ op: input.op, moduleId: input.moduleId });
      return parsed.success
        ? { ok: true, op: parsed.data }
        : { ok: false, error: parsed.error.message };
    }
  }
}
