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

// Splits text around the query's matches, found the way matchesQuery finds them, so the
// highlight lands on "Diseño" for the query "diseno".
export function highlightParts(text: string, query: string): { text: string; match: boolean }[] {
  const needle = fold(query.trim());
  if (!needle) return [{ text, match: false }];
  const chars = [...text];
  // Each source character folds on its own, so a folded offset maps back to a character.
  const owner: number[] = [];
  let folded = '';
  chars.forEach((char, i) => {
    for (const unit of fold(char)) {
      folded += unit;
      owner.push(i);
    }
  });
  const parts: { text: string; match: boolean }[] = [];
  let from = 0;
  for (let at = folded.indexOf(needle); at !== -1; at = folded.indexOf(needle, at + needle.length)) {
    const start = owner[at];
    const end = owner[at + needle.length - 1] + 1;
    if (start > from) parts.push({ text: chars.slice(from, start).join(''), match: false });
    parts.push({ text: chars.slice(start, end).join(''), match: true });
    from = end;
  }
  if (from < chars.length) parts.push({ text: chars.slice(from).join(''), match: false });
  return parts;
}

// Skill bodies often open with a heading that only repeats the skill's name, which the pane
// already shows as its title. Drop that one heading; any other first heading stays.
export function withoutRepeatedTitle(body: string, title: string): string {
  const lines = body.split('\n');
  const first = lines.findIndex((line) => line.trim() !== '');
  const heading = first === -1 ? null : lines[first].match(/^#{1,6}\s+(.+?)\s*#*\s*$/);
  if (!heading || fold(heading[1]) !== fold(title.trim())) return body;
  return lines
    .slice(first + 1)
    .join('\n')
    .replace(/^\s*\n/, '');
}
