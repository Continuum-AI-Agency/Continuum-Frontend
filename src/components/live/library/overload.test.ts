import { describe, expect, test } from 'bun:test';
import type { LiveModule } from '@continuum/contracts';
import { groupRepeatedModules, originTally } from './overload';

let n = 0;
const module = (over: Partial<LiveModule>): LiveModule => {
  n += 1;
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
    brandId: '00000000-0000-4000-8000-0000000000b1',
    canvasId: null,
    type: 'paid-sample',
    archetype: 'kpi_strip',
    title: 'Sample',
    reason: '',
    origin: 'mcp',
    sessionRef: null,
    params: {},
    spec: { tool: 'x', args: {} },
    envelope: { status: 'pending', reason: '', source: { surface: 'http' } } as LiveModule['envelope'],
    zone: 'focus',
    size: 'M',
    pinned: false,
    locked: false,
    state: 'active',
    turn: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: `2026-01-0${(n % 9) + 1}T00:00:00.000Z`,
    seq: n,
    ...over,
  };
};

describe('groupRepeatedModules', () => {
  test('keeps the newest MCP module of a type and folds the rest under it', () => {
    const old = module({ updatedAt: '2026-01-01T00:00:00.000Z' });
    const newer = module({ updatedAt: '2026-01-05T00:00:00.000Z' });
    const other = module({ type: 'organic-sample', updatedAt: '2026-01-02T00:00:00.000Z' });
    const result = groupRepeatedModules([old, newer, other]);
    expect(result.visible.map((m) => m.id)).toEqual([newer.id, other.id]);
    expect(result.folded.get(newer.id)?.map((m) => m.id)).toEqual([old.id]);
    expect(result.hidden).toBe(1);
  });

  test('never folds Jaina, a person, Setup, a pinned or a locked module', () => {
    const list = [
      module({ origin: 'jaina' }),
      module({ origin: 'jaina' }),
      module({ origin: 'user' }),
      module({ origin: 'system' }),
      module({ pinned: true }),
      module({ locked: true }),
      module({}),
    ];
    const result = groupRepeatedModules(list);
    expect(result.visible).toHaveLength(list.length);
    expect(result.hidden).toBe(0);
  });

  test('keeps the given order and never drops data: visible plus folded is everything', () => {
    const list = Array.from({ length: 30 }, (_, i) => module({ type: `t-${i % 3}` }));
    const result = groupRepeatedModules(list);
    expect(result.visible).toHaveLength(3);
    const folded = [...result.folded.values()].flat();
    expect(result.visible.length + folded.length).toBe(30);
    const indexes = result.visible.map((m) => list.indexOf(m));
    expect([...indexes].sort((a, b) => a - b)).toEqual(indexes);
  });
});

describe('originTally', () => {
  test('counts by the four tags, removed modules left out', () => {
    const tally = originTally([
      module({ origin: 'jaina' }),
      module({ origin: 'mcp' }),
      module({ origin: 'mcp' }),
      module({ origin: 'user' }),
      module({ origin: 'system' }),
      module({ origin: 'mcp', state: 'removed' }),
    ]);
    expect(tally).toEqual([
      { tag: 'jaina', count: 1 },
      { tag: 'mcp', count: 2 },
      { tag: 'person', count: 1 },
      { tag: 'setup', count: 1 },
    ]);
  });
});
