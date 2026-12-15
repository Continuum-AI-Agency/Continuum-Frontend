// "Empezar de cero" — what clearing the canvas being viewed sends, and what its Undo sends back.
//
// The owner asked for the cleared modules to go to the shelf with `update {state:'shelved'}`. The
// Backend accepts that op but does not keep it: `update` stamps the module with the current turn
// and the layout solver then derives the state from the module's age (`stateAt` in
// Continuum-Backend/App/live/layout.ts), which reads a just-touched module as `active` again. So the
// closest op that actually clears the canvas is `remove`, and Undo puts each module back with a
// `place` that carries its own id, type, params, title, reason, spec, size and held read — the
// Backend's "same id transforms in place" rule revives the removed row instead of making a new one.
//
// Pure: the shell's hook (useStartFresh) sends these envelopes and folds the answers.

import {
  LIVE_DEFAULT_NOW_TYPES,
  type LiveCanvasKind,
  type LiveModule,
  type LiveModuleDraft,
  type LiveOp,
  liveModuleLayerOf,
} from '@continuum/contracts';

/** The op envelope's own cap (liveOpEnvelopeSchema: `ops` max 20). */
export const LIVE_OPS_PER_ENVELOPE = 20;

// The canvas draws every module that is not removed, whatever its age, so starting over clears them all.
const isLive = (module: LiveModule) => module.state !== 'removed';

/** Now's shared base: the same for everyone on the brand, so one person starting over keeps it. */
const NOW_BASE_TYPES: ReadonlySet<string> = new Set([...LIVE_DEFAULT_NOW_TYPES, 'home-setup']);

const isNowBase = (module: LiveModule) =>
  liveModuleLayerOf(module) === 'base' && NOW_BASE_TYPES.has(module.type);

/**
 * On the canvas (not removed) and free to go: not pinned, not locked, and not the
 * headline — the first live module of the canvas order, which the demo keeps fixed on top while the
 * canvas under it starts over. On Now, the shared base (Resumen de Jaina and the Home modules
 * under it) stays too: starting over is the person's conversation, not what the whole team sees.
 */
export function modulesToClear(
  modules: readonly LiveModule[],
  order: readonly string[],
  kind: LiveCanvasKind = 'now',
): LiveModule[] {
  const live = new Map(modules.filter(isLive).map((module) => [module.id, module]));
  const headline = order.find((id) => live.has(id));
  return [...live.values()].filter(
    (module) =>
      module.id !== headline &&
      !module.pinned &&
      !module.locked &&
      !(kind === 'now' && isNowBase(module)),
  );
}

/** Splits ops into envelopes the Backend accepts. */
export function chunkOps(ops: readonly LiveOp[], size = LIVE_OPS_PER_ENVELOPE): LiveOp[][] {
  const chunks: LiveOp[][] = [];
  for (let start = 0; start < ops.length; start += size) {
    chunks.push(ops.slice(start, start + size));
  }
  return chunks;
}

export function clearOps(modules: readonly LiveModule[]): LiveOp[] {
  return modules.map((module) => ({ op: 'remove', moduleId: module.id }));
}

/** The `place` that puts a module back as it was, with the read it showed. */
export function restoreDraft(module: LiveModule): LiveModuleDraft {
  return {
    id: module.id,
    type: module.type,
    title: module.title,
    reason: module.reason,
    params: module.params,
    spec: module.spec,
    size: module.size,
    // A read still in flight is not data: without it the Backend reads the module again.
    ...(module.envelope.status === 'pending' ? {} : { envelope: module.envelope }),
  };
}

/**
 * Places the cleared modules back in their canvas order. A place lands just under the headline
 * (`insertUnderHeadline`), so on an emptied canvas the first module goes first (it becomes the
 * headline again) and the rest follow in reverse; under modules that stayed (pinned or locked),
 * all of them go in reverse.
 */
export function restoreOps(
  cleared: readonly LiveModule[],
  order: readonly string[],
  stayed: number,
): LiveOp[] {
  const position = new Map(order.map((id, index) => [id, index]));
  const ordered = [...cleared].sort(
    (a, b) =>
      (position.get(a.id) ?? Number.MAX_SAFE_INTEGER) -
      (position.get(b.id) ?? Number.MAX_SAFE_INTEGER),
  );
  const sequence =
    stayed > 0 || ordered.length === 0
      ? ordered.reverse()
      : [ordered[0] as LiveModule, ...ordered.slice(1).reverse()];
  return sequence.map((module) => ({ op: 'place', module: restoreDraft(module) }));
}

/**
 * Undo for removing one module (Wave 1.6): the same revive-by-`place` as starting over (its own
 * id, so the removed row comes back with its read), then a `move` to the place it held in the
 * canvas order, since a place lands under the headline.
 */
export function undoRemoveOps(module: LiveModule, order: readonly string[]): LiveOp[] {
  const place: LiveOp = { op: 'place', module: restoreDraft(module) };
  const position = order.indexOf(module.id);
  return position < 0 ? [place] : [place, { op: 'move', moduleId: module.id, position }];
}
