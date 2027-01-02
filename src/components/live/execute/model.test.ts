import { describe, expect, it } from 'bun:test';
import { executionStepConfirmed } from '@continuum/contracts';
import {
  activeExecutions,
  blockerExecutions,
  check,
  EXECUTE_NOW,
  executeViews,
  execution,
  historyExecutions,
  humanTask,
  step,
} from './__fixtures__/executions';
import { countWaiting } from './count';
import {
  boardColumnOf,
  boardOf,
  canUndo,
  changePercent,
  checkNameKeyOf,
  initialsOf,
  launchChecks,
  legacyChatTaskOf,
  measuredOf,
  missingChecks,
  openCount,
  sectionCountsOf,
  summaryOf,
  uniqueById,
  weekOf,
} from './model';

describe('the board', () => {
  it('puts each status in its column', () => {
    expect(
      (
        ['draft', 'pending_approval', 'scheduled', 'running', 'failed', 'done', 'undone'] as const
      ).map((status) => boardColumnOf({ status })),
    ).toEqual(['pending', 'pending', 'scheduled', 'running', 'running', 'done', 'done']);
  });

  it('holds only changes, the mirrors among the done ones', () => {
    const board = boardOf(uniqueById(activeExecutions(), historyExecutions()));
    expect(board.pending).toHaveLength(3);
    expect(board.scheduled).toHaveLength(2);
    expect(board.running).toHaveLength(2);
    expect(board.done.some((e) => e.readOnly)).toBe(true);
    expect(
      Object.values(board)
        .flat()
        .every((e) => e.category === 'change'),
    ).toBe(true);
  });
});

// One Ejecutar for every role (owner 2026-12-30): the Optimizer's own items count for everyone.
describe('the counts', () => {
  it('count every open item, the Optimizer included', () => {
    const all = activeExecutions();
    const withoutOptimizer = all.filter((e) => e.source !== 'optimizer');
    expect(openCount(all) - openCount(withoutOptimizer)).toBe(3);
  });

  it('the tab counts only what waits for approval, the Optimizer included', () => {
    const items = [
      { status: 'pending_approval', source: 'live_chat' },
      { status: 'pending_approval', source: 'optimizer' },
      { status: 'running', source: 'live_chat' },
      { status: 'scheduled', source: 'live_chat' },
      { status: 'draft', source: 'live_chat' },
    ];
    expect(countWaiting(items)).toBe(2);
  });
});

// The counts Ejecutar's sections carry: the page's index and the left menu's parts (navigation v2,
// screen 06) read them from this one function, so the menu never says another number.
describe('the sections’ counts', () => {
  const lists = () => {
    const views = executeViews();
    return {
      active: views.active.executions,
      history: views.history.executions,
      week: views.week.executions,
      blockers: views.blockers.executions,
    };
  };

  it('counts each section as the page draws it', () => {
    const counts = sectionCountsOf(lists(), EXECUTE_NOW);
    // ExecuteView.render.test draws 6 tasks, 3 launches, 4 blockers, 3 pending cards and more than
    // 2 done from the same views.
    expect(counts.plan).toBe(6);
    expect(counts.lanzamientos).toBe(3);
    expect(counts.falta).toBe(4);
    expect(counts.acciones).toBeGreaterThanOrEqual(6);
    expect(counts.funciono).toBeGreaterThan(2);
  });

  it('a brand with nothing counts nothing', () => {
    expect(
      sectionCountsOf({ active: [], history: [], week: [], blockers: [] }, EXECUTE_NOW),
    ).toEqual({ acciones: 0, plan: 0, falta: 0, lanzamientos: 0, funciono: 0 });
  });
});

describe('launch checks', () => {
  it('keep the worst status per check, in the mockup order, and count what blocks', () => {
    const e = execution({
      title: 'x',
      steps: [
        step({ title: 'a', checks: [check('utm', 'green', 'ok'), check('naming', 'green', 'ok')] }),
        step({
          title: 'b',
          checks: [check('utm', 'red', 'falta'), check('budget', 'skipped', 'n/a')],
        }),
      ],
    });
    const checks = launchChecks(e);
    expect(checks.map((c) => [c.key, c.status])).toEqual([
      ['naming', 'green'],
      ['budget', 'skipped'],
      ['utm', 'red'],
    ]);
    expect(missingChecks(checks)).toBe(1);
  });
});

describe('verdicts and the week', () => {
  it('measures done changes at 7 and 14 days', () => {
    const rows = measuredOf(historyExecutions());
    expect(rows.map((r) => r.verdict)).toEqual([
      'worked',
      null,
      'inconclusive',
      'did_not_work',
      'worked',
    ]);
    expect(changePercent(52, 44)).toBe(-15);
    expect(changePercent(0, 4)).toBeNull();
  });

  it('sums the week for the hero and the four figures', () => {
    const summary = summaryOf(
      { active: activeExecutions(), history: historyExecutions(), blockers: blockerExecutions() },
      EXECUTE_NOW,
    );
    expect(summary).toMatchObject({ waiting: 4, oldestWaitingDays: 4, worked: 2, measured14: 4 });
    expect(summary.open).toBe(10);
    expect(summary.todo).toBe(8);
    expect(weekOf(EXECUTE_NOW).from.toISOString()).toBe('2026-12-14T00:00:00.000Z');
  });

  it('undoes only a writable done step that allows it', () => {
    const [done, , mirror] = historyExecutions();
    expect(canUndo(done as never)).toBe(true);
    expect(canUndo(mirror as never)).toBe(false);
    expect(initialsOf('Ana R.')).toBe('AR');
  });
});

describe('chat tasks filed before the card applied changes', () => {
  const chatTask = (title: string, userId: string | null = null) =>
    execution({
      title,
      source: 'live_chat',
      steps: [
        {
          ...humanTask(title, userId ? 'Ana' : 'Unassigned', 'team', 3, title),
          params: {
            kind: 'human_task',
            owner: { userId, name: userId ? 'Ana' : 'Unassigned', side: 'team' },
            dueAt: '2026-12-20T15:00:00.000Z',
            instructions: title,
          },
        },
      ],
    });

  it('one that reads as a platform change did not happen: it asks Jaina again', () => {
    expect(legacyChatTaskOf(chatTask('Bajar el presupuesto de Video A a $400'))).toBe(
      'asks_change',
    );
    expect(legacyChatTaskOf(chatTask('Pausar el anuncio con CTR bajo'))).toBe('asks_change');
    expect(legacyChatTaskOf(chatTask('Raise the bid on the brand campaign'))).toBe('asks_change');
  });

  it('any other one asks for its person', () => {
    expect(legacyChatTaskOf(chatTask('Grabar tres videos nuevos para enero'))).toBe('needs_owner');
    // A word that only contains a change verb is not one ("subtítulos", "bajadas").
    expect(legacyChatTaskOf(chatTask('Revisar subtítulos y bajadas de texto'))).toBe('needs_owner');
  });

  it('a task with its person, a closed one, or one from elsewhere is not one of them', () => {
    expect(
      legacyChatTaskOf(chatTask('Bajar el presupuesto', '00000000-0000-4000-8000-0000000000a1')),
    ).toBeNull();
    expect(legacyChatTaskOf({ ...chatTask('Bajar el presupuesto'), status: 'done' })).toBeNull();
    expect(legacyChatTaskOf({ ...chatTask('Bajar el presupuesto'), source: 'manual' })).toBeNull();
    expect(
      legacyChatTaskOf(execution({ title: 'Bajar el presupuesto', source: 'live_chat' })),
    ).toBeNull();
  });
});

// Production files a planner fix's checks as `format` and its read-back as `receipt` (values every
// Frontend knew): the tab still says them as the planner's.
describe('a planner fix as production stores it', () => {
  const fixOf = (op: 'reschedule_failed' | 'format_choice' | 'delivery_check') =>
    step({
      title: 'Arreglar la publicación',
      kind: 'organic',
      params: {
        kind: 'organic',
        draftId: '00000000-0000-4000-8000-0000000000d7',
        publish: false,
        op,
        ...(op === 'reschedule_failed' ? { dayId: '2026-12-31', timeOfDay: '19:00' } : {}),
        ...(op === 'delivery_check' ? { answer: 'published' as const } : {}),
      },
    });
  const verifiedBy = (method: 'platform_read' | 'receipt' | 'planner_read') => ({
    summary: 'Done.',
    platformRef: null,
    at: '2026-12-16T15:07:00.000Z',
    verified: { at: '2026-12-16T15:07:00.000Z', method, matched: true, rows: [] },
  });

  it('a planner fix confirmed as a receipt was read back on the planner', () => {
    const fix = fixOf('reschedule_failed');
    expect(executionStepConfirmed({ ...fix, result: verifiedBy('receipt') })).toBe(true);
    expect(executionStepConfirmed({ ...fix, result: verifiedBy('planner_read') })).toBe(true);
  });

  it('a platform change confirmed by a receipt was not read back (QE-02)', () => {
    const change = step({ title: 'Agregar palabras clave' });
    expect(executionStepConfirmed({ ...change, result: verifiedBy('receipt') })).toBe(false);
    expect(executionStepConfirmed({ ...change, result: verifiedBy('platform_read') })).toBe(true);
    expect(executionStepConfirmed({ ...change, result: null })).toBe(false);
  });

  it("a planner fix's `format` check is named the planner's, unless the fix is a format choice", () => {
    const reschedule = fixOf('reschedule_failed');
    const choice = fixOf('format_choice');
    const steps = [reschedule, choice];
    expect(checkNameKeyOf({ key: 'format', stepId: reschedule.id }, steps)).toBe('planner');
    expect(checkNameKeyOf({ key: 'planner', stepId: reschedule.id }, steps)).toBe('planner');
    expect(checkNameKeyOf({ key: 'format', stepId: choice.id }, steps)).toBe('format');
    expect(checkNameKeyOf({ key: 'dates', stepId: reschedule.id }, steps)).toBe('dates');
  });

  it("a paid step's `format` check stays the format", () => {
    const ad = step({ title: 'Crear el anuncio' });
    expect(checkNameKeyOf({ key: 'format', stepId: ad.id }, [ad])).toBe('format');
    expect(checkNameKeyOf({ key: 'format', stepId: null }, [ad])).toBe('format');
  });
});
