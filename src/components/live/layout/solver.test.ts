import { describe, expect, test } from 'bun:test';
import {
  LIVE_AGING_TURNS,
  LIVE_RAIL_MAX,
  LIVE_SHELF_TURNS,
  type LiveArchetype,
  type LiveModule,
  type LiveSize,
} from '@continuum/contracts';
import { effectiveState, focusSpan, layoutProblems, layoutRects, solveLiveLayout } from './solver';

const BRAND = '00000000-0000-4000-8000-200000000002';
const CANVAS = '00000000-0000-4000-8000-000000000001';

let counter = 0;
function moduleOf(overrides: Partial<LiveModule> = {}): LiveModule {
  counter += 1;
  const n = counter.toString(16).padStart(12, '0');
  return {
    id: `00000000-0000-4000-8000-${n}`,
    brandId: BRAND,
    canvasId: CANVAS,
    type: 'home-opportunities',
    archetype: 'ranked_list',
    title: `Module ${counter}`,
    reason: '',
    origin: 'system',
    sessionRef: null,
    params: {},
    spec: { tool: 'home', args: {} },
    envelope: { status: 'pending', source: { surface: 'http' } },
    zone: 'focus',
    size: 'M',
    pinned: false,
    locked: false,
    state: 'active',
    turn: 0,
    createdAt: new Date(Date.UTC(2026, 11, 2, 0, 0, counter)).toISOString(),
    updatedAt: new Date(Date.UTC(2026, 11, 2, 0, 0, counter)).toISOString(),
    seq: counter,
    ...overrides,
  };
}

/** A deterministic PRNG so every mix is reproducible. */
function random(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) & 0x7fffffff;
    return state / 0x7fffffff;
  };
}

const SIZES: LiveSize[] = ['S', 'M', 'L', 'XL'];
const ARCHETYPES: LiveArchetype[] = ['metric_hero', 'narrative', 'table', 'feed', 'timeseries'];

describe('solveLiveLayout', () => {
  test('never overlaps across 500 random module mixes', () => {
    for (let seed = 1; seed <= 500; seed += 1) {
      const next = random(seed);
      const count = Math.floor(next() * 24);
      const modules = Array.from({ length: count }, () =>
        moduleOf({
          size: SIZES[Math.floor(next() * SIZES.length)],
          archetype: ARCHETYPES[Math.floor(next() * ARCHETYPES.length)],
          zone: next() < 0.3 ? 'rail' : next() < 0.1 ? 'shelf' : 'focus',
          pinned: next() < 0.15,
          state: next() < 0.1 ? 'removed' : next() < 0.2 ? 'aging' : 'active',
          turn: Math.floor(next() * 10),
        }),
      );
      const layout = solveLiveLayout(modules, { canvasTurn: 10 });
      expect(layoutProblems(layout)).toEqual([]);
      const placed = layoutRects(layout).length;
      expect(placed).toBe(modules.filter((m) => m.state !== 'removed').length);
    }
  });

  test('the rail holds at most two modules and the overflow joins the focus', () => {
    const modules = Array.from({ length: 5 }, () => moduleOf({ zone: 'rail' }));
    const layout = solveLiveLayout(modules);
    expect(layout.rail.length).toBe(LIVE_RAIL_MAX);
    expect(layout.focusColumns).toBe(8);
    expect(layout.focus.length).toBe(3);
  });

  test('without a rail the focus takes all twelve columns', () => {
    const layout = solveLiveLayout([moduleOf({ size: 'L' }), moduleOf({ size: 'M' })]);
    expect(layout.rail).toEqual([]);
    expect(layout.focusColumns).toBe(12);
    expect(layout.focus.map((p) => p.colSpan)).toEqual([4, 8]);
  });

  test('aged modules move to the shelf; pinned and locked ones never age', () => {
    const old = moduleOf({ turn: 0 });
    const pinned = moduleOf({ turn: 0, pinned: true });
    const locked = moduleOf({ turn: 0, locked: true });
    const aging = moduleOf({ turn: 10 - LIVE_AGING_TURNS });
    const fresh = moduleOf({ turn: 10 });
    const layout = solveLiveLayout([old, pinned, locked, aging, fresh], { canvasTurn: 10 });
    expect(layout.shelf.map((p) => p.id)).toEqual([old.id]);
    expect(layout.focus.find((p) => p.id === aging.id)?.state).toBe('aging');
    expect(layout.focus.find((p) => p.id === pinned.id)?.state).toBe('active');
    expect(effectiveState(locked, { canvasTurn: 10 })).toBe('active');
    expect(effectiveState(old, { canvasTurn: LIVE_SHELF_TURNS - 1 })).toBe('aging');
  });

  test('a locked canvas ages nothing', () => {
    const old = moduleOf({ turn: 0 });
    expect(effectiveState(old, { canvasTurn: 50, canvasLocked: true })).toBe('active');
  });

  test('with a canvas order the headline is its first module, and it never ages', () => {
    const head = moduleOf({ size: 'S', turn: 0 });
    const second = moduleOf({ size: 'M', turn: 9 });
    const layout = solveLiveLayout([second, head], { canvasTurn: 20, order: [head.id, second.id] });
    expect(layout.headline?.id).toBe(head.id);
    expect(layout.headline?.state).toBe('active');
    expect(layout.headline?.colSpan).toBe(12);
  });

  test('a module the canvas order lists keeps its slot when it updates', () => {
    const a = moduleOf();
    const b = moduleOf();
    const c = moduleOf();
    const order = [a.id, b.id, c.id];
    const before = solveLiveLayout([a, b, c], { order });
    const after = solveLiveLayout([a, { ...b, createdAt: new Date().toISOString(), seq: 999 }, c], {
      order,
    });
    expect(after.focus).toEqual(before.focus);
  });

  test('without an order the headline is the oldest XL, else the oldest narrative', () => {
    const brief = moduleOf({ archetype: 'narrative', size: 'L' });
    const later = moduleOf({ archetype: 'narrative', size: 'L' });
    expect(solveLiveLayout([later, brief]).headline?.id).toBe(brief.id);
    const xl = moduleOf({ size: 'XL' });
    const newerXl = moduleOf({ size: 'XL' });
    expect(solveLiveLayout([brief, newerXl, xl]).headline?.id).toBe(xl.id);
  });

  test('an updated module keeps its cell', () => {
    const a = moduleOf({ size: 'M' });
    const b = moduleOf({ size: 'M' });
    const c = moduleOf({ size: 'M' });
    const before = solveLiveLayout([a, b, c]);
    const updatedB = { ...b, turn: 9, seq: 99, updatedAt: new Date().toISOString(), title: 'New' };
    const after = solveLiveLayout([a, updatedB, c]);
    expect(after.focus.find((p) => p.id === b.id)).toEqual(before.focus.find((p) => p.id === b.id));
  });

  test('focus spans follow the size against the focus width', () => {
    expect(focusSpan('S', 12)).toBe(3);
    expect(focusSpan('XL', 12)).toBe(12);
    expect(focusSpan('S', 8)).toBe(4);
    expect(focusSpan('XL', 8)).toBe(8);
  });
});
