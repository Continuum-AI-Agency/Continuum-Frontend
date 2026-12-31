import { describe, expect, it } from 'bun:test';
import type { HomeOvernightEntry, HomeOvernightLogData } from '@continuum/contracts';
import { capItemLine, overnightCountsLine, overnightRowsOfRead } from './overnightRead';

const entry = (over: Partial<HomeOvernightEntry> = {}): HomeOvernightEntry => ({
  id: 'e1',
  at: '2026-11-04T07:00:05.002Z',
  source: 'apply_audit',
  kind: 'budget',
  title: 'Search | Octubre',
  entityId: '123',
  entityName: 'Search | Octubre',
  outcome: 'applied',
  outcomeReason: null,
  portfolioId: null,
  portfolioName: 'Leads',
  platform: 'meta',
  actor: 'autopilot',
  change: null,
  justification: null,
  ...over,
});

const ZERO: HomeOvernightLogData['counts'] = {
  applied: 0,
  failed: 0,
  paused: 0,
  createdPaused: 0,
  pendingApproval: 0,
  queued: 0,
  undone: 0,
  skipped: 0,
  skippedByCap: 0,
};

describe('overnightRowsOfRead', () => {
  it('a write that failed reads failed, with the platform’s reason', () => {
    const [row] = overnightRowsOfRead(
      [entry({ outcome: 'failed', outcomeReason: 'Meta refused the budget.' })],
      'en',
    );
    expect(row?.outcome).toEqual({ kind: 'failed', label: 'Failed' });
    expect(row?.why).toBe('Meta refused the budget.');
  });

  it('every outcome the read names has its own words', () => {
    const labels = (
      [
        'applied',
        'paused',
        'created_paused',
        'pending_approval',
        'queued',
        'undone',
        'skipped',
      ] as const
    ).map((outcome) => overnightRowsOfRead([entry({ outcome })], 'en')[0]?.outcome.label);
    expect(labels).toEqual([
      'Applied',
      'Paused',
      'Created paused',
      'Waiting for approval',
      'Approved, waiting to write',
      'Undone',
      'Skipped',
    ]);
  });

  it('prints a budget change in its own currency, from minor units', () => {
    const [row] = overnightRowsOfRead(
      [
        entry({
          change: {
            fromMinor: 22_000,
            toMinor: 27_500,
            currency: 'MXN',
            fromStatus: null,
            toStatus: null,
          },
        }),
      ],
      'en',
    );
    expect(row?.change).toBe('Search | Octubre: $220 MXN → $275 MXN');
  });

  it('omits an amount with no recorded currency rather than assume one', () => {
    const [row] = overnightRowsOfRead(
      [
        entry({
          change: {
            fromMinor: 22_000,
            toMinor: 27_500,
            currency: null,
            fromStatus: null,
            toStatus: null,
          },
        }),
      ],
      'en',
    );
    expect(row?.change).toBe('Search | Octubre');
  });

  it('prints a status change', () => {
    const [row] = overnightRowsOfRead(
      [
        entry({
          change: {
            fromMinor: null,
            toMinor: null,
            currency: null,
            fromStatus: 'ACTIVE',
            toStatus: 'PAUSED',
          },
        }),
      ],
      'en',
    );
    expect(row?.change).toBe('Search | Octubre: ACTIVE → PAUSED');
  });

  it('a proposal with no named entity is named by its portfolio, not by a placeholder id', () => {
    const [row] = overnightRowsOfRead(
      [entry({ title: 'account', entityId: 'account', entityName: null, portfolioName: 'Leads' })],
      'en',
    );
    expect(row?.change).toBe('Leads');
  });

  it('an actor the ledger did not record stays unrecorded', () => {
    expect(overnightRowsOfRead([entry({ actor: null })], 'en')[0]?.actor).toBe('Not recorded');
    expect(overnightRowsOfRead([entry({ actor: 'human' })], 'en')[0]?.actor).toBe('A person');
  });
});

describe('overnightCountsLine', () => {
  it('says what happened, skipping what did not, with the cap apart', () => {
    expect(
      overnightCountsLine(
        { ...ZERO, applied: 5, failed: 1, pendingApproval: 2, skippedByCap: 3 },
        'en',
      ),
    ).toBe('5 applied · 1 failed · 2 waiting for approval · 3 skipped by cap');
  });

  it('nothing happened is the empty line', () => {
    expect(overnightCountsLine(ZERO, 'en')).toBe('');
  });
});

describe('capItemLine', () => {
  it('names the move the cap held and how big it was', () => {
    expect(
      capItemLine({
        id: 'c',
        at: '2026-11-04T07:00:05.002Z',
        portfolioId: '00000000-0000-4000-8000-0000000c1e01',
        platform: 'meta',
        entityId: 'as1',
        entityName: 'Retargeting',
        changePct: 0.6,
        capBreached: true,
        reason: null,
      }),
    ).toBe('Retargeting: +60%');
  });

  it('a change the cycle did not size stays unsized', () => {
    expect(
      capItemLine({
        id: 'c',
        at: '2026-11-04T07:00:05.002Z',
        portfolioId: '00000000-0000-4000-8000-0000000c1e01',
        platform: 'meta',
        entityId: 'as1',
        entityName: null,
        changePct: null,
        capBreached: true,
        reason: null,
      }),
    ).toBe('as1');
  });
});

// 2026-12-30: the Overnight read's outcomes and counts, in a Spanish brand's language.
describe('the Overnight read in the brand language', () => {
  it('says each outcome and who acted in Spanish', () => {
    const labels = (
      [
        'applied',
        'failed',
        'paused',
        'created_paused',
        'pending_approval',
        'queued',
        'undone',
        'skipped',
      ] as const
    ).map((outcome) => overnightRowsOfRead([entry({ outcome })], 'es')[0]?.outcome.label);
    expect(labels).toEqual([
      'Aplicado',
      'Falló',
      'Pausado',
      'Creado en pausa',
      'Esperando aprobación',
      'Aprobado, esperando para escribirse',
      'Deshecho',
      'Omitido',
    ]);
    expect(overnightRowsOfRead([entry({ actor: 'autopilot' })], 'es')[0]?.actor).toBe(
      'Piloto automático',
    );
    expect(overnightRowsOfRead([entry({ actor: null })], 'es')[0]?.actor).toBe('Sin registro');
  });

  it('counts the night in Spanish, each word agreeing with its number', () => {
    expect(
      overnightCountsLine(
        { ...ZERO, applied: 5, failed: 1, pendingApproval: 2, skippedByCap: 3 },
        'es',
      ),
    ).toBe('5 aplicados · 1 falló · 2 esperando aprobación · 3 omitidos por el tope');
    expect(overnightCountsLine({ ...ZERO, applied: 1 }, 'es')).toBe('1 aplicado');
  });
});
