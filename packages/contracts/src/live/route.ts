// Continuum Live — Sessions (F01): one chat box that routes. The request the composer sends before a
// turn, and the routing decision it gets back: which agent answers (paid → Jaina, organic → the
// Organic agent), how sure the router is, and why — in both languages. When the router cannot tell
// and there is no previous agent to continue with, it answers `ask` with the two choices.
// Byte-identical in both contracts copies.

import { z } from 'zod';
import { liveSelectionSchema } from './ask';
import { type LiveLocalized, liveLocaleSchema, liveLocalizedSchema } from './catalog';

// A creative attached to a turn (the competitor wall, the brand's own ads) rides with it.
export * from './reference';

export const LIVE_ROUTE_PATH = '/api/live/route';

/** The two agents the one chat box routes between. */
export const liveRoutedAgentSchema = z.enum(['jaina', 'organic']);
export type LiveRoutedAgent = z.infer<typeof liveRoutedAgentSchema>;

export const liveRouteRequestSchema = z.object({
  brandId: z.string().uuid(),
  text: z.string().trim().min(1).max(4000),
  /** The part of a module the person pointed at (F05), when the question came from one. */
  selection: liveSelectionSchema.optional(),
  /** The agent that answered the previous turn of this Live session. */
  lastAgent: liveRoutedAgentSchema.optional(),
  locale: liveLocaleSchema.optional(),
});
export type LiveRouteRequest = z.infer<typeof liveRouteRequestSchema>;

/** What moved the decision: a catalog match, a domain word, an account name, the pointed module… */
export const liveRouteSignalKindSchema = z.enum([
  'catalog',
  'word',
  'account',
  'platform',
  'selection',
  'integration',
  'follow_up',
]);
export type LiveRouteSignalKind = z.infer<typeof liveRouteSignalKindSchema>;

export const liveRouteSignalSchema = z.object({
  kind: liveRouteSignalKindSchema,
  agent: liveRoutedAgentSchema,
  weight: z.number().nonnegative(),
  /** The words, catalog type or module that produced it. */
  evidence: z.string().min(1),
});
export type LiveRouteSignal = z.infer<typeof liveRouteSignalSchema>;

export const liveRouteChipSchema = z.object({
  agent: liveRoutedAgentSchema,
  label: liveLocalizedSchema,
});
export type LiveRouteChip = z.infer<typeof liveRouteChipSchema>;

export const liveRouteResponseSchema = z.object({
  agent: z.enum(['jaina', 'organic', 'ask']),
  /** 0–1. 1 only when the brand leaves no choice (no ad account connected). */
  confidence: z.number().min(0).max(1),
  why: liveLocalizedSchema,
  /** The two agents to pick from: always both, so a routed turn can be switched in one click. */
  chips: z.array(liveRouteChipSchema).length(2),
  scores: z.object({ jaina: z.number().nonnegative(), organic: z.number().nonnegative() }),
  signals: z.array(liveRouteSignalSchema).max(16),
});
export type LiveRouteResponse = z.infer<typeof liveRouteResponseSchema>;

export const LIVE_ROUTE_CHIPS: readonly LiveRouteChip[] = [
  { agent: 'jaina', label: { es: 'Pauta · Jaina', en: 'Paid · Jaina' } },
  { agent: 'organic', label: { es: 'Orgánico · Agente orgánico', en: 'Organic · Organic agent' } },
];

export const LIVE_ROUTED_AGENT_NAME: Readonly<Record<LiveRoutedAgent, LiveLocalized>> = {
  jaina: { es: 'Jaina', en: 'Jaina' },
  organic: { es: 'Agente orgánico', en: 'Organic agent' },
};
