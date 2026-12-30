import { describe, expect, it } from 'bun:test';
import { FROZEN_CADENCE_MS, frozenAsOf } from './frozenRead';

const HOUR = 3_600_000;
const NOW = Date.parse('2026-12-29T18:00:00.000Z');

const module = (over: {
  type?: string;
  locked?: boolean;
  asOf?: string;
  status?: 'ready' | 'pending';
  until?: string;
}) => ({
  type: over.type ?? 'paid-overview',
  locked: over.locked ?? true,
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

describe('frozenAsOf: a locked figure past its time (owner 2026-12-29, Q7)', () => {
  it('names the read time of a locked ready module older than its cadence', () => {
    const asOf = new Date(NOW - 2 * HOUR).toISOString();
    expect(frozenAsOf(module({ asOf }), NOW)).toBe(asOf);
  });

  it('says nothing within the cadence, for an unlocked module, or for a read that is not ready', () => {
    expect(frozenAsOf(module({ asOf: new Date(NOW - 10 * 60_000).toISOString() }), NOW)).toBeNull();
    expect(
      frozenAsOf(module({ locked: false, asOf: new Date(NOW - 5 * HOUR).toISOString() }), NOW),
    ).toBeNull();
    expect(frozenAsOf(module({ status: 'pending' }), NOW)).toBeNull();
    expect(frozenAsOf(module({}), NOW)).toBeNull();
  });

  it('gives a content read its longer cadence, and a closed past window a day', () => {
    expect(FROZEN_CADENCE_MS.content).toBe(3 * HOUR);
    const twoHours = new Date(NOW - 2 * HOUR).toISOString();
    expect(frozenAsOf(module({ type: 'organic-format-mix', asOf: twoHours }), NOW)).toBeNull();
    expect(frozenAsOf(module({ asOf: twoHours, until: '2026-12-01' }), NOW)).toBeNull();
    const twoDays = new Date(NOW - 48 * HOUR).toISOString();
    expect(frozenAsOf(module({ asOf: twoDays, until: '2026-12-01' }), NOW)).toBe(twoDays);
  });
});
