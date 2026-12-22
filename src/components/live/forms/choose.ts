// Which form draws which module. A module's shape names the family of forms that can draw it;
// among those that fit, the best-ranked one wins unless another module on the same canvas already
// drew with it, so two rankings side by side read as bars and as a lollipop, not as two bar
// charts. Deterministic: the same canvas in the same order always draws the same way.

import type { LiveModule } from '@continuum/contracts';
import { COMPARE_FORMS } from './families/compare';
import { CREATIVE_FORMS } from './families/creative';
import { FLOW_FORMS } from './families/flow';
import { MAP_FORMS } from './families/map';
import { ONE_FORMS } from './families/one';
import { PARTS_FORMS } from './families/parts';
import { RANK_FORMS } from './families/rank';
import { RELATIONS_FORMS } from './families/relations';
import { STATUS_FORMS } from './families/status';
import { TIME_FORMS } from './families/time';
import { shapeOf, type VisualShape } from './shape';
import type { AnyFormSpec } from './types';

export const LIVE_FORMS: readonly AnyFormSpec[] = [
  ...ONE_FORMS,
  ...TIME_FORMS,
  ...RANK_FORMS,
  ...COMPARE_FORMS,
  ...PARTS_FORMS,
  ...RELATIONS_FORMS,
  ...CREATIVE_FORMS,
  ...STATUS_FORMS,
  ...FLOW_FORMS,
  ...MAP_FORMS,
];

const BY_ID = new Map(LIVE_FORMS.map((form) => [form.id, form]));

export function formById(id: string): AnyFormSpec | undefined {
  return BY_ID.get(id);
}

/** Every form that can draw the shape, best first. */
export function candidatesFor(shape: VisualShape): AnyFormSpec[] {
  // Slices of one whole (a breakdown) read first as parts of it: a donut before a bar chart.
  const boost = (form: AnyFormSpec) =>
    shape.kind === 'items' && shape.whole && form.family === 'parts' ? 1000 : 0;
  return LIVE_FORMS.filter((form) => form.kind === shape.kind && safeFits(form, shape)).sort(
    (a, b) => b.rank + boost(b) - (a.rank + boost(a)) || a.id.localeCompare(b.id),
  );
}

function safeFits(form: AnyFormSpec, shape: VisualShape): boolean {
  try {
    return form.fits(shape);
  } catch {
    return false;
  }
}

/** Forms that show the creatives themselves: never traded for variety (owner, 2026-12-17: a
 *  creative is never named without its picture). */
const PICTURE_FORMS: ReadonlySet<string> = new Set(['gallery']);

/**
 * The best form for the shape that is not in `used`; the best one overall when all are used. A
 * shape whose items carry their pictures keeps the picture form even when another module on the
 * canvas already uses it.
 */
export function chooseForm(
  shape: VisualShape,
  used: ReadonlySet<string> = new Set(),
): AnyFormSpec | null {
  const candidates = candidatesFor(shape);
  const pictured = candidates.find((form) => PICTURE_FORMS.has(form.id));
  if (pictured) return pictured;
  return candidates.find((form) => !used.has(form.id)) ?? candidates[0] ?? null;
}

type Drawable = Pick<LiveModule, 'id' | 'archetype' | 'envelope'> &
  Partial<Pick<LiveModule, 'createdAt'>>;

export function shapeOfModule(module: Drawable): VisualShape | null {
  return module.envelope.status === 'ready'
    ? shapeOf(module.archetype, module.envelope.data)
    : null;
}

/**
 * Module id → form id for a canvas. Modules pick in the order they were placed, oldest first, so a
 * module that arrives never takes the form of one already there; `kept` (what the canvas drew
 * last) holds each module to its form while the form still fits its data, so one that leaves or a
 * new read does not redraw its neighbours either. A person learns a chart by its shape: it only
 * changes when its own data no longer fits it.
 */
export function assignForms(
  modules: readonly Drawable[],
  kept: ReadonlyMap<string, string> = new Map(),
): Map<string, string> {
  const used = new Set<string>();
  const out = new Map<string, string>();
  const shapes = new Map(modules.map((module) => [module.id, shapeOfModule(module)]));
  for (const module of modules) {
    const shape = shapes.get(module.id);
    const id = kept.get(module.id);
    if (!id) continue;
    // A module re-reading (no shape yet) keeps its form for when the read lands.
    if (shape && !candidatesFor(shape).some((form) => form.id === id)) continue;
    used.add(id);
    out.set(module.id, id);
  }
  const placed = modules
    .map((module, index) => ({ module, index }))
    .sort(
      (a, b) =>
        (a.module.createdAt ?? '').localeCompare(b.module.createdAt ?? '') || a.index - b.index,
    );
  for (const { module } of placed) {
    if (out.has(module.id)) continue;
    const shape = shapes.get(module.id);
    if (!shape) continue;
    const form = chooseForm(shape, used);
    if (!form) continue;
    used.add(form.id);
    out.set(module.id, form.id);
  }
  return out;
}
