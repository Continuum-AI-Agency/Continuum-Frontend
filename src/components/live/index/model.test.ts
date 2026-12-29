// A tab's index, as a pure model: its sections and their order, the rows' right side (counts,
// time), the parts' states, the reader's questions newest first, the collapse of a long group,
// "aquí", and Ejecutar's sections. Invented modules only (the shell's synthetic fixture).

import { describe, expect, it } from 'bun:test';
import { LIVE_RECOMMENDED_ACTIONS_TYPE, type LiveModule } from '@continuum/contracts';
import { type LiveStream, type LiveStreamSection, solveLiveStream } from '../layout/solver';
import { liveModule, moduleId } from '../shell/__fixtures__/canvas';
import {
  allRows,
  buildCanvasIndex,
  buildExecuteIndex,
  type CanvasLayerIndex,
  currentRowKey,
  type ExecuteIndexInput,
  rowStateOf,
  shownRows,
  TAB_INDEX_SHOWN,
  type TabIndexGroup,
  type TabIndexRow,
  targetKey,
} from './model';

const section = (
  key: string,
  placements: Array<{ n: number; row: number; col: number }>,
): LiveStreamSection => ({
  key,
  kind: key === 'kpis' ? 'kpis' : key === 'lead' ? 'lead' : 'family',
  family: key.startsWith('family:') ? (key.slice(7) as LiveStreamSection['family']) : null,
  placements: placements.map(({ n, row, col }) => ({
    id: moduleId(n),
    row,
    col,
    colSpan: 6,
    rowSpan: 1,
  })),
  rows: ['short'],
  columns: 12,
  band: 0,
  col: 1,
  leadId: moduleId(placements[0]?.n ?? 0),
  updatedAt: '2026-12-01T00:00:00.000Z',
});

const LABELS = {
  kpis: 'Cifras clave',
  lead: 'Lo destacado',
  'family:performance': 'Rendimiento',
  'family:operations': 'Operación',
};

function layer(
  stream: LiveStream,
  modules: LiveModule[],
  extra: Partial<CanvasLayerIndex> = {},
): CanvasLayerIndex {
  return { stream, modules, sectionLabels: LABELS, ...extra };
}

const titles = (rows: readonly TabIndexRow[]) => rows.map((row) => row.title);

describe('buildCanvasIndex: sections and order', () => {
  const modules = [1, 2, 3, 4, 5, 6].map((n) => liveModule(n, { title: `Part ${n}` }));
  const stream: LiveStream = {
    headline: moduleId(1),
    latestTurn: 3,
    sections: [
      section('kpis', [{ n: 2, row: 1, col: 1 }]),
      // Placed out of reading order on purpose: the index reads row, then column.
      section('lead', [
        { n: 4, row: 2, col: 1 },
        { n: 3, row: 1, col: 7 },
      ]),
      section('family:operations', [
        { n: 6, row: 1, col: 7 },
        { n: 5, row: 1, col: 1 },
      ]),
    ],
  };

  it('opens with the headline, then one group per section in the stream order', () => {
    const model = buildCanvasIndex({ base: layer(stream, modules) });
    expect(model.groups.map((group) => group.key)).toEqual([
      'top',
      'kpis',
      'lead',
      'family:operations',
    ]);
    expect(model.groups.map((group) => group.label)).toEqual([
      null,
      'Cifras clave',
      'Lo destacado',
      'Operación',
    ]);
    expect(titles(model.groups[0]?.rows ?? [])).toEqual(['Part 1']);
  });

  it('lists each section in the order its cells read: row, then column', () => {
    const model = buildCanvasIndex({ base: layer(stream, modules) });
    expect(titles(model.groups[2]?.rows ?? [])).toEqual(['Part 3', 'Part 4']);
    expect(titles(model.groups[3]?.rows ?? [])).toEqual(['Part 5', 'Part 6']);
    expect(titles(allRows(model))).toEqual([
      'Part 1',
      'Part 2',
      'Part 3',
      'Part 4',
      'Part 5',
      'Part 6',
    ]);
  });

  it('names each row with the module title the canvas draws, and goes to its cell', () => {
    const model = buildCanvasIndex({ base: layer(stream, modules) });
    const row = model.groups[1]?.rows[0];
    expect(row).toMatchObject({
      key: `module:${moduleId(2)}`,
      title: 'Part 2',
      icon: 'metric_hero',
      target: { kind: 'module', id: moduleId(2) },
      state: 'ready',
      trail: null,
    });
  });

  it('counts the parts: the headline and every placed module', () => {
    const model = buildCanvasIndex({ base: layer(stream, modules) });
    expect(model.parts).toBe(6);
    expect(model.questions).toBe(0);
  });

  it('a base tab opens with its conclusion, under the opening label, instead of a headline', () => {
    const opened: LiveStream = { ...stream, headline: null };
    const model = buildCanvasIndex({
      base: layer(opened, modules, { opening: { label: 'Conclusión y qué haría' } }),
    });
    expect(model.groups[0]?.rows).toEqual([
      {
        key: 'opening',
        target: { kind: 'opening' },
        title: 'Conclusión y qué haría',
        icon: 'opening',
        state: 'ready',
        trail: null,
      },
    ]);
    expect(model.parts).toBe(6);
  });

  it('drops a section none of whose modules it holds, and a section label it was not given', () => {
    const odd: LiveStream = {
      headline: null,
      latestTurn: null,
      sections: [
        section('family:other', [{ n: 9, row: 1, col: 1 }]),
        section('family:x', [{ n: 2, row: 1, col: 1 }]),
      ],
    };
    const model = buildCanvasIndex({ base: layer(odd, modules) });
    expect(model.groups.map((group) => [group.key, group.label])).toEqual([
      ['family:x', 'family:x'],
    ]);
  });

  it('follows what the solver laid out (the same sections, in the same order)', () => {
    const solved = solveLiveStream(
      [
        liveModule(1, { title: 'Summary', archetype: 'narrative', size: 'XL' }),
        liveModule(2, { title: 'Figures', archetype: 'kpi_strip', size: 'L' }),
        liveModule(3, { title: 'Table', archetype: 'table', size: 'L' }),
      ],
      [moduleId(1), moduleId(2), moduleId(3)],
      () => null,
    );
    const solvedModules = [1, 2, 3].map((n) =>
      liveModule(n, { title: ['Summary', 'Figures', 'Table'][n - 1] }),
    );
    const model = buildCanvasIndex({ base: layer(solved, solvedModules) });
    const order = solved.sections.map((s) => s.key);
    expect(model.groups.slice(model.groups[0]?.key === 'top' ? 1 : 0).map((g) => g.key)).toEqual(
      order,
    );
    expect(allRows(model).map((row) => row.target)).toEqual(
      [
        solved.headline,
        ...solved.sections.flatMap((s) =>
          [...s.placements].sort((a, b) => a.row - b.row || a.col - b.col).map((p) => p.id),
        ),
      ]
        .filter(Boolean)
        .map((id) => ({ kind: 'module', id })),
    );
  });
});

describe('row states', () => {
  const env = (envelope: LiveModule['envelope']) => ({ envelope });

  it('pending reads "leyendo", unavailable "no pude leer"', () => {
    expect(rowStateOf(env({ status: 'pending' } as LiveModule['envelope']))).toBe('loading');
    expect(rowStateOf(env({ status: 'unavailable' } as LiveModule['envelope']))).toBe('failed');
    expect(rowStateOf(env({ status: 'ready', data: {} } as LiveModule['envelope']))).toBe('ready');
  });

  it('a missing read is "no pude leer" when the read broke or was refused, empty otherwise', () => {
    for (const reasonCode of [
      'platform_error',
      'permission_denied',
      'read_failed',
      'not_deployed',
    ]) {
      expect(rowStateOf(env({ status: 'missing', reasonCode } as LiveModule['envelope']))).toBe(
        'failed',
      );
    }
    for (const reasonCode of ['no_data', 'needs_integration', undefined]) {
      expect(rowStateOf(env({ status: 'missing', reasonCode } as LiveModule['envelope']))).toBe(
        'empty',
      );
    }
  });

  it('a part that is reading, failed or empty stays listed and still goes to its cell', () => {
    const modules = [
      liveModule(1, { envelope: { status: 'pending' } as LiveModule['envelope'] }),
      liveModule(2, { envelope: { status: 'unavailable' } as LiveModule['envelope'] }),
      liveModule(3, {
        envelope: { status: 'missing', reasonCode: 'no_data' } as LiveModule['envelope'],
      }),
    ];
    const stream: LiveStream = {
      headline: null,
      latestTurn: null,
      sections: [
        section('family:performance', [
          { n: 1, row: 1, col: 1 },
          { n: 2, row: 1, col: 7 },
          { n: 3, row: 2, col: 1 },
        ]),
      ],
    };
    const rows = allRows(buildCanvasIndex({ base: layer(stream, modules) }));
    expect(rows.map((row) => row.state)).toEqual(['loading', 'failed', 'empty']);
    expect(rows.map((row) => row.target)).toEqual(
      [1, 2, 3].map((n) => ({ kind: 'module', id: moduleId(n) })),
    );
  });
});

describe('counts', () => {
  const actions = liveModule(1, {
    type: LIVE_RECOMMENDED_ACTIONS_TYPE,
    archetype: 'feed',
    title: 'Acciones recomendadas',
  });
  const stream: LiveStream = {
    headline: null,
    latestTurn: null,
    sections: [section('lead', [{ n: 1, row: 1, col: 1 }])],
  };

  it('the recommended actions say how many wait for a decision', () => {
    const row = allRows(
      buildCanvasIndex({ base: layer(stream, [actions]), pendingDecisions: 2 }),
    )[0];
    expect(row?.trail).toEqual({ kind: 'count', value: 2, tone: 'accent', unit: 'decide' });
  });

  it('say nothing with none waiting, or while the module is not read', () => {
    expect(allRows(buildCanvasIndex({ base: layer(stream, [actions]) }))[0]?.trail).toBeNull();
    const reading = { ...actions, envelope: { status: 'pending' } as LiveModule['envelope'] };
    expect(
      allRows(buildCanvasIndex({ base: layer(stream, [reading]), pendingDecisions: 3 }))[0]?.trail,
    ).toBeNull();
  });

  it('another module never wears the decision count', () => {
    const other = liveModule(1, { archetype: 'feed' });
    expect(
      allRows(buildCanvasIndex({ base: layer(stream, [other]), pendingDecisions: 4 }))[0]?.trail,
    ).toBeNull();
  });
});

describe('the reader’s questions (Tus preguntas)', () => {
  const asked = (n: number, question: string | undefined, createdAt: string) =>
    liveModule(n, {
      title: `Answer ${n}`,
      archetype: 'timeseries',
      spec: { tool: 'example_tool', args: {}, ...(question ? { asked: question } : {}) },
      createdAt,
    });
  const personalStream = (ns: number[]): LiveStream => ({
    headline: null,
    latestTurn: null,
    sections: [
      section(
        'lead',
        ns.map((n, index) => ({ n, row: index + 1, col: 1 })),
      ),
    ],
  });

  it('are one row per question, newest first, after the shared page', () => {
    const modules = [
      asked(11, '¿Cómo va el gasto?', '2026-12-01T10:00:00.000Z'),
      asked(12, '¿Qué anuncio gana?', '2026-12-03T10:00:00.000Z'),
      asked(13, '¿Cómo va el gasto?', '2026-12-02T10:00:00.000Z'),
    ];
    const base = layer({ headline: moduleId(1), latestTurn: null, sections: [] }, [liveModule(1)]);
    const model = buildCanvasIndex({
      base,
      personal: layer(personalStream([11, 12, 13]), modules, { label: 'Tus preguntas' }),
    });
    const group = model.groups.at(-1) as TabIndexGroup;
    expect(group).toMatchObject({
      key: 'personal',
      label: 'Tus preguntas',
      count: 2,
      collapsible: true,
    });
    expect(titles(group.rows)).toEqual(['¿Qué anuncio gana?', '¿Cómo va el gasto?']);
    expect(group.rows.map((row) => row.icon)).toEqual(['question', 'question']);
    // A question goes to the first of its answers on the page, and is as new as its newest.
    expect(group.rows[1]).toMatchObject({
      target: { kind: 'module', id: moduleId(11) },
      trail: { kind: 'time', at: '2026-12-02T10:00:00.000Z' },
    });
    expect(model.parts).toBe(1);
    expect(model.questions).toBe(2);
  });

  it('a module no question brought is a row of its own, under its title', () => {
    const modules = [asked(21, undefined, '2026-12-01T10:00:00.000Z')];
    const model = buildCanvasIndex({
      base: null,
      personal: layer(personalStream([21]), modules, { label: 'Tus preguntas' }),
    });
    expect(model.groups[0]?.rows[0]).toMatchObject({ title: 'Answer 21', icon: 'timeseries' });
  });

  it('a question still reading says so and shows no time', () => {
    const reading = {
      ...asked(31, '¿Y el alcance?', '2026-12-01T10:00:00.000Z'),
      envelope: { status: 'pending' } as LiveModule['envelope'],
    };
    const model = buildCanvasIndex({
      base: null,
      personal: layer(personalStream([31]), [reading], { label: 'Tus preguntas' }),
    });
    expect(model.groups[0]?.rows[0]).toMatchObject({ state: 'loading', trail: null });
  });

  it('no personal layer, or an empty one, adds no group', () => {
    const base = layer({ headline: moduleId(1), latestTurn: null, sections: [] }, [liveModule(1)]);
    expect(buildCanvasIndex({ base }).groups.map((g) => g.key)).toEqual(['top']);
    expect(
      buildCanvasIndex({ base, personal: layer(personalStream([]), []) }).groups.map((g) => g.key),
    ).toEqual(['top']);
  });
});

describe('shownRows: a long group collapses', () => {
  const group = (n: number, collapsible = true): TabIndexGroup => ({
    key: 'personal',
    label: 'Tus preguntas',
    count: n,
    collapsible,
    rows: Array.from({ length: n }, (_, i) => ({
      key: `q${i}`,
      target: { kind: 'module', id: `m${i}` },
      title: `Q${i}`,
      icon: 'question',
      state: 'ready',
      trail: null,
    })),
  });

  it('shows the newest few of a long list until it is opened', () => {
    expect(shownRows(group(12), false)).toHaveLength(TAB_INDEX_SHOWN);
    expect(shownRows(group(12), false).map((row) => row.key)).toEqual(['q0', 'q1', 'q2', 'q3']);
    expect(shownRows(group(12), true)).toHaveLength(12);
  });

  it('never hides a single row behind "Ver las N"', () => {
    expect(shownRows(group(TAB_INDEX_SHOWN + 1), false)).toHaveLength(TAB_INDEX_SHOWN + 1);
    expect(shownRows(group(TAB_INDEX_SHOWN + 2), false)).toHaveLength(TAB_INDEX_SHOWN);
  });

  it('a section of the page never collapses', () => {
    expect(shownRows(group(12, false), false)).toHaveLength(12);
  });
});

describe('currentRowKey: "aquí"', () => {
  const rows = ['a', 'b', 'c'].map<TabIndexRow>((key) => ({
    key,
    target: { kind: 'module', id: key },
    title: key,
    icon: 'table',
    state: 'ready',
    trail: null,
  }));
  const boxes: Record<string, { top: number; bottom: number } | null> = {
    a: { top: -400, bottom: -10 },
    b: { top: -10, bottom: 300 },
    c: { top: 300, bottom: 700 },
  };

  it('is the first part whose box still reaches below the top of the view', () => {
    expect(currentRowKey(rows, (row) => boxes[row.key] ?? null, 0)).toBe('b');
  });

  it('skips a part that only peeks in by less than the margin', () => {
    expect(currentRowKey(rows, (row) => boxes[row.key] ?? null, 280)).toBe('c');
  });

  it('skips parts not drawn, and is null when none is', () => {
    expect(currentRowKey(rows, (row) => (row.key === 'c' ? (boxes.c ?? null) : null), 0)).toBe('c');
    expect(currentRowKey(rows, () => null, 0)).toBeNull();
  });
});

describe('buildExecuteIndex', () => {
  const input: ExecuteIndexInput = {
    hero: { id: 'execute-hero', label: 'La semana en una frase' },
    sectionsLabel: 'Secciones',
    sections: [
      {
        id: 'execute-acciones',
        icon: 'execute-acciones',
        label: 'Acciones',
        count: 7,
        emptyNote: 'nada aún',
      },
      {
        id: 'execute-plan',
        icon: 'execute-plan',
        label: 'Plan de la semana',
        count: 5,
        emptyNote: 'nada esta semana',
      },
      {
        id: 'execute-falta',
        icon: 'execute-falta',
        label: 'Qué falta del cliente',
        count: 2,
        hot: true,
        emptyNote: 'nada pendiente',
      },
      {
        id: 'execute-lanzamientos',
        icon: 'execute-lanzamientos',
        label: 'Lanzamientos',
        count: 0,
        emptyNote: 'nada listo',
      },
      {
        id: 'execute-funciono',
        icon: 'execute-funciono',
        label: '¿Funcionó?',
        count: 3,
        emptyNote: 'nada medido',
      },
    ],
  };

  it('opens with the week’s sentence, then the sections in the order given (the page’s)', () => {
    const model = buildExecuteIndex(input);
    expect(model.groups.map((group) => [group.key, group.label])).toEqual([
      ['top', null],
      ['sections', 'Secciones'],
    ]);
    expect(titles(allRows(model))).toEqual([
      'La semana en una frase',
      'Acciones',
      'Plan de la semana',
      'Qué falta del cliente',
      'Lanzamientos',
      '¿Funcionó?',
    ]);
    expect(model.parts).toBe(6);
    expect(allRows(model).map((row) => row.target)).toEqual(
      ['execute-hero', ...input.sections.map((s) => s.id)].map((id) => ({ kind: 'element', id })),
    );
  });

  it('each section says its count; what waits on someone is drawn hot', () => {
    const rows = buildExecuteIndex(input).groups[1]?.rows ?? [];
    expect(rows[0]?.trail).toEqual({ kind: 'count', value: 7 });
    expect(rows[2]?.trail).toEqual({ kind: 'count', value: 2, tone: 'hot' });
  });

  it('an empty section is grey with its note, and still goes to its empty message', () => {
    const launches = buildExecuteIndex(input).groups[1]?.rows[3];
    expect(launches).toMatchObject({
      state: 'empty',
      trail: null,
      emptyNote: 'nada listo',
      target: { kind: 'element', id: 'execute-lanzamientos' },
    });
  });
});

describe('targetKey', () => {
  it('names each kind of target the way its glow listens for it', () => {
    expect(targetKey({ kind: 'module', id: 'm1' })).toBe('module:m1');
    expect(targetKey({ kind: 'opening' })).toBe('opening');
    expect(targetKey({ kind: 'element', id: 'execute-plan' })).toBe('element:execute-plan');
  });
});
