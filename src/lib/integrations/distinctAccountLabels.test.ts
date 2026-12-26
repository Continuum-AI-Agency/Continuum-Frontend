import { describe, expect, it } from 'bun:test';
import { withDistinctAccountLabels } from './distinctAccountLabels';

// PP-DT-C-ad-account-names-indistinguishable: the Home's account filter offered "Marca uno
// (Read-Only)" twice with nothing to tell the two accounts apart.
describe('withDistinctAccountLabels', () => {
  it('adds the end of the id to every label another account shares, case aside', () => {
    expect(
      withDistinctAccountLabels([
        { id: 'act_700000000001009', label: 'Marcauno' },
        { id: 'act_7000000000001008', label: 'Marca uno (Read-Only)' },
        { id: 'act_7000000000001012', label: 'Marca uno (Read-Only)' },
        { id: 'act_7000000000001011', label: 'Marca Uno (Read-Only)' },
      ]).map((account) => account.label),
    ).toEqual([
      'Marcauno',
      'Marca uno (Read-Only) · …1008',
      'Marca uno (Read-Only) · …1012',
      'Marca Uno (Read-Only) · …1011',
    ]);
  });

  it('keeps every other field of the account', () => {
    expect(
      withDistinctAccountLabels([
        { id: 'a-1', label: 'Same', platform: 'meta' },
        { id: 'a-2', label: 'Same', platform: 'google_ads' },
      ]).map((account) => account.platform),
    ).toEqual(['meta', 'google_ads']);
  });
});
