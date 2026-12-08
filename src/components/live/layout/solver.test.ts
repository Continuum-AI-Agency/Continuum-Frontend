import { describe, expect, test } from 'bun:test';
import type { LiveModule, LiveSize } from '@continuum/contracts';
import {
  isSeeded,
  sectionSpan,
  solveLiveStream,
  streamCount,
  streamOrder,
  streamProblems,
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
    origin: 'jaina',
    sessionRef: null,
    params: {},
    spec: { tool: 'home', args: {} },
    envelope: { status: 'pending', source: { surface: 'http' } },
    zone: 'focus',
    size: 'M',
    pinned: false,
    locked: false,
    state: 'active',
    turn: 1,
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
const STATES: LiveModule['state'][] = ['active', 'aging', 'shelved', 'removed'];

describe('solveLiveStream', () => {
  test('500 random canvases: sound, newest first, every non-removed module drawn once', () => {
    const next = random(11);
    for (let mix = 0; mix < 500; mix += 1) {
      const count = 1 + Math.floor(next() * 30);
      const modules = Array.from({ length: count }, () =>
        moduleOf({
          size: SIZES[Math.floor(next() * SIZES.length)] ?? 'M',
          state: STATES[Math.floor(next() * STATES.length)] ?? 'active',
          turn: Math.floor(next() * 9),
          origin: next() < 0.2 ? 'system' : 'jaina',
          pinned: next() < 0.1,
        }),
      );
      const order = next() < 0.5 ? modules.map((m) => m.id).reverse() : [];
      const stream = solveLiveStream(modules, order);
      expect(streamProblems(stream)).toEqual([]);
      const drawn = modules.filter((m) => m.state !== 'removed');
      expect(streamCount(stream)).toBe(drawn.length);
      expect(new Set(streamOrder(stream))).toEqual(new Set(drawn.map((m) => m.id)));
    }
  });

  test('the headline is the canvas order head, then sections newest turn first', () => {
    const head = moduleOf({ size: 'XL', origin: 'system', turn: 0 });
    const old = moduleOf({ turn: 2 });
    const newer = moduleOf({ turn: 5 });
    const newest = moduleOf({ turn: 7 });
    const stream = solveLiveStream(
      [old, newest, head, newer],
      [head.id, newest.id, newer.id, old.id],
    );
    expect(stream.headline).toBe(head.id);
    expect(stream.sections.map((section) => section.turn)).toEqual([7, 5, 2]);
  });

  test('the seeded modules form one "on open" section at the bottom', () => {
    const head = moduleOf({ size: 'XL', origin: 'system', turn: 0 });
    const seeded = [
      moduleOf({ origin: 'system', turn: 0 }),
      moduleOf({ origin: 'system', turn: 3 }),
    ];
    const asked = moduleOf({ turn: 4 });
    const stream = solveLiveStream([head, ...seeded, asked], [head.id]);
    expect(stream.sections.map((section) => section.key)).toEqual(['turn:4', 'open']);
    expect(
      stream.sections
        .at(-1)
        ?.placements.map((p) => p.id)
        .sort(),
    ).toEqual(seeded.map((m) => m.id).sort());
    expect(isSeeded(seeded[1] as LiveModule)).toBe(true);
  });

  test('nothing ages off: aging and shelved modules are drawn; removed ones are not', () => {
    const head = moduleOf({ size: 'XL', turn: 9 });
    const aging = moduleOf({ state: 'aging', turn: 1 });
    const shelved = moduleOf({ state: 'shelved', zone: 'shelf', turn: 1 });
    const removed = moduleOf({ state: 'removed', turn: 1 });
    const stream = solveLiveStream(
      [head, aging, shelved, removed],
      [head.id, aging.id, shelved.id, removed.id],
    );
    expect(streamOrder(stream)).toEqual([head.id, aging.id, shelved.id]);
  });

  test('inside a section the canvas order holds, and rows fill to the 12 columns', () => {
    const head = moduleOf({ size: 'XL', origin: 'system', turn: 0 });
    const a = moduleOf({ size: 'L', turn: 3 });
    const b = moduleOf({ size: 'M', turn: 3 });
    const c = moduleOf({ size: 'S', turn: 3 });
    const stream = solveLiveStream([c, b, head, a], [head.id, a.id, b.id, c.id]);
    const section = stream.sections[0];
    expect(section?.placements.map((p) => [p.id, p.row, p.col, p.colSpan])).toEqual([
      [a.id, 1, 1, 8],
      [b.id, 1, 9, 4],
      [c.id, 2, 1, 12],
    ]);
    expect(section?.rows).toEqual(['tall', 'short']);
  });

  test('a wide KPI strip reads in a short row; a wide chart keeps a tall one', () => {
    const head = moduleOf({ size: 'XL', origin: 'system', turn: 0 });
    const strip = moduleOf({ size: 'L', archetype: 'kpi_strip', turn: 4 });
    const chart = moduleOf({ size: 'XL', archetype: 'timeseries', turn: 4 });
    const stream = solveLiveStream([head, strip, chart], [head.id, strip.id, chart.id]);
    expect(stream.sections[0]?.rows).toEqual(['short', 'tall']);
  });

  test('two L modules with nothing small to pair share a row at 6 columns each', () => {
    const head = moduleOf({ size: 'XL', origin: 'system', turn: 0 });
    const a = moduleOf({ size: 'L', turn: 2 });
    const b = moduleOf({ size: 'L', turn: 2 });
    const section = solveLiveStream([a, b, head], [head.id, a.id, b.id]).sections[0];
    expect(section?.placements.map((p) => [p.row, p.colSpan])).toEqual([
      [1, 6],
      [1, 6],
    ]);
    expect(sectionSpan('L')).toBe(8);
    expect(sectionSpan('S')).toBe(3);
    expect(sectionSpan('XL')).toBe(12);
  });

  test('a section is named by its most recently updated module', () => {
    const early = moduleOf({ turn: 6, updatedAt: '2026-12-08T10:00:00.000Z' });
    const late = moduleOf({ turn: 6, updatedAt: '2026-12-08T11:00:00.000Z' });
    const section = solveLiveStream([early, late]).sections.find((s) => s.turn === 6);
    expect(section?.leadId).toBe(late.id);
    expect(section?.updatedAt).toBe('2026-12-08T11:00:00.000Z');
  });

  test('with no canvas order the oldest XL module, else the brief, is the headline', () => {
    const brief = moduleOf({ archetype: 'narrative', size: 'L' });
    const later = moduleOf({ size: 'M' });
    expect(solveLiveStream([later, brief]).headline).toBe(brief.id);
    const xl = moduleOf({ size: 'XL' });
    expect(solveLiveStream([brief, xl]).headline).toBe(xl.id);
  });
});
