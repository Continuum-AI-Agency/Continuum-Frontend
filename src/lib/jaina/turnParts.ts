// What the Jaina facade said about one turn, read off the assistant message's parts.
//
// The facade (contracts `jaina-turn.ts`) writes five parts of its own into the one AI SDK message
// it streams: `data-jaina-route` first (which runtime answers, or that a plan is missing),
// `data-jaina-leg` as each runtime starts and ends, `data-jaina-plan-required` for a question the
// brand's plan does not cover, `data-jaina-organic` for the organic runtime's cards, and
// `data-jaina-progress` for the two-beat answer (what is still missing, owner pick 5A). Each is
// parsed against its contract schema here; a part that does not parse is skipped, never thrown.
//
// The leg ids ('paid', 'organic') are internal. Nothing here turns them into an agent name: the
// reader only ever sees "Jaina", and at most a topic word ("Pauta", "Orgánico").

import {
  JAINA_TURN_DATA_PART,
  type JainaLeg,
  type JainaLegPart,
  type JainaOrganicFramePart,
  type JainaPlanRequiredPart,
  type JainaProgressPart,
  type JainaRoutePart,
  jainaLegPartSchema,
  jainaOrganicFramePartSchema,
  jainaPlanRequiredPartSchema,
  jainaProgressPartSchema,
  jainaRoutePartSchema,
} from '@continuum/contracts';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/** An organic frame as it crossed, with the part id it came under (frames replace by id). */
export type OrganicFrame = JainaOrganicFramePart & { partId: string };

export type JainaTurnFacts = {
  route: JainaRoutePart | null;
  /** The latest state of each leg, in the order the legs first appeared. */
  legs: JainaLegPart[];
  /** Plans the question needed and the brand lacks, one per product. */
  plans: JainaPlanRequiredPart[];
  /** The organic runtime's frames (cards, jobs, drafts), in order, each the latest version. */
  organic: OrganicFrame[];
  /** The two-beat answer's progress (5A): what is still missing, and when it should land. */
  progress: JainaProgressPart | null;
};

const EMPTY: JainaTurnFacts = { route: null, legs: [], plans: [], organic: [], progress: null };

export function jainaTurnFactsOf(parts: readonly unknown[]): JainaTurnFacts {
  let route: JainaRoutePart | null = null;
  const legs = new Map<JainaLeg, JainaLegPart>();
  const plans = new Map<string, JainaPlanRequiredPart>();
  const organic = new Map<string, OrganicFrame>();
  let progress: JainaProgressPart | null = null;
  let anonymous = 0;
  for (const part of parts) {
    if (!isRecord(part) || typeof part.type !== 'string') continue;
    switch (part.type) {
      case JAINA_TURN_DATA_PART.route: {
        const parsed = jainaRoutePartSchema.safeParse(part.data);
        if (parsed.success) route = parsed.data;
        break;
      }
      case JAINA_TURN_DATA_PART.leg: {
        const parsed = jainaLegPartSchema.safeParse(part.data);
        if (parsed.success) legs.set(parsed.data.leg, parsed.data);
        break;
      }
      case JAINA_TURN_DATA_PART.planRequired: {
        const parsed = jainaPlanRequiredPartSchema.safeParse(part.data);
        if (parsed.success) plans.set(parsed.data.product, parsed.data);
        break;
      }
      case JAINA_TURN_DATA_PART.organic: {
        const parsed = jainaOrganicFramePartSchema.safeParse(part.data);
        if (!parsed.success) break;
        const partId = typeof part.id === 'string' && part.id ? part.id : `organic:#${anonymous++}`;
        organic.set(partId, { ...parsed.data, partId });
        break;
      }
      case JAINA_TURN_DATA_PART.progress: {
        const parsed = jainaProgressPartSchema.safeParse(part.data);
        if (parsed.success) progress = parsed.data;
        break;
      }
      default:
        break;
    }
  }
  if (!route && legs.size === 0 && plans.size === 0 && organic.size === 0 && !progress)
    return EMPTY;
  return {
    route,
    legs: [...legs.values()],
    plans: [...plans.values()],
    organic: [...organic.values()],
    progress,
  };
}

/**
 * The leg a follow-up continues with (the request's `lastLeg`): the one that led a mixed turn,
 * else the one that ran, else the one the question needed when the plan stopped it.
 */
export function lastLegOf(facts: JainaTurnFacts): JainaLeg | undefined {
  const lead = facts.legs.find((leg) => leg.position === 'lead');
  if (lead) return lead.leg;
  return facts.route?.legs[0] ?? facts.legs[0]?.leg ?? facts.route?.gated[0];
}

/** Legs that ended in failure (their own `error` text is an English diagnostic, never shown). */
export function failedLegsOf(facts: JainaTurnFacts): JainaLeg[] {
  return facts.legs.filter((leg) => leg.status === 'failed').map((leg) => leg.leg);
}

/** The topic a turn or a thread is about, by the legs that answered it. Never an agent name. */
export type JainaTopic = 'paid' | 'organic' | 'mixed';

export function topicOfLegs(legs: readonly JainaLeg[]): JainaTopic | null {
  const set = new Set(legs);
  if (set.has('paid') && set.has('organic')) return 'mixed';
  if (set.has('paid')) return 'paid';
  if (set.has('organic')) return 'organic';
  return null;
}

const TOPIC_WORDS: Record<JainaTopic, { es: string; en: string }> = {
  paid: { es: 'Pauta', en: 'Paid' },
  organic: { es: 'Orgánico', en: 'Organic' },
  mixed: { es: 'Pauta y orgánico', en: 'Paid and organic' },
};

export function topicLabel(topic: JainaTopic, locale: 'es' | 'en'): string {
  return TOPIC_WORDS[topic][locale];
}

/**
 * The one name a stored agent id is shown as. Saved rows keep `'organic'` (module origins, run
 * kinds, session agents, action actors): it is a record of which runtime wrote them, and the
 * merge deletes none of it. On screen both runtimes are Jaina.
 */
export function agentDisplayName(agent: string): string {
  return agent === 'organic' || agent === 'jaina' ? 'Jaina' : agent;
}
