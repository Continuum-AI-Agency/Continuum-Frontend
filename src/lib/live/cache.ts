// Live — how a module or canvas that arrived (an op's answer, a realtime broadcast) folds into
// what the page already holds. Pure: the query cache and the realtime subscriber both call these,
// and the render bench drives them with recorded modules.
//
// Two rules make the fold safe to run from two producers at once:
//   - seq wins. A row older than the one held (a broadcast that raced the op's own answer) is
//     dropped, so a module never steps back to a previous envelope.
//   - identity is the module id. An update replaces the module where it sits; nothing is
//     appended twice, so the layout transforms the module in place instead of adding one.

import type { LiveCanvas, LiveModule, LiveNowResponse } from '@continuum/contracts';

export const liveQueryKeys = {
  all: (brandId: string) => ['live', brandId] as const,
  now: (brandId: string) => ['live', brandId, 'now'] as const,
  canvas: (brandId: string, canvasId: string) => ['live', brandId, 'canvas', canvasId] as const,
  canvases: (brandId: string) => ['live', brandId, 'canvases'] as const,
  sessions: (brandId: string) => ['live', brandId, 'sessions'] as const,
  /** The brand's pause for non-payment, as this reader sees it (every tab, Jaina's chat). */
  pause: (brandId: string) => ['live', brandId, 'pause'] as const,
};

/** Query keys whose data is a LiveNowResponse (the Now canvas, or one opened canvas). */
export function isCanvasQueryKey(key: readonly unknown[]): boolean {
  return key[0] === 'live' && (key[2] === 'now' || key[2] === 'canvas');
}

/** Folds one module into a canvas response. Returns the same object when nothing changed. */
export function mergeModule(response: LiveNowResponse, module: LiveModule): LiveNowResponse {
  if (module.canvasId !== response.canvas.id) return response;
  const index = response.modules.findIndex((held) => held.id === module.id);
  if (index >= 0) {
    const held = response.modules[index];
    if (held && module.seq < held.seq) return response;
    if (module.state === 'removed') return removeModule(response, module.id);
    const modules = response.modules.slice();
    modules[index] = module;
    return { ...response, modules };
  }
  if (module.state === 'removed') return response;
  const moduleIds = response.canvas.moduleIds.includes(module.id)
    ? response.canvas.moduleIds
    : [...response.canvas.moduleIds, module.id];
  return {
    ...response,
    canvas: { ...response.canvas, moduleIds },
    modules: [...response.modules, module],
  };
}

export function mergeModules(
  response: LiveNowResponse,
  modules: readonly LiveModule[],
): LiveNowResponse {
  return modules.reduce(mergeModule, response);
}

export function removeModule(response: LiveNowResponse, moduleId: string): LiveNowResponse {
  if (!response.modules.some((module) => module.id === moduleId)) return response;
  return {
    ...response,
    canvas: {
      ...response.canvas,
      moduleIds: response.canvas.moduleIds.filter((id) => id !== moduleId),
    },
    modules: response.modules.filter((module) => module.id !== moduleId),
  };
}

/** Replaces the canvas row of a response when the incoming one is the same canvas and not older. */
export function mergeCanvasIntoResponse(
  response: LiveNowResponse,
  canvas: LiveCanvas,
): LiveNowResponse {
  if (canvas.id !== response.canvas.id) return response;
  if (canvas.updatedAt < response.canvas.updatedAt) return response;
  return { ...response, canvas };
}

/** Upserts a canvas into the saved-canvas list, keeping the list's order. */
export function mergeCanvasIntoList(list: readonly LiveCanvas[], canvas: LiveCanvas): LiveCanvas[] {
  const index = list.findIndex((held) => held.id === canvas.id);
  if (index < 0) return [...list, canvas];
  const held = list[index];
  if (held && canvas.updatedAt < held.updatedAt) return list.slice();
  const next = list.slice();
  next[index] = canvas;
  return next;
}

/** Module ids the canvas row lists that the response does not hold: those need a refetch. */
export function missingModuleIds(response: LiveNowResponse): string[] {
  const held = new Set(response.modules.map((module) => module.id));
  return response.canvas.moduleIds.filter((id) => !held.has(id));
}

/** A module patched locally before the Backend answers (pin, lock, remove). */
export function patchModuleLocally(
  response: LiveNowResponse,
  moduleId: string,
  patch: Partial<Pick<LiveModule, 'pinned' | 'locked' | 'state'>>,
): LiveNowResponse {
  if (patch.state === 'removed') return removeModule(response, moduleId);
  const index = response.modules.findIndex((module) => module.id === moduleId);
  const held = response.modules[index];
  if (!held) return response;
  const modules = response.modules.slice();
  modules[index] = { ...held, ...patch };
  return { ...response, modules };
}

/** A module moved in the canvas order (an op `move`): its place from 0; past the end is last. */
export function moveModuleLocally(
  response: LiveNowResponse,
  moduleId: string,
  position: number,
): LiveNowResponse {
  const order = response.canvas.moduleIds;
  if (!order.includes(moduleId)) return response;
  const rest = order.filter((id) => id !== moduleId);
  const at = Math.max(0, Math.min(rest.length, position));
  if (order[at] === moduleId) return response;
  return {
    ...response,
    canvas: { ...response.canvas, moduleIds: [...rest.slice(0, at), moduleId, ...rest.slice(at)] },
  };
}

/**
 * A module placed before the Backend answers, where the Backend will put it: in its layer, right
 * under that layer's headline (the first of the layer's modules in the canvas order), or last
 * when the layer is empty (each layer reads its own part of the order). Its frame is drawn pending at once, at the size its catalog gives it.
 */
export function placeModuleLocally(response: LiveNowResponse, module: LiveModule): LiveNowResponse {
  if (response.modules.some((held) => held.id === module.id)) return response;
  const layer = module.layer ?? 'base';
  const inLayer = new Set(
    response.modules.filter((held) => (held.layer ?? 'base') === layer).map((held) => held.id),
  );
  const order = response.canvas.moduleIds;
  const head = order.findIndex((id) => inLayer.has(id));
  const moduleIds =
    head < 0
      ? [...order, module.id]
      : [...order.slice(0, head + 1), module.id, ...order.slice(head + 1)];
  return {
    ...response,
    canvas: { ...response.canvas, moduleIds },
    modules: [...response.modules, module],
  };
}
