import type { Skill, SkillSurface } from '@continuum/contracts';

export type SurfaceFilter = 'all' | Exclude<SkillSurface, 'both'>;

// A copy or visual filter keeps `both` skills, since those steer either generator.
export function filterSkills(skills: Skill[], query: string, surface: SurfaceFilter): Skill[] {
  return skills.filter(
    (skill) =>
      (surface === 'all' || skill.surface === surface || skill.surface === 'both') &&
      matchesQuery([skill.name, skill.description ?? '', ...skill.tags], query),
  );
}

// True when any field contains the query, ignoring case and accents; a blank query matches.
export function matchesQuery(fields: string[], query: string): boolean {
  const needle = fold(query.trim());
  return !needle || fields.some((field) => fold(field).includes(needle));
}

const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
