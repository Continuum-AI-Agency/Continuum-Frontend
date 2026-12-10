// Which form draws which module. A module's shape names the family of forms that can draw it;
// among those that fit, the best-ranked one wins unless another module on the same canvas already
// drew with it, so two rankings side by side read as bars and as a lollipop, not as two bar
// charts. Deterministic: the same canvas in the same order always draws the same way.

import type { LiveModule } from '@continuum/contracts';
import { COMPARE_FORMS } from './families/compare';
import { CREATIVE_FORMS } from './families/creative';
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

/** The best form for the shape that is not in `used`; the best one overall when all are used. */
export function chooseForm(
  shape: VisualShape,
  used: ReadonlySet<string> = new Set(),
): AnyFormSpec | null {
  const candidates = candidatesFor(shape);
  return candidates.find((form) => !used.has(form.id)) ?? candidates[0] ?? null;
}

type Drawable = Pick<LiveModule, 'id' | 'archetype' | 'envelope'>;

export function shapeOfModule(module: Drawable): VisualShape | null {
  return module.envelope.status === 'ready'
    ? shapeOf(module.archetype, module.envelope.data)
    : null;
}

/** Module id → form id for a canvas, in the canvas's reading order. */
export function assignForms(modules: readonly Drawable[]): Map<string, string> {
  const used = new Set<string>();
  const out = new Map<string, string>();
  for (const module of modules) {
    const shape = shapeOfModule(module);
    if (!shape) continue;
    const form = chooseForm(shape, used);
    if (!form) continue;
    used.add(form.id);
    out.set(module.id, form.id);
  }
  return out;
}
