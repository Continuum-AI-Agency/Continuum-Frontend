// Which named section of the canvas a module sits in (owner decision, stage 4: the detail below the
// protagonists is grouped by what it is about). The family comes from the module's catalog entry —
// the lane file it lives in and its product — through the slim map families.generated.ts, so the
// full catalog never reaches the browser. A type outside the catalog (an agent's own read) is
// placed by its type's first word, else in "other".

import { LIVE_FAMILY_TYPES } from './families.generated';

export const LIVE_FAMILIES = [
  'performance',
  'content',
  'competition',
  'operations',
  'other',
] as const;
export type LiveFamily = (typeof LIVE_FAMILIES)[number];

/** Competitor and market reads live in several lane files; their type says what they are about. */
const COMPETITION_TYPE = /^(competitors?|listening|intel|market)-/;

/** The catalog's lane files, products and types, folded into the canvas's sections. */
export function familyOfEntry(
  part: string,
  product: string,
  type = '',
): Exclude<LiveFamily, 'other'> {
  if (part === 'competition' || part === 'listening' || COMPETITION_TYPE.test(type)) {
    return 'competition';
  }
  if (product === 'performance') return 'performance';
  if (product === 'organic' || product === 'creative') return 'content';
  return 'operations';
}

const BY_TYPE: ReadonlyMap<string, LiveFamily> = new Map(
  (Object.entries(LIVE_FAMILY_TYPES) as [LiveFamily, readonly string[]][]).flatMap(
    ([family, types]) => types.map((type) => [type, family] as const),
  ),
);

const BY_PREFIX: Readonly<Record<string, LiveFamily>> = {
  paid: 'performance',
  opt: 'performance',
  meta: 'performance',
  google: 'performance',
  tiktok: 'performance',
  organic: 'content',
  creative: 'content',
  content: 'content',
  competitor: 'competition',
  competitors: 'competition',
  listening: 'competition',
  watchman: 'operations',
  tracking: 'operations',
};

export function liveFamilyOf(type: string): LiveFamily {
  const listed = BY_TYPE.get(type);
  if (listed) return listed;
  return BY_PREFIX[type.split('-')[0] ?? ''] ?? 'other';
}
