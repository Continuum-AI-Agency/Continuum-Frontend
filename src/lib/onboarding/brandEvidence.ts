import {
  ONBOARDING_CUSTOMER_SOURCE_ID,
  type OnboardingEvidence,
  type OnboardingEvidenceFact,
} from '@continuum/contracts';
import type { BrandField, OnboardingPatch, OnboardingState } from './state';

/** The draft field each kind of fact is about. A kind that is missing has no field to fill. */
const FACT_FIELD: Partial<Record<OnboardingEvidenceFact['field'], BrandField>> = {
  name: 'name',
  summary: 'overview',
  audience: 'targetAudience',
  website: 'website',
  logo: 'logoPath',
  color: 'colors',
  typeface: 'typography',
};

const HEX_COLOR = /^#[0-9A-Fa-f]{6}$/;
const MAX_COLORS = 8;

type Facts = OnboardingEvidenceFact[];

const valuesOf = (facts: Facts, field: OnboardingEvidenceFact['field']): string[] =>
  facts.filter((fact) => fact.field === field).map((fact) => fact.value);

/**
 * What a run's evidence may write into the draft before the report is ready. Only what a
 * source says or the customer told us: an inferred fact is a suggestion and stays one. While
 * the sources name different businesses nothing is written, since it could be the wrong one.
 * The website is left out because it is part of the request (intakeInputKey): writing it
 * mid-run would make the run look like the answer to an older question.
 */
export function evidenceBrandPatch(evidence: OnboardingEvidence): OnboardingPatch['brand'] | null {
  if (!evidence.usable || evidence.identity.status === 'ambiguous') return null;
  const grounded = evidence.facts.filter((fact) => fact.basis !== 'inferred');
  const [name] = valuesOf(grounded, 'name');
  const [overview] = valuesOf(grounded, 'summary');
  const [logoPath] = valuesOf(grounded, 'logo');
  const colors = valuesOf(grounded, 'color')
    .filter((value) => HEX_COLOR.test(value))
    .slice(0, MAX_COLORS);
  const [primary, secondary] = valuesOf(grounded, 'typeface');
  const patch = {
    ...(name ? { name } : {}),
    ...(overview ? { overview } : {}),
    ...(logoPath ? { logoPath } : {}),
    ...(colors.length > 0 ? { colors } : {}),
    ...(primary ? { typography: { primary, secondary: secondary ?? null } } : {}),
  };
  return Object.keys(patch).length > 0 ? patch : null;
}

function correctedValues(brand: OnboardingState['brand'], field: BrandField): string[] {
  switch (field) {
    case 'colors':
      return brand.colors;
    case 'typography':
      return [brand.typography.primary, brand.typography.secondary].filter((v) => v !== null);
    case 'name':
    case 'overview':
    case 'targetAudience':
    case 'website':
    case 'logoPath':
      return brand[field] ? [brand[field]] : [];
    default:
      return [];
  }
}

/**
 * The facts to show. A field the customer corrected shows their value, as confirmed, however
 * many snapshots arrive after it, and a field they cleared shows nothing.
 */
export function factsWithCorrections(
  evidence: OnboardingEvidence,
  state: Pick<OnboardingState, 'brand' | 'correctedFields'>,
): OnboardingEvidenceFact[] {
  const corrected = Object.entries(FACT_FIELD).filter(([, field]) =>
    state.correctedFields.includes(field),
  ) as Array<[OnboardingEvidenceFact['field'], BrandField]>;
  const replaced = new Set(corrected.map(([kind]) => kind));
  return [
    ...corrected.flatMap(([kind, field]) =>
      correctedValues(state.brand, field).map((value, index) => ({
        id: `corrected:${kind}:${index}`,
        field: kind,
        value,
        basis: 'confirmed' as const,
        source_ids: [ONBOARDING_CUSTOMER_SOURCE_ID],
        quote: null,
      })),
    ),
    ...evidence.facts.filter((fact) => !replaced.has(fact.field)),
  ];
}
