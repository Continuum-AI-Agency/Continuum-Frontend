import { describe, expect, test } from 'bun:test';
import type { LiveModule, LiveSize } from '@continuum/contracts';
import type { FormPrefers } from '../forms/prefers';
import {
  contentSpan,
  fillRowEnds,
  isSeeded,
  type LiveContentOf,
  type LivePlacement,
  packSection,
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
  test('500 random canvases: sound, ordered, every non-removed module drawn once', () => {
    const next = random(11);
    const types = ['home-opportunities', 'paid-account-read', 'creative-dna', 'competitor-moves'];
    const archetypes: LiveModule['archetype'][] = ['ranked_list', 'timeseries', 'kpi_strip'];
    for (let mix = 0; mix < 500; mix += 1) {
      const count = 1 + Math.floor(next() * 30);
      const modules = Array.from({ length: count }, () =>
        moduleOf({
          type: types[Math.floor(next() * types.length)] ?? 'home-opportunities',
          archetype: archetypes[Math.floor(next() * archetypes.length)] ?? 'ranked_list',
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

  test('the page reads headline, key figures, protagonists, then named sections', () => {
    const brief = moduleOf({
      type: 'home-brief',
      archetype: 'narrative',
      origin: 'system',
      turn: 0,
    });
    const goal = moduleOf({ archetype: 'metric_hero', origin: 'system', turn: 0 });
    const asked = moduleOf({ type: 'paid-account-read', archetype: 'timeseries', turn: 4 });
    const older = moduleOf({ type: 'paid-account-read', archetype: 'table', size: 'L', turn: 2 });
    const content = moduleOf({ type: 'creative-dna', size: 'L', origin: 'system', turn: 0 });
    const rival = moduleOf({ type: 'competitor-moves', size: 'L', origin: 'system', turn: 0 });
    const ops = moduleOf({ type: 'watchman-tasks', origin: 'system', turn: 0 });
    const modules = [brief, goal, asked, older, content, rival, ops];
    const stream = solveLiveStream(
      modules,
      modules.map((m) => m.id),
    );
    expect(stream.headline).toBe(brief.id);
    expect(stream.latestTurn).toBe(4);
    expect(stream.sections.map((section) => section.key)).toEqual([
      'kpis',
      'lead',
      'family:content',
      'family:competition',
      'family:operations',
    ]);
    const ids = (key: string) =>
      stream.sections.find((section) => section.key === key)?.placements.map((p) => p.id);
    expect(ids('kpis')).toEqual([goal.id]);
    // The latest answer leads; one large module fills the protagonists up to two.
    expect(ids('lead')).toEqual([asked.id, older.id]);
  });

  test('the latest turn leads with up to three modules, whatever their size', () => {
    const head = moduleOf({ size: 'XL', origin: 'system', turn: 0 });
    const latest = [1, 2, 3, 4].map(() => moduleOf({ size: 'M', turn: 7 }));
    const big = moduleOf({ size: 'L', origin: 'system', turn: 0 });
    const modules = [head, ...latest, big];
    const lead = solveLiveStream(
      modules,
      modules.map((m) => m.id),
    ).sections.find((section) => section.kind === 'lead');
    expect(lead?.placements.map((p) => p.id)).toEqual(latest.slice(0, 3).map((m) => m.id));
  });

  test('with no turn on the canvas, pinned and large modules lead', () => {
    const head = moduleOf({ size: 'XL', origin: 'system', turn: 0 });
    const small = moduleOf({ size: 'M', origin: 'system', turn: 0 });
    const large = moduleOf({ size: 'L', origin: 'system', turn: 0 });
    const pinned = moduleOf({ size: 'XL', origin: 'system', turn: 0, pinned: true });
    const modules = [head, small, large, pinned];
    const stream = solveLiveStream(
      modules,
      modules.map((m) => m.id),
    );
    expect(stream.latestTurn).toBeNull();
    const lead = stream.sections.find((section) => section.kind === 'lead');
    expect(lead?.placements.map((p) => p.id)).toEqual([large.id, pinned.id]);
    expect(isSeeded(small)).toBe(true);
  });

  test('two short sections share one band; neither leaves a module alone in a row', () => {
    const head = moduleOf({ size: 'XL', origin: 'system', turn: 0 });
    const a = moduleOf({ type: 'creative-dna', size: 'M', origin: 'system', turn: 0 });
    const b = moduleOf({ type: 'competitor-ads', size: 'M', origin: 'system', turn: 0 });
    const c = moduleOf({ type: 'competitor-ads', size: 'S', origin: 'system', turn: 0 });
    const modules = [head, a, b, c];
    const stream = solveLiveStream(
      modules,
      modules.map((m) => m.id),
      () => null,
    );
    const [content, competition] = stream.sections;
    expect([content?.key, competition?.key]).toEqual(['family:content', 'family:competition']);
    expect(content?.band).toBe(competition?.band);
    // 4 + 7 natural columns; the one left over goes to the second, whose last module takes it.
    expect([content?.col, content?.columns, competition?.col, competition?.columns]).toEqual([
      1, 4, 5, 8,
    ]);
    expect(content?.placements.map((p) => p.colSpan)).toEqual([4]);
    expect(competition?.placements.map((p) => p.colSpan)).toEqual([4, 4]);
    expect(streamProblems(stream)).toEqual([]);
  });

  test('a section that needs a whole row keeps its own band', () => {
    const head = moduleOf({ size: 'XL', origin: 'system', turn: 0 });
    const a = moduleOf({ type: 'creative-dna', size: 'XL', origin: 'system', turn: 0 });
    const b = moduleOf({ type: 'creative-dna', size: 'XL', origin: 'system', turn: 0 });
    const c = moduleOf({ type: 'creative-dna', size: 'XL', origin: 'system', turn: 0 });
    const d = moduleOf({ type: 'competitor-ads', size: 'M', origin: 'system', turn: 0 });
    const modules = [head, a, b, c, d];
    const stream = solveLiveStream(
      modules,
      modules.map((m) => m.id),
      () => null,
    );
    const bands = stream.sections.map((section) => [section.key, section.band, section.columns]);
    expect(bands).toEqual([
      ['lead', 0, 12],
      ['family:content', 1, 12],
      ['family:competition', 2, 12],
    ]);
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

  test('a section is named by its most recently updated module', () => {
    const early = moduleOf({
      type: 'creative-dna',
      origin: 'system',
      turn: 0,
      updatedAt: '2026-12-08T10:00:00.000Z',
    });
    const late = moduleOf({
      type: 'creative-dna',
      origin: 'system',
      turn: 0,
      updatedAt: '2026-12-08T11:00:00.000Z',
    });
    const head = moduleOf({ size: 'XL', origin: 'system', turn: 0 });
    const section = solveLiveStream([head, early, late], [head.id]).sections.find(
      (s) => s.key === 'family:content',
    );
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

  test('a page that opens with a base tab conclusion lifts no module to head it', () => {
    const brief = moduleOf({ archetype: 'narrative', size: 'L' });
    const later = moduleOf({ size: 'M' });
    const stream = solveLiveStream([later, brief], [], undefined, { headline: false });
    expect(stream.headline).toBeNull();
    const placed = stream.sections.flatMap((section) => section.placements.map((cell) => cell.id));
    expect(placed.sort()).toEqual([brief.id, later.id].sort());
  });
});

describe('packSection', () => {
  test('the canvas order holds, and rows fill to the 12 columns', () => {
    const a = moduleOf({ size: 'L', turn: 3 });
    const b = moduleOf({ size: 'M', turn: 3 });
    const c = moduleOf({ size: 'S', turn: 3 });
    const section = packSection([a, b, c], () => null);
    expect(section.placements.map((p) => [p.id, p.row, p.col, p.colSpan])).toEqual([
      [a.id, 1, 1, 8],
      [b.id, 1, 9, 4],
      [c.id, 2, 1, 12],
    ]);
    expect(section.rows).toEqual(['tall', 'short']);
  });

  test('a wide KPI strip reads in a short row; a wide chart keeps a tall one', () => {
    const strip = moduleOf({ size: 'L', archetype: 'kpi_strip', turn: 4 });
    const chart = moduleOf({ size: 'XL', archetype: 'timeseries', turn: 4 });
    expect(packSection([strip, chart], () => null).rows).toEqual(['short', 'tall']);
  });

  test('a row of modules that draw in flow is as tall as they draw (fit); a chart beside them keeps its row', () => {
    const ready = { status: 'ready', data: {}, source: { surface: 'http' } } as const;
    const strip = moduleOf({ size: 'XL', archetype: 'kpi_strip', envelope: ready, turn: 4 });
    const alert = moduleOf({ size: 'M', archetype: 'alert', envelope: ready, turn: 4 });
    const week = moduleOf({ size: 'L', archetype: 'calendar', envelope: ready, turn: 4 });
    const chart = moduleOf({ size: 'M', archetype: 'timeseries', envelope: ready, turn: 4 });
    const feed = moduleOf({ size: 'L', archetype: 'feed', envelope: ready, turn: 4 });
    const section = packSection([strip, alert, week, chart, feed], () => null);
    expect(section.rows).toEqual(['fit', 'fit', 'tall']);
    const flowOf = new Map(section.placements.map((p) => [p.id, p.flow ?? false]));
    expect([strip, alert, week, chart, feed].map((m) => flowOf.get(m.id))).toEqual([
      true,
      true,
      true,
      false,
      true,
    ]);
  });

  test('a media grid split into groups draws as tall as its groups; an ungrouped one keeps its row', () => {
    const tiles = (groups?: unknown) =>
      ({
        status: 'ready',
        data: { orderedBy: 'x', items: [], ...(groups ? { groups } : {}) },
        source: { surface: 'http' },
      }) as const;
    const grouped = moduleOf({
      size: 'XL',
      archetype: 'media_grid',
      envelope: tiles([{ key: 'a', label: 'A', tone: 'good' }]),
      turn: 4,
    });
    const plain = moduleOf({ size: 'XL', archetype: 'media_grid', envelope: tiles(), turn: 4 });
    const section = packSection([grouped, plain], () => null);
    expect(section.rows).toEqual(['fit', 'tall']);
  });

  test('a flow archetype still waiting for its read keeps a fixed row (its placeholder fills it)', () => {
    const strip = moduleOf({ size: 'XL', archetype: 'kpi_strip', turn: 4 });
    const section = packSection([strip], () => null);
    expect(section.rows).toEqual(['short']);
    expect(section.placements[0]?.flow).toBeUndefined();
  });

  test('two L modules with nothing small to pair share a row at 6 columns each', () => {
    const a = moduleOf({ size: 'L', turn: 2 });
    const b = moduleOf({ size: 'L', turn: 2 });
    const section = packSection([a, b], () => null);
    expect(section.placements.map((p) => [p.row, p.colSpan])).toEqual([
      [1, 6],
      [1, 6],
    ]);
    expect(sectionSpan('L')).toBe(8);
    expect(sectionSpan('S')).toBe(3);
    expect(sectionSpan('XL')).toBe(12);
  });

  test('a narrower section packs into its own columns', () => {
    const a = moduleOf({ size: 'M', turn: 2 });
    const b = moduleOf({ size: 'S', turn: 2 });
    const section = packSection([a, b], () => null, 8);
    expect(section.placements.map((p) => [p.row, p.col, p.colSpan])).toEqual([
      [1, 1, 4],
      [1, 5, 4],
    ]);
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

describe('packSection sizes modules by their content', () => {
  test('an L whose content needs four columns takes four; an M never grows past four', () => {
    const bars = moduleOf({ size: 'L', turn: 3 });
    const line = moduleOf({ type: UNLISTED, size: 'M', turn: 3 });
    const section = packSection(
      [bars, line],
      contentBy([
        [bars, need(4, 'y')],
        [line, need(12, 'x')],
      ]),
    );
    // The line grows across, so the row's leftover four columns go to it: the bars keep four.
    expect(cells(section.placements)).toEqual([
      [1, 1, 4],
      [1, 5, 8],
    ]);
  });

  test('a resized module keeps the size it was given whatever its content', () => {
    const wide = moduleOf({ size: 'XL', turn: 3 });
    const section = packSection([wide], contentBy([[wide, need(4, 'none')]]));
    expect(cells(section.placements)).toEqual([[1, 1, 12]]);
    expect(section.rows).toEqual(['tall']);
  });

  test('a row is tall only when something in it needs the height', () => {
    const line = moduleOf({ size: 'L', archetype: 'timeseries', turn: 4 });
    const list = moduleOf({ type: UNLISTED, size: 'M', turn: 4 });
    const shortRow = packSection(
      [line, list],
      contentBy([
        [line, need(8, 'x')],
        [list, need(4, 'y')],
      ]),
    );
    expect(shortRow.rows).toEqual(['short']);
    expect(shortRow.placements.map((p) => p.tall)).toEqual([false, false]);

    const tallRow = packSection(
      [line, list],
      contentBy([
        [line, need(8, 'x')],
        [list, need(4, 'y', true)],
      ]),
    );
    expect(tallRow.rows).toEqual(['tall']);
    expect(tallRow.placements.map((p) => p.tall)).toEqual([false, true]);
  });

  test('a typical canvas: content-sized against size labels', () => {
    const strip = moduleOf({ size: 'L', archetype: 'kpi_strip', turn: 5 });
    const trend = moduleOf({ size: 'L', archetype: 'timeseries', turn: 5 });
    const ranking = moduleOf({ size: 'L', archetype: 'ranked_list', turn: 5 });
    const donut = moduleOf({ type: UNLISTED, size: 'M', archetype: 'breakdown', turn: 5 });
    const table = moduleOf({ size: 'L', archetype: 'table', turn: 5 });
    const hero = moduleOf({ type: UNLISTED, size: 'S', archetype: 'metric_hero', turn: 5 });
    const modules = [strip, trend, ranking, donut, table, hero];

    const before = packSection(modules, () => null);
    expect(cells(before.placements)).toEqual([
      [1, 1, 6],
      [1, 7, 6],
      [2, 1, 6],
      [2, 7, 6],
      [3, 1, 6],
      [3, 7, 6],
    ]);
    expect(before.rows).toEqual(['tall', 'tall', 'tall']);

    const after = packSection(
      modules,
      contentBy([
        [strip, need(6, 'none', false, 4)],
        [trend, need(6, 'x', false, 4)],
        [ranking, need(4, 'y', false, 4)],
        [donut, need(4, 'none')],
        [table, need(12, 'x', true, 4)],
      ]),
    );
    expect(cells(after.placements)).toEqual([
      [1, 1, 6],
      [1, 7, 6],
      [2, 1, 4],
      [2, 5, 4],
      [3, 1, 12],
      [2, 9, 4],
    ]);
    expect(after.rows).toEqual(['short', 'short', 'tall']);
  });
});

describe('solveLiveStream with content sizes', () => {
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
        for (const used of rows.values()) expect(used).toBe(section.columns);
      }
    }
  });
});

describe('solveLiveStream with cells beside a module', () => {
  const seeded = (overrides: Partial<LiveModule> = {}) =>
    moduleOf({ origin: 'system', turn: 0, archetype: 'table', ...overrides });

  test('a cell goes right after its module, in its section, and moves no other module', () => {
    const [a, b, c] = [seeded(), seeded(), seeded()];
    const figure = moduleOf({ archetype: 'metric_hero', size: 'S' });
    const cell = seeded({ id: 'cell-1', locked: true });
    const kpiCell = seeded({ id: 'cell-2', locked: true });
    const modules = [a, b, c, figure] as LiveModule[];
    const order = modules.map((module) => module.id);
    const beside = new Map([
      ['cell-1', b?.id as string],
      ['cell-2', figure.id],
    ]);
    const plain = solveLiveStream(modules, order, () => null, { headline: false });
    const stream = solveLiveStream([...modules, cell, kpiCell], order, () => null, { headline: false, beside });
    const sectionOf = (s: typeof stream, id: string) =>
      s.sections.find((section) => section.placements.some((p) => p.id === id))?.key;
    const reading = streamOrder(stream);
    expect(reading.indexOf('cell-1')).toBe(reading.indexOf(b?.id as string) + 1);
    expect(sectionOf(stream, 'cell-1')).toBe(sectionOf(stream, b?.id as string));
    expect(sectionOf(stream, 'cell-2')).toBe('kpis');
    for (const id of order) expect(sectionOf(stream, id)).toBe(sectionOf(plain, id) as string);
    expect(streamProblems(stream)).toEqual([]);
  });

  test('a cell beside the headline opens the first section; one beside no drawn module is left out', () => {
    const [head, other] = [seeded({ size: 'XL' }), seeded()];
    const modules = [head, other] as LiveModule[];
    const order = modules.map((module) => module.id);
    const stream = solveLiveStream(
      [...modules, seeded({ id: 'by-head' }), seeded({ id: 'by-none' })],
      order,
      () => null,
      { beside: new Map([['by-head', head?.id as string], ['by-none', 'not-on-canvas']]) },
    );
    expect(stream.headline).toBe(head?.id as string);
    expect(streamOrder(stream)).toEqual([head?.id, 'by-head', other?.id]);
    expect(streamCount(stream)).toBe(3);
  });
});
