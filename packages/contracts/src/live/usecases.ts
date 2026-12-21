// Continuum Live — use-case panels (owner request, 2026-12-15): four ready canvases a person opens
// or makes from the panel picker, beside the starters (Pagos, Orgánico, Creativos).
//
//   promo    Lanzar una promo               what angle, creative and room the brand has to launch
//   weekly   Reporte semanal                the last 7 days of every linked platform
//   fatigue  Fatiga creativa                which creatives wear out, and a new one through Ejecutar
//   cost     Bajar el costo por resultado   where each result gets expensive, and where it is cheap
//
// The Backend builds each one on demand (App/live/usecases): catalog modules only, only those of
// platforms the brand linked, only those whose read came back with data. A panel is the brand's
// (no maker, the whole account sees it, locked like a starter). Asking again opens the one made
// (or brings it back from the Archivo): it is never made twice while it exists.
//
// "Fatiga creativa" offers, for a creative whose fatigue a module flagged, a draft in Ejecutar: a
// Forge step (or a person's task while the brand has no Forge template) and a review task.
// Byte-identical in both contracts copies.

import { z } from 'zod';
import { liveCanvasSchema } from './canvas';
import { liveLocalizedSchema } from './catalog';
import { executionSchema } from './executions';
import { liveModuleSchema } from './module';

export const LIVE_USECASE_KEYS = ['promo', 'weekly', 'fatigue', 'cost'] as const;
export const liveUseCaseKeySchema = z.enum(LIVE_USECASE_KEYS);
export type LiveUseCaseKey = z.infer<typeof liveUseCaseKeySchema>;

/**
 * The panel's name: the Backend names the canvas in the reader's language (es / en); pt-BR is
 * kept so a panel named in it is still recognised.
 */
export const LIVE_USECASE_TITLES: Readonly<
  Record<LiveUseCaseKey, { es: string; en: string; 'pt-BR': string }>
> = {
  promo: { es: 'Lanzar una promo', en: 'Launch a promo', 'pt-BR': 'Lançar uma promo' },
  weekly: { es: 'Reporte semanal', en: 'Weekly report', 'pt-BR': 'Relatório semanal' },
  fatigue: { es: 'Fatiga creativa', en: 'Creative fatigue', 'pt-BR': 'Fadiga criativa' },
  cost: {
    es: 'Bajar el costo por resultado',
    en: 'Lower cost per result',
    'pt-BR': 'Baixar o custo por resultado',
  },
};

/** A name folded for comparison: no accents, lower case, words split by one space. */
export function liveUseCaseFold(name: string): string {
  return name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .join(' ');
}

const BY_TITLE: ReadonlyMap<string, LiveUseCaseKey> = new Map(
  LIVE_USECASE_KEYS.flatMap((key) =>
    Object.values(LIVE_USECASE_TITLES[key]).map((title) => [liveUseCaseFold(title), key] as const),
  ),
);

/** The use case a name is, in any language, whatever its length; null for any other name. */
export function liveUseCaseOfName(name: string): LiveUseCaseKey | null {
  return BY_TITLE.get(liveUseCaseFold(name)) ?? null;
}

/** The use case a canvas is: a saved, maker-less canvas under a use case's name. */
export function liveUseCaseOf(canvas: {
  name: string;
  kind: string;
  createdBy: string | null;
}): LiveUseCaseKey | null {
  if (canvas.kind !== 'saved' || canvas.createdBy !== null) return null;
  return liveUseCaseOfName(canvas.name);
}

/** At most this many modules on a use-case panel: enough to answer, not a report. */
export const LIVE_USECASE_MODULES_MAX = 6;

/** The alert modules whose warning names a creative (or the set it runs in) that wears out. */
export const LIVE_FATIGUE_SIGNAL_TYPES = [
  'paid-fatigue-watch',
  'paid-creative-decay',
  'paid-frequency-saturation',
] as const;

// ── HTTP ─────────────────────────────────────────────────────────────────────────────────────

export const LIVE_USECASE_HTTP_PATHS = {
  /** GET ?brandId= → LiveUseCasesResponse: each panel, whether it exists and whether it can be made. */
  list: '/api/live/usecases',
  /** POST LiveUseCaseOpenRequest → LiveUseCaseOpenResponse: opens the panel, making it if needed. */
  open: '/api/live/usecases/:key/open',
  /** GET ?brandId=&canvasId= → LiveFatigueSignalsResponse: the creatives the panel flags. */
  fatigueSignals: '/api/live/usecase-fatigue/signals',
  /** POST LiveFatigueProposeRequest → LiveFatigueProposeResponse: a draft in Ejecutar. */
  fatiguePropose: '/api/live/usecase-fatigue/propose',
} as const;
export type LiveUseCaseHttpPathName = keyof typeof LIVE_USECASE_HTTP_PATHS;

export function liveUseCaseHttpPath(name: LiveUseCaseHttpPathName, key?: LiveUseCaseKey): string {
  const path: string = LIVE_USECASE_HTTP_PATHS[name];
  return key === undefined ? path : path.replace(':key', encodeURIComponent(key));
}

export const liveUseCaseStatusSchema = z.object({
  key: liveUseCaseKeySchema,
  /** The panel already made for the brand (in the rail or in the Archivo); null when none. */
  canvasId: z.string().uuid().nullable(),
  archived: z.boolean(),
  /** False when the brand links none of the platforms the panel reads. */
  available: z.boolean(),
  /** Why it cannot be made, when it cannot. */
  reason: liveLocalizedSchema.nullable(),
});
export type LiveUseCaseStatus = z.infer<typeof liveUseCaseStatusSchema>;

export const liveUseCasesResponseSchema = z.object({
  usecases: z.array(liveUseCaseStatusSchema),
});
export type LiveUseCasesResponse = z.infer<typeof liveUseCasesResponseSchema>;

export const liveUseCaseOpenRequestSchema = z.object({ brandId: z.string().uuid() });
export type LiveUseCaseOpenRequest = z.infer<typeof liveUseCaseOpenRequestSchema>;

export const liveUseCaseOpenResponseSchema = z.object({
  key: liveUseCaseKeySchema,
  canvas: liveCanvasSchema,
  modules: z.array(liveModuleSchema),
  /** Made by this request (false: it already existed). */
  created: z.boolean(),
  /** Brought back from the Archivo by this request. */
  restored: z.boolean(),
});
export type LiveUseCaseOpenResponse = z.infer<typeof liveUseCaseOpenResponseSchema>;

export const liveFatigueSignalSchema = z.object({
  /** The module that flagged it. */
  moduleId: z.string().min(1),
  type: z.string().min(1),
  /** The creative, ad set or campaign named by the module; its headline when it names none. */
  name: z.string().min(1),
  entityId: z.string().nullable(),
  level: z.string().nullable(),
  headline: z.string().min(1),
  severity: z.enum(['warning', 'critical']),
});
export type LiveFatigueSignal = z.infer<typeof liveFatigueSignalSchema>;

export const liveFatigueSignalsResponseSchema = z.object({
  signals: z.array(liveFatigueSignalSchema),
});
export type LiveFatigueSignalsResponse = z.infer<typeof liveFatigueSignalsResponseSchema>;

export const liveFatigueProposeRequestSchema = z.object({
  brandId: z.string().uuid(),
  canvasId: z.string().uuid(),
  moduleId: z.string().min(1),
  idempotencyKey: z.string().trim().min(8).max(120).optional(),
});
export type LiveFatigueProposeRequest = z.infer<typeof liveFatigueProposeRequestSchema>;

/** How the new creative is made: a Forge proposal, or a person's task (no template, or it failed). */
export const LIVE_FATIGUE_FORGE_STATES = ['template', 'no_template', 'failed'] as const;

export const liveFatigueProposeResponseSchema = z.object({
  execution: executionSchema,
  forge: z.enum(LIVE_FATIGUE_FORGE_STATES),
});
export type LiveFatigueProposeResponse = z.infer<typeof liveFatigueProposeResponseSchema>;
