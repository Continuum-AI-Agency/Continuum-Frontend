import { describe, expect, it } from 'bun:test';
import { agedAsOf, FROZEN_CADENCE_MS, pastCadence, readCadenceMs } from './frozenRead';

const HOUR = 3_600_000;
const NOW = Date.parse('2026-12-29T18:00:00.000Z');

const module = (over: {
  type?: string;
  locked?: boolean;
  asOf?: string;
  status?: 'ready' | 'pending';
  until?: string;
  archetype?: 'kpi_strip' | 'alert' | 'executable_form';
  origin?: 'system' | 'watchman';
}) => ({
  type: over.type ?? 'paid-overview',
  locked: over.locked ?? false,
  archetype: over.archetype ?? ('kpi_strip' as const),
  origin: over.origin ?? ('system' as const),
  params: over.until ? { until: over.until } : {},
  envelope:
    (over.status ?? 'ready') === 'ready'
      ? {
          status: 'ready' as const,
          data: {},
          asOf: over.asOf,
          source: { surface: 'http' as const },
        }
      : { status: 'pending' as const, source: { surface: 'http' as const } },
});

// The age of a read comes from how fast what it reads changes (QA 2026-12-31, QE-24): any ready
// module past its cadence says when it was read, not only a locked one, and not only from the day
// before yesterday.
describe('agedAsOf: any read past its cadence says when it was read', () => {
  it('names the read time of a ready module older than its cadence, locked or not', () => {
    const asOf = new Date(NOW - 2 * HOUR).toISOString();
    expect(agedAsOf(module({ asOf }), NOW)).toBe(asOf);
    expect(agedAsOf(module({ asOf, locked: true }), NOW)).toBe(asOf);
  });

  it('says nothing within the cadence, for a read that is not ready, or with no read time', () => {
    expect(agedAsOf(module({ asOf: new Date(NOW - 10 * 60_000).toISOString() }), NOW)).toBeNull();
    expect(agedAsOf(module({ status: 'pending' }), NOW)).toBeNull();
    expect(agedAsOf(module({}), NOW)).toBeNull();
  });

  it('leaves an unlocked form or Watchman alert alone: a draft and a moment, never re-read', () => {
    const asOf = new Date(NOW - 5 * HOUR).toISOString();
    expect(agedAsOf(module({ asOf, archetype: 'executable_form' }), NOW)).toBeNull();
    expect(agedAsOf(module({ asOf, archetype: 'alert', origin: 'watchman' }), NOW)).toBeNull();
    expect(
      agedAsOf(module({ asOf, archetype: 'alert', origin: 'watchman', locked: true }), NOW),
    ).toBe(asOf);
  });

  it('gives a content read its longer cadence, and a closed past window a day', () => {
    expect(FROZEN_CADENCE_MS.content).toBe(3 * HOUR);
    const twoHours = new Date(NOW - 2 * HOUR).toISOString();
    expect(agedAsOf(module({ type: 'organic-format-mix', asOf: twoHours }), NOW)).toBeNull();
    expect(agedAsOf(module({ asOf: twoHours, until: '2026-12-01' }), NOW)).toBeNull();
    const twoDays = new Date(NOW - 48 * HOUR).toISOString();
    expect(agedAsOf(module({ asOf: twoDays, until: '2026-12-01' }), NOW)).toBe(twoDays);
    expect(readCadenceMs('paid-overview', { until: '2026-12-01' }, NOW)).toBe(24 * HOUR);
    expect(readCadenceMs('paid-overview', {}, NOW)).toBe(HOUR);
  });
});

describe('pastCadence', () => {
  it('counts a read from its moment, and a read dated by its day from the end of that day', () => {
    expect(pastCadence('2026-12-29T14:00:00.000Z', 3 * HOUR, NOW)).toBe('2026-12-29T14:00:00.000Z');
    expect(pastCadence('2026-12-29T16:00:00.000Z', 3 * HOUR, NOW)).toBeNull();
    // A day's figures are current through that day: today's never aged, yesterday's once past it.
    expect(pastCadence('2026-12-29', 3 * HOUR, NOW)).toBeNull();
    expect(pastCadence('2026-12-28', 3 * HOUR, NOW)).toBe('2026-12-28');
    expect(pastCadence('2026-12-28', 24 * HOUR, NOW)).toBeNull();
  });

  it('says nothing without a clock or a readable time', () => {
    expect(pastCadence('2026-12-20T00:00:00.000Z', HOUR, null)).toBeNull();
    expect(pastCadence('not a time', HOUR, NOW)).toBeNull();
    expect(pastCadence(undefined, HOUR, NOW)).toBeNull();
  });
});
