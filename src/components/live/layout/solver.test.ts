import { describe, expect, test } from 'bun:test';
import type { LiveModule, LiveSize } from '@continuum/contracts';
import type { FormPrefers } from '../forms/prefers';
import {
  contentSpan,
  fillRowEnds,
  isSeeded,
  type LiveContentOf,
  type LivePlacement,
  sectionSpan,
  sizedByContent,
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

/** A catalog type no entry has: the module is sized by its content unless a person placed it. */
const UNLISTED = 'test-unlisted-type';

const need = (
  idealCols: number,
  grows: FormPrefers['grows'],
  tall = false,
  minCols = 3,
): FormPrefers => ({ minCols, idealCols, grows, tall });

/** Content sizes by module id; every other module's content is unknown. */
function contentBy(entries: [LiveModule, FormPrefers][]): LiveContentOf {
  const byId = new Map(entries.map(([module, size]) => [module.id, size]));
  return (module) => byId.get(module.id) ?? null;
}

const cells = (placements: readonly LivePlacement[] | undefined) =>
  (placements ?? []).map((p) => [p.row, p.col, p.colSpan]);

describe('sizedByContent', () => {
  test('a module at its catalog size, or unlisted and placed by an agent, is sized by content', () => {
    // home-opportunities is an L in the catalog.
    expect(sizedByContent(moduleOf({ size: 'L' }))).toBe(true);
    expect(sizedByContent(moduleOf({ type: UNLISTED, size: 'M', origin: 'jaina' }))).toBe(true);
    expect(sizedByContent(moduleOf({ type: UNLISTED, size: 'M', origin: 'system' }))).toBe(true);
  });

  test('a resized, locked, or person-placed unlisted module keeps its size', () => {
    expect(sizedByContent(moduleOf({ size: 'XL' }))).toBe(false);
    expect(sizedByContent(moduleOf({ size: 'L', locked: true }))).toBe(false);
    expect(sizedByContent(moduleOf({ type: UNLISTED, size: 'M', origin: 'user' }))).toBe(false);
  });
});

describe('contentSpan', () => {
  test('shrinks to the content, never grows past the size asked for', () => {
    expect(contentSpan(8, need(4, 'y'))).toBe(4);
    expect(contentSpan(4, need(12, 'x'))).toBe(4);
    expect(contentSpan(8, null)).toBe(8);
  });
});

describe('fillRowEnds with a stretch rule', () => {
  const at = (id: string, col: number, colSpan: number, row = 1): LivePlacement => ({
    id,
    col,
    colSpan,
    row,
    rowSpan: 1,
  });

  test('the leftover goes to the rightmost module that grows across, the rest shift right', () => {
    const filled = fillRowEnds([at('line', 1, 4), at('donut', 5, 4)], 12, (id) => id === 'line');
    expect(filled.map((p) => [p.id, p.col, p.colSpan])).toEqual([
      ['line', 1, 8],
      ['donut', 9, 4],
    ]);
  });

  test('with nothing that grows across, the row shares the leftover out evenly', () => {
    const filled = fillRowEnds([at('a', 1, 4), at('b', 5, 3)], 12, () => false);
    expect(filled.map((p) => [p.id, p.col, p.colSpan])).toEqual([
      ['a', 1, 6],
      ['b', 7, 6],
    ]);
  });

  test('without a rule the last module takes the leftover, as before', () => {
    const filled = fillRowEnds([at('a', 1, 4), at('b', 5, 3)], 12);
    expect(filled.map((p) => [p.id, p.col, p.colSpan])).toEqual([
      ['a', 1, 4],
      ['b', 5, 8],
    ]);
  });
});

describe('solveLiveStream sizes modules by their content', () => {
  const head = () => moduleOf({ size: 'XL', origin: 'system', turn: 0 });

  test('an L whose content needs four columns takes four; an M never grows past four', () => {
    const h = head();
    const bars = moduleOf({ size: 'L', turn: 3 });
    const line = moduleOf({ type: UNLISTED, size: 'M', turn: 3 });
    const stream = solveLiveStream(
      [h, bars, line],
      [h.id, bars.id, line.id],
      contentBy([
        [bars, need(4, 'y')],
        [line, need(12, 'x')],
      ]),
    );
    // The line grows across, so the row's leftover four columns go to it: the bars keep four.
    expect(cells(stream.sections[0]?.placements)).toEqual([
      [1, 1, 4],
      [1, 5, 8],
    ]);
    expect(stream.headline).toBe(h.id);
  });

  test('a resized module keeps the size it was given whatever its content', () => {
    const h = head();
    const wide = moduleOf({ size: 'XL', turn: 3 });
    const stream = solveLiveStream(
      [h, wide],
      [h.id, wide.id],
      contentBy([[wide, need(4, 'none')]]),
    );
    expect(cells(stream.sections[0]?.placements)).toEqual([[1, 1, 12]]);
    expect(stream.sections[0]?.rows).toEqual(['tall']);
  });

  test('a row is tall only when something in it needs the height', () => {
    const h = head();
    const line = moduleOf({ size: 'L', archetype: 'timeseries', turn: 4 });
    const list = moduleOf({ type: UNLISTED, size: 'M', turn: 4 });
    const shortRow = solveLiveStream(
      [h, line, list],
      [h.id, line.id, list.id],
      contentBy([
        [line, need(8, 'x')],
        [list, need(4, 'y')],
      ]),
    );
    expect(shortRow.sections[0]?.rows).toEqual(['short']);
    expect(shortRow.sections[0]?.placements.map((p) => p.tall)).toEqual([false, false]);

    const tallRow = solveLiveStream(
      [h, line, list],
      [h.id, line.id, list.id],
      contentBy([
        [line, need(8, 'x')],
        [list, need(4, 'y', true)],
      ]),
    );
    expect(tallRow.sections[0]?.rows).toEqual(['tall']);
    expect(tallRow.sections[0]?.placements.map((p) => p.tall)).toEqual([false, true]);
  });

  test('a typical canvas: content-sized against size labels', () => {
    const h = head();
    const strip = moduleOf({ size: 'L', archetype: 'kpi_strip', turn: 5 });
    const trend = moduleOf({ size: 'L', archetype: 'timeseries', turn: 5 });
    const ranking = moduleOf({ size: 'L', archetype: 'ranked_list', turn: 5 });
    const donut = moduleOf({ type: UNLISTED, size: 'M', archetype: 'breakdown', turn: 5 });
    const table = moduleOf({ size: 'L', archetype: 'table', turn: 5 });
    const hero = moduleOf({ type: UNLISTED, size: 'S', archetype: 'metric_hero', turn: 5 });
    const modules = [h, strip, trend, ranking, donut, table, hero];
    const order = modules.map((m) => m.id);

    const before = solveLiveStream(modules, order, () => null).sections[0];
    expect(cells(before?.placements)).toEqual([
      [1, 1, 6],
      [1, 7, 6],
      [2, 1, 6],
      [2, 7, 6],
      [3, 1, 6],
      [3, 7, 6],
    ]);
    expect(before?.rows).toEqual(['tall', 'tall', 'tall']);

    const after = solveLiveStream(
      modules,
      order,
      contentBy([
        [strip, need(6, 'none', false, 4)],
        [trend, need(6, 'x', false, 4)],
        [ranking, need(4, 'y', false, 4)],
        [donut, need(4, 'none')],
        [table, need(12, 'x', true, 4)],
      ]),
    ).sections[0];
    expect(cells(after?.placements)).toEqual([
      [1, 1, 6],
      [1, 7, 6],
      [2, 1, 4],
      [2, 5, 4],
      [3, 1, 12],
      [2, 9, 4],
    ]);
    expect(after?.rows).toEqual(['short', 'short', 'tall']);
  });

  test('500 random canvases with random content: sound and deterministic', () => {
    const next = random(23);
    const grows: FormPrefers['grows'][] = ['x', 'y', 'both', 'none'];
    for (let mix = 0; mix < 500; mix += 1) {
      const count = 1 + Math.floor(next() * 20);
      const sized: [LiveModule, FormPrefers][] = [];
      const modules = Array.from({ length: count }, () => {
        const module = moduleOf({
          type: next() < 0.5 ? UNLISTED : 'home-opportunities',
          size: SIZES[Math.floor(next() * SIZES.length)] ?? 'M',
          turn: Math.floor(next() * 4),
          origin: next() < 0.2 ? 'user' : 'jaina',
        });
        if (next() < 0.7) {
          sized.push([
            module,
            need(
              [3, 4, 6, 8, 12][Math.floor(next() * 5)] ?? 4,
              grows[Math.floor(next() * grows.length)] ?? 'x',
              next() < 0.3,
            ),
          ]);
        }
        return module;
      });
      const contentOf = contentBy(sized);
      const stream = solveLiveStream(modules, [], contentOf);
      expect(streamProblems(stream)).toEqual([]);
      expect(streamCount(stream)).toBe(modules.length);
      expect(solveLiveStream(modules, [], contentOf)).toEqual(stream);
      for (const section of stream.sections) {
        const rows = new Map<number, number>();
        for (const p of section.placements) rows.set(p.row, (rows.get(p.row) ?? 0) + p.colSpan);
        for (const used of rows.values()) expect(used).toBe(12);
      }
    }
  });
});
