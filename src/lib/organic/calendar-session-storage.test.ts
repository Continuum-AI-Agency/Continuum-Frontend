import { describe, expect, it } from 'bun:test';
import type { StateStorage } from 'zustand/middleware';
import { createCalendarSessionStorage, leanCalendarEnvelope } from './calendar-session-storage';

/** A Storage that refuses any value longer than `quota` characters, as a full tab does. */
function quotaStorage(quota: number) {
  const items = new Map<string, string>();
  const storage: StateStorage = {
    getItem: (name) => items.get(name) ?? null,
    removeItem: (name) => void items.delete(name),
    setItem: (name, value) => {
      if (value.length > quota) {
        throw new DOMException('Setting the value exceeded the quota.', 'QuotaExceededError');
      }
      items.set(name, value);
    },
  };
  return { storage, items };
}

const envelope = (caption: string) =>
  JSON.stringify({
    version: 5,
    state: {
      viewMode: 'week',
      days: [
        {
          id: '2026-12-18',
          slots: [
            { id: 'saved', backendDraftId: 'row-1', captionPreview: caption },
            { id: 'local', captionPreview: 'not saved yet' },
          ],
        },
        { id: '2026-12-19', slots: [{ id: 'saved-2', backendDraftId: 'row-2' }] },
      ],
      backlogDrafts: [{ id: 'b-saved', backendDraftId: 'row-3' }, { id: 'b-local' }],
    },
  });

describe('createCalendarSessionStorage', () => {
  it('writes the whole state when it fits', () => {
    const { storage, items } = quotaStorage(10_000);
    const value = envelope('short');

    createCalendarSessionStorage(storage, 10_000).setItem('k', value);

    expect(items.get('k')).toBe(value);
  });

  // La Chica de la IA, Dec 18: 420 drafts overran the quota and every planner update threw.
  it('keeps only unsaved drafts when the browser refuses the whole state', () => {
    const { storage, items } = quotaStorage(400);

    expect(() =>
      createCalendarSessionStorage(storage, 10_000).setItem('k', envelope('x'.repeat(1_000))),
    ).not.toThrow();

    const kept = JSON.parse(items.get('k') ?? 'null');
    expect(kept.version).toBe(5);
    expect(kept.state.viewMode).toBe('week');
    expect(kept.state.days).toEqual([
      { id: '2026-12-18', slots: [{ id: 'local', captionPreview: 'not saved yet' }] },
    ]);
    expect(kept.state.backlogDrafts).toEqual([{ id: 'b-local' }]);
  });

  it('goes lean without trying a write over budget', () => {
    const { storage, items } = quotaStorage(1_000_000);

    createCalendarSessionStorage(storage, 600).setItem('k', envelope('x'.repeat(1_000)));

    expect(JSON.parse(items.get('k') ?? 'null').state.days[0].slots).toHaveLength(1);
  });

  it('drops the entry instead of throwing when even the lean state does not fit', () => {
    const { storage, items } = quotaStorage(10);
    items.set('k', 'stale');

    expect(() =>
      createCalendarSessionStorage(storage, 10_000).setItem('k', envelope('x')),
    ).not.toThrow();

    expect(items.has('k')).toBe(false);
  });
});

describe('leanCalendarEnvelope', () => {
  it('returns null for a value that is not a persisted store', () => {
    expect(leanCalendarEnvelope('not json')).toBeNull();
    expect(leanCalendarEnvelope('{"version":5}')).toBeNull();
  });
});
