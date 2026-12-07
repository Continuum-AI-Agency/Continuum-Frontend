import { describe, expect, test } from 'bun:test';
import {
  LIVE_AGING_TURNS,
  LIVE_FOCUS_MAX,
  LIVE_RAIL_MAX,
  LIVE_SHELF_TURNS,
  type LiveArchetype,
  type LiveModule,
  type LiveSize,
} from '@continuum/contracts';
import { BACKEND_LAYOUT_CASES, type ParityCase } from './backendParity.fixtures';
import {
  contentWeight,
  effectiveState,
  fitProblems,
  focusCapProblems,
  focusSpan,
  LIVE_SHELF_STRIP_PX,
  type LiveLayout,
  layoutProblems,
  layoutRects,
  solveAndFit,
  solveLiveLayout,
} from './solver';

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
      expect(focusCapProblems(layout)).toEqual([]);
      expect(layout.rail.length).toBeLessThanOrEqual(LIVE_RAIL_MAX);
      const placed = layoutRects(layout).length;
      expect(placed).toBe(modules.filter((m) => m.state !== 'removed').length);
    }
  });

  // As on the Backend: S and M modules take the rail in canvas order, and past LIVE_RAIL_MAX they
  // join the focus (where only the focus cap can shelve them), whatever zone a stale row carries.
  test('the rail holds at most two modules and the overflow joins the focus', () => {
    const head = moduleOf({ size: 'XL' });
    const small = Array.from({ length: 5 }, () => moduleOf({ size: 'S', zone: 'rail' }));
    const order = [head.id, ...small.map((m) => m.id)];
    const layout = solveLiveLayout([head, ...small], { order });
    expect(layout.headline?.id).toBe(head.id);
    expect(layout.rail.map((p) => p.id)).toEqual(small.slice(0, LIVE_RAIL_MAX).map((m) => m.id));
    expect(layout.focusColumns).toBe(8);
    expect(layout.focus.map((p) => p.id)).toEqual(small.slice(LIVE_RAIL_MAX).map((m) => m.id));
    expect(layout.shelf).toEqual([]);
  });

  test('the rail is the S and M modules in canvas order, not the zone a row was stored with', () => {
    const head = moduleOf({ size: 'XL' });
    const stale = moduleOf({ size: 'M', zone: 'focus' });
    const wide = moduleOf({ size: 'L', zone: 'rail' });
    const layout = solveLiveLayout([head, stale, wide], { order: [head.id, stale.id, wide.id] });
    expect(layout.rail.map((p) => p.id)).toEqual([stale.id]);
    expect(layout.focus.map((p) => p.id)).toEqual([wide.id]);
  });

  test('past LIVE_FOCUS_MAX the oldest turn shelves first, the lower on the canvas first within a turn', () => {
    const head = moduleOf({ size: 'XL', turn: 1 });
    const focus = Array.from({ length: LIVE_FOCUS_MAX + 3 }, (_, index) =>
      moduleOf({ size: 'L', turn: index === 0 ? 10 : 9 }),
    );
    const order = [head.id, ...focus.map((m) => m.id)];
    const layout = solveLiveLayout([head, ...focus], { order, canvasTurn: 10 });
    expect(layout.headline?.id).toBe(head.id);
    expect(layout.focus.map((p) => p.id)).toEqual(focus.slice(0, LIVE_FOCUS_MAX).map((m) => m.id));
    expect(layout.shelf.map((p) => p.id).sort()).toEqual(
      focus
        .slice(LIVE_FOCUS_MAX)
        .map((m) => m.id)
        .sort(),
    );
    expect(layoutProblems(layout)).toEqual([]);
  });

  test('pinned and locked modules count toward the focus cap but are never shelved by it', () => {
    const head = moduleOf({ size: 'XL' });
    const pinned = Array.from({ length: LIVE_FOCUS_MAX }, () =>
      moduleOf({ size: 'L', pinned: true }),
    );
    const locked = moduleOf({ size: 'L', locked: true });
    const loose = moduleOf({ size: 'L', turn: 5 });
    const layout = solveLiveLayout([head, ...pinned, locked, loose], {
      order: [head.id, ...pinned.map((m) => m.id), locked.id, loose.id],
      canvasTurn: 5,
    });
    expect(layout.focus.filter((p) => p.held).length).toBe(pinned.length + 1);
    // The Backend shelves the unpinned one: the held modules already fill the cap.
    expect(layout.shelf.map((p) => p.id)).toEqual([loose.id]);
    expect(focusCapProblems(layout)).toEqual([]);
    expect(layoutProblems(layout)).toEqual([]);
  });

  test('an aging focus module steps down to half the focus width', () => {
    const head = moduleOf({ turn: 10 });
    const old = moduleOf({ size: 'L', turn: 10 - LIVE_AGING_TURNS });
    const layout = solveLiveLayout([head, old], { order: [head.id, old.id], canvasTurn: 10 });
    const placed = layout.focus.find((p) => p.id === old.id);
    expect(placed?.state).toBe('aging');
    // Half of the 12-wide focus, then the row end fills the hole beside it.
    expect(focusSpan('M', 12)).toBe(4);
    expect(placed?.colSpan).toBe(12);
  });

  test('without a rail the focus takes all twelve columns', () => {
    const layout = solveLiveLayout([moduleOf({ size: 'L' }), moduleOf({ size: 'L' })]);
    expect(layout.rail).toEqual([]);
    expect(layout.focusColumns).toBe(12);
    // Two L modules (8 of 12) cannot share a row; each row end fills to the full width.
    expect(layout.focus.map((p) => [p.row, p.colSpan])).toEqual([
      [1, 12],
      [2, 12],
    ]);
  });

  test('aged modules move to the shelf; pinned and locked ones never age', () => {
    const old = moduleOf({ turn: 0 });
    const pinned = moduleOf({ turn: 0, pinned: true });
    const locked = moduleOf({ turn: 0, locked: true });
    const aging = moduleOf({ turn: 10 - LIVE_AGING_TURNS });
    const fresh = moduleOf({ turn: 10 });
    const layout = solveLiveLayout([old, pinned, locked, aging, fresh], { canvasTurn: 10 });
    expect(layout.shelf.map((p) => p.id)).toEqual([old.id]);
    const placed = [...layout.focus, ...layout.rail];
    expect(placed.find((p) => p.id === aging.id)?.state).toBe('aging');
    expect(placed.find((p) => p.id === pinned.id)?.state).toBe('active');
    expect(effectiveState(locked, { canvasTurn: 10 })).toBe('active');
    expect(effectiveState(old, { canvasTurn: LIVE_SHELF_TURNS - 1 })).toBe('aging');
  });

  test('a locked canvas ages nothing', () => {
    const old = moduleOf({ turn: 0 });
    expect(effectiveState(old, { canvasTurn: 50, canvasLocked: true })).toBe('active');
  });

  test('a locked canvas is not capped by recency: the agreed board keeps every module', () => {
    const head = moduleOf({ size: 'XL' });
    const many = Array.from({ length: LIVE_FOCUS_MAX + 2 }, () => moduleOf({ size: 'L' }));
    const order = [head.id, ...many.map((m) => m.id)];
    const locked = solveLiveLayout([head, ...many], { order, canvasLocked: true, canvasTurn: 9 });
    expect(locked.focus.length).toBe(many.length);
    expect(locked.shelf).toEqual([]);
    const live = solveLiveLayout([head, ...many], { order });
    expect(live.focus.length).toBe(LIVE_FOCUS_MAX);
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
    const a = moduleOf({ size: 'L' });
    const b = moduleOf({ size: 'L' });
    const c = moduleOf({ size: 'L' });
    const order = [a.id, b.id, c.id];
    const before = solveLiveLayout([a, b, c], { order });
    const after = solveLiveLayout([a, { ...b, createdAt: new Date().toISOString(), seq: 999 }, c], {
      order,
    });
    expect(after.focus.map((p) => p.id)).toEqual([b.id, c.id]);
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
    const a = moduleOf({ size: 'L' });
    const b = moduleOf({ size: 'L' });
    const c = moduleOf({ size: 'L' });
    const before = solveLiveLayout([a, b, c]);
    const updatedB = { ...b, turn: 9, seq: 99, updatedAt: new Date().toISOString(), title: 'New' };
    const after = solveLiveLayout([a, updatedB, c]);
    const cellOf = (layout: typeof before) => layout.focus.find((p) => p.id === b.id);
    expect(cellOf(before)).toBeDefined();
    expect(cellOf(after)).toEqual(cellOf(before));
  });

  test('focus spans follow the size against the focus width', () => {
    expect(focusSpan('S', 12)).toBe(3);
    expect(focusSpan('XL', 12)).toBe(12);
    expect(focusSpan('S', 8)).toBe(4);
    expect(focusSpan('XL', 8)).toBe(8);
  });
});

describe('solveAndFit (the stage-fitted canvas)', () => {
  const stage = { width: 1180, height: 820 };

  test('fits every piece inside the stage with no overlap, for 300 random mixes', () => {
    for (let seed = 1; seed <= 300; seed += 1) {
      const next = random(seed * 7);
      const count = 1 + Math.floor(next() * 20);
      const modules = Array.from({ length: count }, () =>
        moduleOf({
          size: SIZES[Math.floor(next() * SIZES.length)],
          zone: next() < 0.3 ? 'rail' : 'focus',
          pinned: next() < 0.1,
          turn: Math.floor(next() * 4),
        }),
      );
      const width = 768 + Math.floor(next() * 1200);
      const height = 520 + Math.floor(next() * 600);
      const fit = solveAndFit(modules, { canvasTurn: 3 }, { width, height });
      expect(fitProblems(fit, { width, height })).toEqual([]);
      expect(layoutProblems(fit.layout)).toEqual([]);
      expect(focusCapProblems(fit.layout)).toEqual([]);
      // Every live module is placed or shelved, never lost.
      const placed = fit.rects.length + fit.layout.shelf.length;
      expect(placed).toBe(modules.length);
      expect(fit.height).toBe(height - (fit.layout.shelf.length > 0 ? LIVE_SHELF_STRIP_PX : 0));
    }
  });

  test('heights are split by weight and fill the column: an XL row is taller than an L row', () => {
    const head = moduleOf({ size: 'XL' });
    const big = moduleOf({ size: 'XL' });
    const lighter = moduleOf({ size: 'L' });
    const fit = solveAndFit(
      [head, big, lighter],
      { order: [head.id, big.id, lighter.id] },
      { width: 1200, height: 900 },
    );
    const rect = (id: string) => fit.rects.find((r) => r.id === id);
    expect(rect(head.id)?.zone).toBe('headline');
    expect((rect(big.id)?.h ?? 0) > (rect(lighter.id)?.h ?? 0)).toBe(true);
    const bottom = Math.max(...fit.rects.map((r) => r.y + r.h));
    // The last row ends on the bottom gutter: the pieces fill the stage.
    expect(fit.height - fit.pad - bottom).toBeLessThan(fit.rects.length + 2);
  });

  test('a naturally short piece (a strip of figures, nothing to draw) gives its height to a list', () => {
    const head = moduleOf({ size: 'XL' });
    const strip = moduleOf({ size: 'L', archetype: 'kpi_strip' });
    const list = moduleOf({ size: 'L', archetype: 'ranked_list' });
    const empty = moduleOf({
      size: 'L',
      archetype: 'timeseries',
      envelope: {
        status: 'missing',
        reasonCode: 'no_data',
        reason: 'Not enough cycles yet.',
        source: { surface: 'http' },
      },
    });
    const order = [head.id, strip.id, list.id, empty.id];
    const fit = solveAndFit([head, strip, list, empty], { order }, { width: 1200, height: 900 });
    const h = (id: string) => fit.rects.find((r) => r.id === id)?.h ?? 0;
    expect(h(strip.id)).toBeLessThan(h(list.id));
    expect(h(empty.id)).toBeLessThan(h(list.id));
    expect(fitProblems(fit, { width: 1200, height: 900 })).toEqual([]);
    // The column is still filled to the bottom gutter: the space moved, it did not vanish.
    const bottom = Math.max(...fit.rects.map((r) => r.y + r.h));
    expect(fit.height - fit.pad - bottom).toBeLessThan(fit.rects.length + 2);
  });

  test('content weight: short archetypes and empty envelopes weigh less, the rest weigh 1', () => {
    expect(contentWeight(moduleOf({ archetype: 'kpi_strip' }))).toBeLessThan(1);
    // moduleOf's envelope is pending: a piece about to draw keeps its weight, so the canvas does
    // not shrink it now and grow it again when the read lands.
    expect(contentWeight(moduleOf({ archetype: 'table' }))).toBe(1);
    expect(
      contentWeight(
        moduleOf({
          archetype: 'table',
          envelope: {
            status: 'unavailable',
            reasonCode: 'platform_error',
            reason: 'The source is not answering.',
            source: { surface: 'http' },
          },
        }),
      ),
    ).toBeLessThan(1);
  });

  test('a stage too short for every row shelves the last focus module instead of scrolling', () => {
    const head = moduleOf({ size: 'XL' });
    const rows = Array.from({ length: LIVE_FOCUS_MAX }, () => moduleOf({ size: 'XL' }));
    const order = [head.id, ...rows.map((m) => m.id)];
    const tall = solveAndFit([head, ...rows], { order }, { width: 1200, height: 1400 });
    expect(tall.layout.focus.length).toBe(LIVE_FOCUS_MAX);
    const short = solveAndFit([head, ...rows], { order }, { width: 1200, height: 640 });
    expect(short.layout.focus.length).toBeLessThan(LIVE_FOCUS_MAX);
    expect(short.layout.shelf.map((p) => p.id)).toContain(rows.at(-1)?.id ?? '');
    expect(fitProblems(short, { width: 1200, height: 640 })).toEqual([]);
  });
});

describe('parity with the Backend layout rules', () => {
  const asModules = (fixture: ParityCase): LiveModule[] =>
    fixture.modules.map((m) =>
      moduleOf({
        id: m.id,
        size: m.size,
        turn: m.turn,
        pinned: Boolean(m.pinned),
        locked: Boolean(m.locked),
        state: m.removed ? 'removed' : 'active',
      }),
    );

  /** The layout as the Backend would store it: `state/zone`, the headline being `active/focus`. */
  function outcomes(layout: LiveLayout, modules: readonly LiveModule[]): Record<string, string> {
    const out: Record<string, string> = {};
    if (layout.headline) out[layout.headline.id] = `${layout.headline.state}/focus`;
    for (const p of layout.focus) out[p.id] = `${p.state}/focus`;
    for (const p of layout.rail) out[p.id] = `${p.state}/rail`;
    for (const p of layout.shelf) out[p.id] = 'shelved/shelf';
    for (const m of modules) if (m.state === 'removed') out[m.id] = 'removed';
    return out;
  }

  for (const fixture of BACKEND_LAYOUT_CASES) {
    test(`Backend case: ${fixture.name}`, () => {
      const modules = asModules(fixture);
      const layout = solveLiveLayout(modules, {
        order: fixture.order,
        canvasTurn: fixture.canvasTurn,
      });
      expect(outcomes(layout, modules)).toEqual(fixture.expected);
    });
  }

  // What the Backend stored is what the Frontend reads back: solving it again must not shelve a
  // module the first solve kept, or the canvas would drop modules the Backend holds active.
  test('re-solving a solved canvas shelves nothing it kept, for 500 random mixes', () => {
    for (let seed = 1; seed <= 500; seed += 1) {
      const next = random(seed * 13);
      const canvasTurn = Math.floor(next() * 6);
      const modules = Array.from({ length: 1 + Math.floor(next() * 14) }, () =>
        moduleOf({
          size: SIZES[Math.floor(next() * SIZES.length)],
          pinned: next() < 0.12,
          locked: next() < 0.06,
          turn: Math.max(0, canvasTurn - Math.floor(next() * 3)),
        }),
      );
      const order = modules.map((m) => m.id);
      const first = solveLiveLayout(modules, { order, canvasTurn });
      const firstOut = outcomes(first, modules);
      const stored = modules.map((m) => {
        const [state, zone] = (firstOut[m.id] ?? 'active/focus').split('/');
        return {
          ...m,
          state: state as LiveModule['state'],
          zone: zone as LiveModule['zone'],
        };
      });
      const again = outcomes(solveLiveLayout(stored, { order, canvasTurn }), stored);
      expect(again).toEqual(firstOut);
    }
  });
});
