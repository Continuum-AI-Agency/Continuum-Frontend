import { describe, expect, it } from 'bun:test';
import {
  activeExecutions,
  blockerExecutions,
  check,
  EXECUTE_NOW,
  execution,
  historyExecutions,
  step,
} from './__fixtures__/executions';
import { countWaiting } from './count';
import {
  boardColumnOf,
  boardOf,
  canUndo,
  changePercent,
  forAudience,
  hiddenForClient,
  initialsOf,
  launchChecks,
  measuredOf,
  missingChecks,
  openCount,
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
    const board = boardOf(uniqueById(activeExecutions(), historyExecutions()), 'agency');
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

describe('the client view', () => {
  it('hides the Optimizer items and counts what it hid', () => {
    const all = activeExecutions();
    expect(forAudience(all, 'client').some((e) => e.source === 'optimizer')).toBe(false);
    expect(hiddenForClient(all)).toBe(3);
    expect(openCount(all, 'client')).toBe(openCount(all, 'agency') - 3);
  });

  it('the tab counts only what waits for approval, and the client never the Optimizer', () => {
    const items = [
      { status: 'pending_approval', source: 'live_chat' },
      { status: 'pending_approval', source: 'optimizer' },
      { status: 'running', source: 'live_chat' },
      { status: 'scheduled', source: 'live_chat' },
      { status: 'draft', source: 'live_chat' },
    ];
    expect(countWaiting(items, 'agency')).toBe(2);
    expect(countWaiting(items, 'client')).toBe(1);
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
    const rows = measuredOf(historyExecutions(), 'agency');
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
      'agency',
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
