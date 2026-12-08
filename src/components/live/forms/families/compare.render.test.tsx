// The compare forms: which subject shapes each one draws, what it says in es and en, and that it
// actually draws. Synthetic subjects only (the repo is public).

import { afterEach, describe, expect, it } from 'bun:test';
import type { LiveFigure } from '@continuum/contracts';
import { cleanup, render } from '@testing-library/react';
import type { SubjectsShape } from '../shape';
import type { AnyFormSpec } from '../types';
import { COMPARE_FORMS } from './compare';

afterEach(cleanup);

const money = (label: string, value: number | null): LiveFigure => ({
  label,
  value,
  unit: 'currency',
  currency: 'USD',
});
const count = (label: string, value: number | null): LiveFigure => ({
  label,
  value,
  unit: 'count',
});

const subject = (key: string, figures: LiveFigure[]) => ({ key, label: key, figures });

const TWO: SubjectsShape = {
  kind: 'subjects',
  subjects: [
    subject('Alpha', [
      money('Cost per result', 22),
      money('Spend', 2900),
      count('Results', 130),
      count('Clicks', 450),
    ]),
    subject('Beta', [
      money('Cost per result', 15),
      money('Spend', 310),
      count('Results', 21),
      count('Clicks', 90),
    ]),
  ],
};
const THREE: SubjectsShape = {
  kind: 'subjects',
  subjects: [
    ...TWO.subjects,
    subject('Gamma', [
      money('Cost per result', 30),
      money('Spend', 1200),
      count('Results', 40),
      count('Clicks', 300),
    ]),
  ],
};
const MIXED_UNITS: SubjectsShape = {
  kind: 'subjects',
  subjects: [
    subject('Alpha', [money('Spend', 100), count('Results', 4)]),
    subject('Beta', [money('Spend', 80), count('Results', 6)]),
  ],
};

const form = (id: string): AnyFormSpec => {
  const found = COMPARE_FORMS.find((f) => f.id === id);
  if (!found) throw new Error(`no form ${id}`);
  return found;
};

describe('compare forms', () => {
  it('registers four subject forms, best ranked first', () => {
    expect(COMPARE_FORMS.map((f) => [f.id, f.kind, f.rank])).toEqual([
      ['side-by-side', 'subjects', 100],
      ['grouped-columns', 'subjects', 90],
      ['radar', 'subjects', 80],
      ['dumbbell', 'subjects', 70],
    ]);
  });

  it('side-by-side fits two to four subjects and names the winner on the first figure', () => {
    const f = form('side-by-side');
    expect(f.fits(TWO)).toBe(true);
    expect(
      f.fits({
        kind: 'subjects',
        subjects: [TWO.subjects[0] as SubjectsShape['subjects'][number]],
      }),
    ).toBe(false);
    const es = f.read(TWO, 'es');
    expect(es.take).toBe('Beta gana en Cost per result.');
    expect(es.hero?.caption).toBe('Beta');
    expect(f.read(TWO, 'en').take).toBe('Beta wins on Cost per result.');
    expect(f.read({ ...TWO, winnerKey: 'Alpha' }, 'en').take).toBe(
      'Alpha wins on Cost per result.',
    );
  });

  it('grouped-columns needs two labels in one unit', () => {
    const f = form('grouped-columns');
    expect(f.fits(TWO)).toBe(true);
    expect(f.fits(MIXED_UNITS)).toBe(false);
    expect(f.read(TWO, 'es').take).toMatch(/gana en \d de 2 métricas\./);
  });

  it('radar fits two or three subjects with three measured axes', () => {
    const f = form('radar');
    expect(f.fits(TWO)).toBe(true);
    expect(f.fits(THREE)).toBe(true);
    expect(f.fits(MIXED_UNITS)).toBe(false);
    // Alpha wins spend, results, clicks; Beta wins the cost: 3 of 4.
    expect(f.read(TWO, 'en').take).toBe('Alpha wins 3 of 4 metrics.');
  });

  it('dumbbell fits exactly two subjects with two shared figures', () => {
    const f = form('dumbbell');
    expect(f.fits(TWO)).toBe(true);
    expect(f.fits(MIXED_UNITS)).toBe(true);
    expect(f.fits(THREE)).toBe(false);
    expect(f.read(TWO, 'es').take).toBe('Alpha gana en 3 de 4 métricas.');
  });

  it('a subject without a measured figure is not shared', () => {
    const f = form('dumbbell');
    const gap: SubjectsShape = {
      kind: 'subjects',
      subjects: [
        subject('Alpha', [money('Spend', 10), count('Results', null)]),
        subject('Beta', [money('Spend', 8), count('Results', 2)]),
      ],
    };
    expect(f.fits(gap)).toBe(false);
  });

  for (const id of ['side-by-side', 'grouped-columns', 'radar', 'dumbbell']) {
    it(`${id} draws`, () => {
      const f = form(id);
      const { container } = render(<f.Chart locale="es" shape={TWO} size="L" />);
      expect(container.querySelector('[data-testid="live-form-chart"]')).not.toBeNull();
      expect(container.querySelectorAll('[data-form-item]').length).toBeGreaterThan(0);
    });
  }
});
