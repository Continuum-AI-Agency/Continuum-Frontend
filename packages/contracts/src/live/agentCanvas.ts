// Continuum Live — Jaina and the canvas a person is looking at.
//
// A question asked from the Live chat says which canvas is on screen (`jainaLiveContextSchema`, on
// the Jaina chat request). Jaina's answer lands there, and it may change that canvas
// (`manage_canvas`: remove, move, pin, refresh, read other days). What it changed, what it refused
// and why come back as ONE receipt per turn (`liveCanvasReceiptSchema`), which the chat draws with
// one Undo. The receipt carries no figures and no envelopes: the page already holds both.
//
// Byte-identical in both contracts copies.

import { z } from 'zod';
import { liveLocaleSchema } from './catalog';

/** Where a Live chat question was asked from. */
export const jainaLiveContextSchema = z.object({
  /** The canvas on screen; null is the brand's Now. */
  canvasId: z.string().uuid().nullable(),
  /** The module the person pointed at, when they did. */
  selectedModuleId: z.string().uuid().optional(),
  /**
   * The language the page's chrome is read in (the reader's EN·ES toggle). It never decides the
   * language of canvas text: Jaina's modules, titles and reasons are written in the brand's
   * content_language for every reader, and the chat answers in the question's language (owner
   * rule 2026-12-16 / 2026-12-25; backend shared/language/resolve.ts). English when absent.
   */
  locale: liveLocaleSchema.optional(),
  /**
   * The old chat task this question asks Jaina to propose again (Ejecutar's «Proponer de nuevo»):
   * the plan she files names it, and closes it once applied.
   */
  reproposes: z.string().uuid().optional(),
});
export type JainaLiveContext = z.infer<typeof jainaLiveContextSchema>;

export const liveCanvasActionSchema = z.enum([
  'remove',
  'move',
  'pin',
  'unpin',
  'refresh',
  'change',
]);
export type LiveCanvasAction = z.infer<typeof liveCanvasActionSchema>;

export const liveCanvasRefusalSchema = z.enum([
  /** The whole canvas is locked. */
  'canvas_locked',
  /** The module is locked. */
  'module_locked',
  /** No such module on the canvas any more. */
  'module_gone',
  /** The module cannot read what was asked (its windows, its inputs). */
  'not_supported',
  /** It already was as asked. */
  'nothing_to_change',
  /** The write failed. */
  'failed',
]);
export type LiveCanvasRefusal = z.infer<typeof liveCanvasRefusalSchema>;

export const liveCanvasChangeSchema = z.object({
  action: liveCanvasActionSchema,
  moduleId: z.string().uuid(),
  title: z.string(),
});
export type LiveCanvasChange = z.infer<typeof liveCanvasChangeSchema>;

export const liveCanvasReceiptSchema = z.object({
  canvasId: z.string().uuid(),
  changed: z.array(liveCanvasChangeSchema),
  refused: z.array(
    z.object({
      action: liveCanvasActionSchema,
      moduleId: z.string().uuid().nullable(),
      title: z.string().nullable(),
      why: liveCanvasRefusalSchema,
    }),
  ),
});
export type LiveCanvasReceipt = z.infer<typeof liveCanvasReceiptSchema>;

/** The `state.delta` source the receipt travels under, and then the `data-jaina-live-canvas` part. */
export const JAINA_LIVE_CANVAS_DELTA_SOURCE = 'live_canvas';
