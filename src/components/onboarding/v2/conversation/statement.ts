// What we tell the customer about their business, and which of our answers still fit the screen.
// Built from facts already on the page: it costs nothing and needs no model.

import type {
  OnboardingConversationAnswer,
  OnboardingConversationSuggestion,
  OnboardingEvidenceBasis,
  OnboardingEvidenceFact,
} from '@continuum/contracts';
import type { OnboardingBrand } from '@/lib/onboarding/state';

export type GuideBrand = { name: string | null; overview: string; audience: string };

export type StatementLine = {
  field: 'summary' | 'offering' | 'audience';
  value: string;
  basis: OnboardingEvidenceBasis;
  sourceIds: string[];
  /** The source's own words, when they say more than the line itself. */
  quote: string | null;
};

export type Statement = { name: string | null; lines: StatementLine[] };

const factOf = (facts: OnboardingEvidenceFact[], field: OnboardingEvidenceFact['field']) =>
  facts.find((fact) => fact.field === field);

function lineOf(
  field: StatementLine['field'],
  shown: string,
  facts: OnboardingEvidenceFact[],
  corrected: boolean,
): StatementLine | null {
  const value = shown || factOf(facts, field)?.value;
  if (!value) return null;
  // The report rewrites a value once it is ready. Then no fact holds it and it is our reading.
  const fact = facts.find((one) => one.field === field && one.value === value);
  return {
    field,
    value,
    basis: corrected ? 'confirmed' : (fact?.basis ?? 'inferred'),
    sourceIds: fact?.source_ids ?? [],
    quote: fact?.quote && fact.quote !== value ? fact.quote : null,
  };
}

/**
 * Only what the customer can correct here. A name we merely suspect is offered as one, and
 * becomes theirs when they say yes.
 */
export function statementOf(
  brand: GuideBrand,
  facts: OnboardingEvidenceFact[],
  correctedFields: readonly string[],
): Statement {
  const summary =
    lineOf('summary', brand.overview, facts, correctedFields.includes('overview')) ??
    lineOf('offering', '', facts, false);
  const audience = lineOf(
    'audience',
    brand.audience,
    facts,
    correctedFields.includes('targetAudience'),
  );
  return {
    name: brand.name ?? factOf(facts, 'name')?.value ?? null,
    lines: [summary, audience].filter((line) => line !== null),
  };
}

/** What was on the screen when the customer sent their words. */
export type GuideView = {
  runId: string;
  evidenceRevision: number;
  factIds: string[];
  brand: GuideBrand;
};

/** The value a suggestion would replace. What is offered and where have no field of their own. */
export function valueReplacedBy(
  field: OnboardingConversationSuggestion['field'],
  brand: GuideBrand,
): string {
  if (field === 'name') return brand.name ?? '';
  return field === 'audience' ? brand.audience : brand.overview;
}

/**
 * Whether an answer is still about what the customer sees. A newer revision alone does not
 * end it, since a color found meanwhile changes nothing it says; losing a fact it rests on does,
 * and so does a new value where it wants to write.
 */
export function stillFits(
  answer: OnboardingConversationAnswer,
  sent: GuideView,
  now: GuideView | null,
): boolean {
  if (!now || now.runId !== sent.runId) return false;
  const lostFact = answer.sources.some(
    ({ factId }) => sent.factIds.includes(factId) && !now.factIds.includes(factId),
  );
  if (lostFact) return false;
  const field = answer.suggestion?.field;
  return !field || valueReplacedBy(field, sent.brand) === valueReplacedBy(field, now.brand);
}

/** The customer's own correction once they accept. `sentence` words an offering or a location. */
export function correctionFrom(
  { field, value }: Pick<OnboardingConversationSuggestion, 'field' | 'value'>,
  brand: GuideBrand,
  sentence: string,
): Partial<OnboardingBrand> {
  switch (field) {
    case 'name':
      return { name: value };
    case 'summary':
      return { overview: value };
    case 'audience':
      return { targetAudience: value };
    default:
      return { overview: [brand.overview, sentence].filter(Boolean).join(' ') };
  }
}
