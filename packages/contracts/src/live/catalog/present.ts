// Continuum Live — present and deliver a canvas (V2, lane S: F39). Byte-identical in both
// contracts copies.
//
// "Los Canvases fijados se convierten en una narrativa para la reunión, y cualquier Canvas se puede
// compartir como link de solo lectura. El modo presentación muestra un Module por pantalla con su
// frase de lectura. … Un Canvas fijado se puede convertir en el reporte periódico por email."
//
//   presentation  one module per screen, in the canvas's order, each with its reading sentence
//                 (client-copy.ts); the client level leaves out what the client view hides.
//   pulse         the canvas's own periodic email (Backend App/live/pulse, table
//                 live_canvas_pulses), set from a fixed (saved and locked) canvas by an operator or
//                 above: at each send the Backend freezes the canvas's CLIENT view into a snapshot
//                 and emails its reading sentences with the snapshot link. One pulse per canvas.
//   snapshot      share.ts (V0) — this file adds only the paths V0 did not name.

import { z } from 'zod';
import { automationRecipientsSchema } from '../../automations/automation';
import type { LiveCanvas } from '../canvas';
import type { LiveLocale } from '../catalog';
import type { LiveModule } from '../module';
import type { LiveExplainLevel } from '../visibility';
import { liveClientVisible, liveExplainModule, liveIsClientSafe } from './client-copy';
import { liveCompareLinkOf } from './compare';

/** Lane S paths LIVE_HTTP_PATHS does not carry. `:id` is filled by `liveShareHttpPath`. */
export const LIVE_SHARE_HTTP_PATHS = {
  /** POST LiveCompareRequest → LiveCompareResponse. `:id` is the module to copy. */
  compare: '/api/live/modules/:id/compare',
  /** GET ?brandId= / PUT LiveCanvasPulseRequest / DELETE ?brandId= → LiveCanvasPulseResponse.
   *  `:id` is the fixed canvas. */
  canvasPulse: '/api/live/canvases/:id/pulse',
} as const;
export type LiveShareHttpPathName = keyof typeof LIVE_SHARE_HTTP_PATHS;

export function liveShareHttpPath(name: LiveShareHttpPathName, id?: string): string {
  const path: string = LIVE_SHARE_HTTP_PATHS[name];
  return id === undefined ? path : path.replace(':id', encodeURIComponent(id));
}

// --- pulse from a canvas -------------------------------------------------------------------------

export const liveCanvasPulseCadenceSchema = z.enum(['weekly', 'biweekly', 'monthly']);
export type LiveCanvasPulseCadence = z.infer<typeof liveCanvasPulseCadenceSchema>;

type PulseDays = {
  cadence: LiveCanvasPulseCadence;
  dayOfWeek: number | null;
  dayOfMonth: number | null;
};
/** Weekly and biweekly go out on a weekday; monthly on a day of the month (1–28). */
const pulseHasItsDay = (value: PulseDays): boolean =>
  value.cadence === 'monthly'
    ? value.dayOfMonth !== null && value.dayOfWeek === null
    : value.dayOfWeek !== null && value.dayOfMonth === null;
const pulseDayRefinement = {
  message: 'weekly and biweekly pulses need dayOfWeek; monthly pulses need dayOfMonth',
  path: ['cadence'],
};

const pulseWhen = {
  cadence: liveCanvasPulseCadenceSchema,
  dayOfWeek: z.number().int().min(0).max(6).nullable(),
  dayOfMonth: z.number().int().min(1).max(28).nullable(),
  hour: z.number().int().min(0).max(23),
  timezone: z.string().min(1).max(64),
  /** Brand members (their address is read at send time) and typed addresses. */
  recipients: automationRecipientsSchema,
};

/** PUT a fixed canvas's pulse (operator or above). */
export const liveCanvasPulseRequestSchema = z
  .object({ brandId: z.string().min(1), ...pulseWhen })
  .strict()
  .refine(pulseHasItsDay, pulseDayRefinement);
export type LiveCanvasPulseRequest = z.infer<typeof liveCanvasPulseRequestSchema>;

/** A canvas's pulse as the Backend holds it. */
export const liveCanvasPulseScheduleSchema = z
  .object({
    brandId: z.string().min(1),
    canvasId: z.string().uuid(),
    ...pulseWhen,
    /** A pulse always freezes the client view. */
    visibility: z.literal('client'),
    enabled: z.boolean(),
    nextRunAt: z.string(),
    lastRunAt: z.string().nullable(),
    /** Why the last due send went out without an email (null when it went). */
    lastError: z.string().nullable(),
    updatedAt: z.string(),
  })
  .refine(pulseHasItsDay, pulseDayRefinement);
export type LiveCanvasPulseSchedule = z.infer<typeof liveCanvasPulseScheduleSchema>;

export const liveCanvasPulseResponseSchema = z.object({
  canvasId: z.string().uuid(),
  /** The canvas's pulse (null = none, or cancelled). */
  schedule: liveCanvasPulseScheduleSchema.nullable(),
  /** Whether the person may change it (operator or above — the sharing role). */
  canManageSchedule: z.boolean(),
});
export type LiveCanvasPulseResponse = z.infer<typeof liveCanvasPulseResponseSchema>;

/** A canvas is fixed when it is a saved canvas that is locked (it no longer moves with context). */
export const liveCanvasIsFixed = (canvas: Pick<LiveCanvas, 'kind' | 'locked'>): boolean =>
  canvas.kind === 'saved' && canvas.locked;

// --- presentation --------------------------------------------------------------------------------

export type LivePresentationSlide = {
  /** The module as it is drawn at this level (client wording, technical figures out). */
  module: LiveModule;
  title: string;
  /** The reading sentence under the title. */
  reading: string;
  /** The module this one is compared against, when it is the copy side of a pair. */
  comparesWith: string | null;
};

/**
 * The canvas as a meeting narrative: one slide per module in the canvas's order. At the client
 * level only what the client view shows (client-marked, client-safe, not technical, ready) is a
 * slide; at the expert level every live module is, its honest state included.
 */
export function livePresentationSlides(
  modules: readonly LiveModule[],
  options: { level: LiveExplainLevel; locale: LiveLocale; order?: readonly string[] },
): LivePresentationSlide[] {
  const alive = modules.filter((module) => module.state !== 'removed');
  const rank = new Map((options.order ?? []).map((id, index) => [id, index]));
  const ordered = [...alive].sort(
    (a, b) =>
      (rank.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (rank.get(b.id) ?? Number.MAX_SAFE_INTEGER),
  );
  const pool =
    options.level === 'client'
      ? liveClientVisible(ordered).filter((module) => module.envelope.status === 'ready')
      : ordered;
  return pool.flatMap((source) => {
    const explained = liveExplainModule(source, options.level, options.locale);
    if (options.level === 'client' && (explained.technical || !liveIsClientSafe(source))) return [];
    return [
      {
        module: explained.module,
        title: explained.module.title,
        reading: explained.module.reason,
        comparesWith: liveCompareLinkOf(source)?.with ?? null,
      },
    ];
  });
}
