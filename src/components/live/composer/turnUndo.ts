// One Undo for everything a Jaina turn did to the canvas (owner: "Do it, with Undo").
//
// The turn keeps the canvas as it stood when it was sent. Undo compares that with the canvas now,
// for the modules the turn touched and only those: what it placed leaves, what it removed or read
// again comes back with the figures it showed, pins return, and then every module takes its old
// place. A module someone else added meanwhile stays, after the ones that were there.
//
// Pure: the shell sends these ops (useTurnUndo) as the person's own, so a lock never blocks them.

import type { LiveModule, LiveNowResponse, LiveOp } from '@continuum/contracts';
import { restoreDraft } from '../shell/startFresh';

const alive = (module: LiveModule) => module.state !== 'removed';

const readOf = (module: LiveModule): string =>
  JSON.stringify([module.type, module.title, module.params, module.envelope]);

/** Where the Backend puts a module that comes back: under the headline (`insertUnderHeadline`). */
const underHeadline = (order: readonly string[], id: string): string[] =>
  order.length === 0 ? [id] : [order[0] as string, id, ...order.slice(1)];

const liveOrder = ({ canvas, modules }: LiveNowResponse): string[] => {
  const live = new Set(modules.filter(alive).map((module) => module.id));
  const listed = canvas.moduleIds.filter((id) => live.has(id));
  const held = new Set(listed);
  return [...listed, ...[...live].filter((id) => !held.has(id))];
};

export function turnUndoOps(params: {
  before: LiveNowResponse;
  now: LiveNowResponse;
  touched: ReadonlySet<string>;
}): LiveOp[] {
  const { before, now, touched } = params;
  const prior = new Map(before.modules.filter(alive).map((module) => [module.id, module]));
  const current = new Map(now.modules.filter(alive).map((module) => [module.id, module]));
  const ops: LiveOp[] = [];
  let order = liveOrder(now);

  for (const id of touched) {
    if (prior.has(id) || !current.has(id)) continue;
    ops.push({ op: 'remove', moduleId: id });
    order = order.filter((held) => held !== id);
  }
  for (const id of touched) {
    const was = prior.get(id);
    if (!was) continue;
    const is = current.get(id);
    if (!is || readOf(is) !== readOf(was)) {
      ops.push({ op: 'place', module: { ...restoreDraft(was), pinned: was.pinned } });
      if (!is) order = underHeadline(order, id);
    } else if (is.pinned !== was.pinned) {
      ops.push({ op: 'pin', moduleId: id, patch: { pinned: was.pinned } });
    }
  }

  const there = new Set(order);
  const old = liveOrder(before).filter((id) => there.has(id));
  const wasThere = new Set(old);
  const target = [...old, ...order.filter((id) => !wasThere.has(id))];
  target.forEach((id, position) => {
    if (order[position] === id) return;
    ops.push({ op: 'move', moduleId: id, position });
    order = order.filter((held) => held !== id);
    order.splice(position, 0, id);
  });
  return ops;
}
