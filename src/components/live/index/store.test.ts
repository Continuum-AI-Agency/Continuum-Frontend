// Where a tab's index reads its parts: what a page publishes under its brand and tab, taken back
// only by whoever published it. (The arrival glow is covered by TabIndex.render.test.tsx.)

import { afterEach, describe, expect, it } from 'bun:test';
import type { CanvasLayerIndex, ExecuteIndexInput } from './model';
import { publishTabIndex, readTabIndexEntry, resetTabIndexStore, tabIndexKey } from './store';

const layer = (label: string): CanvasLayerIndex => ({
  stream: { headline: null, latestTurn: null, sections: [] },
  modules: [],
  sectionLabels: {},
  label,
});
const execute: ExecuteIndexInput = {
  hero: { id: 'h', label: 'H' },
  sectionsLabel: 'S',
  sections: [],
};

afterEach(() => resetTabIndexStore());

describe('publishTabIndex', () => {
  it('keys each tab by brand and tab', () => {
    expect(tabIndexKey('b1', 'now')).toBe('b1|now');
    expect(tabIndexKey('b1', 'execute')).not.toBe(tabIndexKey('b2', 'execute'));
  });

  it('keeps a canvas’s two layers side by side under one tab', () => {
    const key = tabIndexKey('b1', 'now');
    const base = layer('base');
    const personal = layer('personal');
    publishTabIndex(key, 'base', base);
    publishTabIndex(key, 'personal', personal);
    expect(readTabIndexEntry(key)).toEqual({ base, personal });
  });

  it('a withdraw takes back only its own value, never a newer one', () => {
    const key = tabIndexKey('b1', 'now');
    const first = layer('first');
    const second = layer('second');
    const withdrawFirst = publishTabIndex(key, 'base', first);
    publishTabIndex(key, 'base', second);
    withdrawFirst();
    expect(readTabIndexEntry(key)?.base).toBe(second);
  });

  it('forgets a tab once all it published is taken back', () => {
    const key = tabIndexKey('b1', 'execute');
    const withdraw = publishTabIndex(key, 'execute', execute);
    expect(readTabIndexEntry(key)?.execute).toBe(execute);
    withdraw();
    expect(readTabIndexEntry(key)).toBeUndefined();
  });
});
