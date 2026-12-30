// What the customer corrected stays theirs, whichever analysis finishes later.

import { describe, expect, it } from 'bun:test';
import type { OnboardingEvidence } from '@continuum/contracts';
import { evidenceBrandPatch, factsWithCorrections } from '../brandEvidence';
import {
  createDefaultOnboardingState,
  mergeOnboardingState,
  type OnboardingPatch,
  type OnboardingState,
  repairOnboardingState,
} from '../state';

const intake = {
  kind: 'website' as const,
  brand_name: 'Acme',
  url: 'https://acme.com/',
  description: null,
};

const draft = (...patches: OnboardingPatch[]): OnboardingState =>
  patches.reduce(
    mergeOnboardingState,
    mergeOnboardingState(createDefaultOnboardingState(), {
      intake,
      previewRequest: { inputKey: 'input:1', runId: 'run-1' },
      brand: { name: 'Acme' },
    }),
  );

const evidence = (over: Partial<OnboardingEvidence> = {}): OnboardingEvidence => ({
  revision: 1,
  usable: true,
  identity: { status: 'resolved', candidates: [] },
  facts: [
    fact('name', 'Acme Solar'),
    fact('summary', 'Installs solar panels.'),
    fact('color', '#112233'),
    fact('color', 'teal'),
    fact('audience', 'Homeowners', 'inferred'),
  ],
  ...over,
});

function fact(
  field: OnboardingEvidence['facts'][number]['field'],
  value: string,
  basis: OnboardingEvidence['facts'][number]['basis'] = 'observed',
) {
  return { id: `${field}:${value}`, field, value, basis, source_ids: ['s1'], quote: null };
}

describe('correction safety', () => {
  it('an analysis fills open fields and leaves corrected ones alone', () => {
    const state = draft(
      { brand: { overview: 'We finance solar.' } },
      { origin: 'analysis', brand: { overview: 'Installs panels.', tagline: 'Go solar' } },
    );
    expect(state.brand.overview).toBe('We finance solar.');
    expect(state.brand.tagline).toBe('Go solar');
    expect(state.correctedFields).toEqual(['overview']);
  });

  it('a field the customer cleared stays cleared', () => {
    const state = draft(
      { origin: 'customer', brand: { tagline: null } },
      { origin: 'analysis', brand: { tagline: 'Go solar' } },
    );
    expect(state.brand.tagline).toBeNull();
  });

  it('an analysis of an older request writes nothing', () => {
    const late: OnboardingPatch = {
      origin: 'analysis',
      analysisInputKey: 'input:0',
      brand: { overview: 'From the old site' },
    };
    expect(draft(late).brand.overview).toBeNull();
    expect(draft({ ...late, analysisInputKey: 'input:1' }).brand.overview).toBe(
      'From the old site',
    );
  });

  it('naming a draft is not a correction, and a corrected name survives a new analysis', () => {
    expect(draft().correctedFields).toEqual([]);
    const renamed = draft(
      { brand: { name: 'Acme MX' } },
      { intake, previewRequest: { inputKey: 'input:2', runId: null }, brand: { name: 'Acme' } },
    );
    expect(renamed.brand.name).toBe('Acme MX');
  });

  it('corrections end with a different business, not with an extra link', () => {
    const corrected = draft({ brand: { overview: 'We finance solar.' } });
    const added = mergeOnboardingState(corrected, {
      intake: { ...intake, url: 'https://acme.mx/', reference_url: intake.url },
    });
    const moved = mergeOnboardingState(corrected, {
      intake: { ...intake, url: 'https://other.com/' },
    });
    expect(added.correctedFields).toEqual(['overview']);
    expect(moved.correctedFields).toEqual([]);
  });

  it('a stored draft keeps its corrections through a repair', () => {
    const stored = { ...draft({ brand: { overview: 'We finance solar.' } }), step: 'broken' };
    const { state, repaired } = repairOnboardingState(stored);
    expect(repaired).toBe(true);
    expect(state.correctedFields).toEqual(['overview']);
    expect(state.brand.overview).toBe('We finance solar.');
  });

  it('a draft saved before corrections existed loads without a repair', () => {
    const { correctedFields: _, ...older } = draft();
    const { state, repaired } = repairOnboardingState(older);
    expect(repaired).toBe(false);
    expect(state.correctedFields).toEqual([]);
  });
});

describe('evidence in the draft', () => {
  it('saves what a source says, and neither guesses nor values a field cannot hold', () => {
    expect(evidenceBrandPatch(evidence())).toEqual({
      name: 'Acme Solar',
      overview: 'Installs solar panels.',
      colors: ['#112233'],
    });
  });

  it('saves nothing while the business is ambiguous or nothing is usable', () => {
    expect(
      evidenceBrandPatch(evidence({ identity: { status: 'ambiguous', candidates: [] } })),
    ).toBeNull();
    expect(evidenceBrandPatch(evidence({ usable: false }))).toBeNull();
  });

  it('shows the customer their own value as confirmed, over any later snapshot', () => {
    const state = draft({ brand: { overview: 'We finance solar.', colors: [] } });
    const shown = factsWithCorrections(evidence({ revision: 9 }), state);
    expect(shown.filter((f) => f.field === 'summary')).toEqual([
      {
        id: 'corrected:summary:0',
        field: 'summary',
        value: 'We finance solar.',
        basis: 'confirmed',
        source_ids: ['customer'],
        quote: null,
      },
    ]);
    expect(shown.some((f) => f.field === 'color')).toBe(false);
    expect(shown.some((f) => f.field === 'name' && f.basis === 'observed')).toBe(true);
  });
});
