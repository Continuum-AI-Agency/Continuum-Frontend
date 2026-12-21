import { describe, expect, it } from 'bun:test';
import type { LiveModule, LiveNowResponse, LiveOp } from '@continuum/contracts';
import { turnUndoOps } from './turnUndo';

const id = (n: number) => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`;

const mod = (n: number, extra: Partial<LiveModule> = {}): LiveModule =>
  ({
    id: id(n),
    canvasId: 'c',
    type: 'paid-top-campaigns',
    title: `M${n}`,
    reason: '',
    params: { range: 'last_7d' },
    spec: { tool: 't', args: {} },
    size: 'M',
    envelope: { status: 'missing', reasonCode: 'no_integration', source: { surface: 'mcp' } },
    pinned: false,
    locked: false,
    state: 'active',
    ...extra,
  }) as LiveModule;

const canvas = (modules: LiveModule[], order = modules.map((m) => m.id)): LiveNowResponse =>
  ({ canvas: { id: 'c', moduleIds: order }, modules }) as unknown as LiveNowResponse;

/** What the Backend does with the ops: the canvas order and the modules, by id. */
function apply(start: LiveNowResponse, ops: LiveOp[]) {
  const modules = new Map(start.modules.map((m) => [m.id, m]));
  let order = [...start.canvas.moduleIds];
  for (const op of ops) {
    if (op.op === 'remove') {
      modules.delete(op.moduleId as string);
      order = order.filter((x) => x !== op.moduleId);
    } else if (op.op === 'place') {
      const draft = op.module as LiveModule;
      const back = !order.includes(draft.id);
      modules.set(draft.id, { ...(modules.get(draft.id) ?? {}), ...draft } as LiveModule);
      if (back)
        order = order.length === 0 ? [draft.id] : [order[0] as string, draft.id, ...order.slice(1)];
    } else if (op.op === 'pin') {
      const held = modules.get(op.moduleId as string) as LiveModule;
      modules.set(held.id, { ...held, pinned: Boolean(op.patch?.pinned) });
    } else if (op.op === 'move') {
      order = order.filter((x) => x !== op.moduleId);
      order.splice(op.position ?? 0, 0, op.moduleId as string);
    }
  }
  return { order, modules };
}

describe('turnUndoOps', () => {
  it('puts back what a turn removed, re-read, pinned, moved and added, exactly as it was', () => {
    const before = canvas([mod(1), mod(2), mod(3), mod(4), mod(5)]);
    // The turn: removed 2 and 3, moved 5 to the top, pinned 4, read 1 over 14 days, placed 9.
    const now = canvas(
      [
        mod(5),
        mod(9),
        mod(1, { params: { range: 'last_14d' } }),
        mod(4, { pinned: true }),
        mod(2, { state: 'removed' }),
      ],
      [id(5), id(9), id(1), id(4)],
    );
    const touched = new Set([1, 2, 3, 4, 5, 9].map(id));
    const ops = turnUndoOps({ before, now, touched });
    const after = apply(now, ops);
    expect(after.order).toEqual(before.canvas.moduleIds);
    expect(after.modules.get(id(1))?.params).toEqual({ range: 'last_7d' });
    expect(after.modules.get(id(4))?.pinned).toBe(false);
    expect(after.modules.has(id(9))).toBe(false);
    expect(ops.filter((op) => op.op === 'place').map((op) => op.module?.id)).toEqual([
      id(1),
      id(2),
      id(3),
    ]);
  });

  it('leaves alone what the turn did not touch, and keeps a newcomer after the old ones', () => {
    const before = canvas([mod(1), mod(2), mod(3)]);
    const now = canvas([mod(7), mod(1), mod(3)], [id(7), id(1), id(3)]);
    const ops = turnUndoOps({ before, now, touched: new Set([id(2)]) });
    const after = apply(now, ops);
    expect(after.order).toEqual([id(1), id(2), id(3), id(7)]);
    expect(ops.some((op) => op.op === 'remove')).toBe(false);
  });

  it('does nothing when there is nothing to take back', () => {
    const before = canvas([mod(1), mod(2)]);
    expect(turnUndoOps({ before, now: before, touched: new Set([id(1)]) })).toEqual([]);
  });
});
