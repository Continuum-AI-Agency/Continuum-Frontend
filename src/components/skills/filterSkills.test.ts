import { describe, expect, it } from 'bun:test';
import type { Skill } from '@continuum/contracts';
import { filterSkills, highlightParts, withoutRepeatedTitle } from './filterSkills';

const skill = (name: string, surface: Skill['surface'], extra: Partial<Skill> = {}): Skill => ({
  id: name,
  brandId: 'brand-a',
  isTemplate: false,
  name,
  kind: 'creative_direction',
  surface,
  directives: 'do the thing',
  tags: [],
  status: 'active',
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
  ...extra,
});

const skills = [
  skill('Hook Patterns', 'copy', { description: 'Opening lines that stop the scroll' }),
  skill('Carousel Sets', 'visual', { tags: ['instagram'] }),
  skill('Brand Book Adherence', 'both'),
  skill('Diseño limpio', 'visual'),
];
const names = (list: Skill[]) => list.map((s) => s.name);

describe('filterSkills', () => {
  it('keeps everything with no query and no surface', () => {
    expect(names(filterSkills(skills, '  ', 'all'))).toEqual(names(skills));
  });

  it('keeps skills for either generator under a surface filter', () => {
    expect(names(filterSkills(skills, '', 'copy'))).toEqual([
      'Hook Patterns',
      'Brand Book Adherence',
    ]);
    expect(names(filterSkills(skills, '', 'visual'))).toEqual([
      'Carousel Sets',
      'Brand Book Adherence',
      'Diseño limpio',
    ]);
  });

  it('matches name, description and tags without case or accents', () => {
    expect(names(filterSkills(skills, 'SCROLL', 'all'))).toEqual(['Hook Patterns']);
    expect(names(filterSkills(skills, 'instagram', 'all'))).toEqual(['Carousel Sets']);
    expect(names(filterSkills(skills, 'diseno', 'all'))).toEqual(['Diseño limpio']);
  });

  it('applies the query and the surface together', () => {
    expect(names(filterSkills(skills, 'brand', 'copy'))).toEqual(['Brand Book Adherence']);
    expect(filterSkills(skills, 'hook', 'visual')).toEqual([]);
  });
});

describe('highlightParts', () => {
  const marked = (text: string, query: string) =>
    highlightParts(text, query)
      .map((p) => (p.match ? `[${p.text}]` : p.text))
      .join('');

  it('marks every match and keeps the rest', () => {
    expect(marked('Hook Patterns for hooks', 'hook')).toBe('[Hook] Patterns for [hook]s');
  });

  it('maps an accent-free query back onto accented text', () => {
    expect(marked('Diseño limpio', 'diseno')).toBe('[Diseño] limpio');
  });

  it('leaves text alone with a blank or missing query', () => {
    expect(highlightParts('Hook', ' ')).toEqual([{ text: 'Hook', match: false }]);
    expect(marked('Hook', 'zzz')).toBe('Hook');
  });
});

describe('withoutRepeatedTitle', () => {
  it('drops a first heading that only repeats the title', () => {
    expect(withoutRepeatedTitle('\n## Carousel Sets\n\nMake N slides.', 'Carousel Sets')).toBe(
      'Make N slides.',
    );
    expect(withoutRepeatedTitle('# diseño limpio #\nBody', 'Diseño Limpio')).toBe('Body');
  });

  it('keeps a first heading that says more than the title, and plain bodies', () => {
    const body = '## Hook Patterns (Opening Line Formulas)\n\nThe hook is the first line.';
    expect(withoutRepeatedTitle(body, 'Hook Patterns')).toBe(body);
    expect(withoutRepeatedTitle('Carousel Sets are sets.', 'Carousel Sets')).toBe(
      'Carousel Sets are sets.',
    );
  });
});
