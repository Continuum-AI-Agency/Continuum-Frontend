// The 50-module canvas the Live speed budget is measured on (scripts/live-perf.ts): the gallery's
// invented canvas (src/components/live/__gallery__/canvas.ts) repeated until it holds 50 modules,
// each copy under its own id, so the board is as long as a heavy real canvas without one real
// figure in it. `refreshedModules` is the "everything refreshes" event: every module re-read at
// once, as the realtime tail folds it (same ids, a newer seq, new data objects). `ahora` serves
// the canvas with Ahora's plan (the Backend's buildLiveAhoraPlan), so Now draws it in Ahora's order:
// the same 50 modules, most of them a section of their own (they have no Ahora slot).

import { buildLiveAhoraPlan, type LiveModule, type LiveNowResponse } from '@continuum/contracts';
import { galleryCanvas, galleryCanvasId } from '@/components/live/__gallery__/canvas';
import { GALLERY_BRAND_ID, GALLERY_NOW } from '@/components/live/__gallery__/fixtures';

export const PERF_MODULE_COUNT = 50;
export const PERF_BRAND_ID = GALLERY_BRAND_ID;
export const PERF_CANVAS_ID = galleryCanvasId('en');

/** The module whose window chips the speed run clicks (its catalog entry switches windows). */
export const PERF_CHIP_MODULE_TYPE = 'funnel-to-sale';

/** A uuid-shaped id per copy: invented, never a real id. */
const copyId = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

export function perfNow({ ahora = false }: { ahora?: boolean } = {}): LiveNowResponse {
  const { modules } = galleryCanvas('en');
  const [brief, ...placed] = modules;
  if (!brief) throw new Error('the gallery canvas has no brief');
  const copies: LiveModule[] = [];
  for (let n = 0; copies.length < PERF_MODULE_COUNT - 1; n += 1) {
    const source = placed[n % placed.length];
    if (!source) break;
    copies.push({
      ...source,
      id: copyId(n + 1),
      canvasId: PERF_CANVAS_ID,
      // The first copy of the funnel reads the last 30 days, so its other chips are clickable.
      params: source.type === PERF_CHIP_MODULE_TYPE ? { range: 'last_30d' } : source.params,
    });
  }
  const all = [{ ...brief, canvasId: PERF_CANVAS_ID }, ...copies];
  const plan = ahora
    ? buildLiveAhoraPlan({
        modules: all,
        order: all.map((module) => module.id),
        now: Date.parse(GALLERY_NOW),
        timeZone: 'UTC',
      })
    : null;
  return {
    canvas: {
      id: PERF_CANVAS_ID,
      brandId: PERF_BRAND_ID,
      name: 'Now',
      kind: 'now',
      locked: false,
      moduleIds: all.map((module) => module.id),
      turn: Math.max(...all.map((module) => module.turn)),
      createdBy: null,
      createdAt: GALLERY_NOW,
      updatedAt: GALLERY_NOW,
    },
    modules: all,
    ...(plan ? { ahora: plan } : {}),
  };
}

/** Every module re-read: a newer seq and fresh data objects, the values unchanged. */
export function refreshedModules(modules: readonly LiveModule[], at: string): LiveModule[] {
  return modules.map((module) => ({
    ...module,
    seq: module.seq + 1,
    updatedAt: at,
    envelope: structuredClone({ ...module.envelope, asOf: at }),
  }));
}
