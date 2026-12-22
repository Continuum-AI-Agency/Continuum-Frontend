// A module's content size: envelope → shape → the form that draws it → what that form needs
// (prefers.ts). The canvas layout reads it to give a module the room its content uses. Null when
// the content is not known yet (a read pending, an archetype no form draws and no rule covers, a
// form that declares nothing): the layout then keeps the size the module asked for.

import { ArchetypeDataSchemas } from '@continuum/contracts';
import { chooseForm, formById, shapeOfModule } from './choose';
import { type FormPrefers, tablePrefers } from './prefers';

type Sized = Parameters<typeof shapeOfModule>[0];

/**
 * What the module's content needs. `formId` names the form the canvas drew it with, when known;
 * otherwise the best form for its shape (the one `chooseForm` picks on an empty canvas).
 */
export function contentSizeOf(module: Sized, formId?: string): FormPrefers | null {
  const shape = shapeOfModule(module);
  if (shape) {
    const named = formId ? formById(formId) : undefined;
    const form =
      named && named.kind === shape.kind && named.fits(shape) ? named : chooseForm(shape);
    if (form) {
      try {
        return form.prefers?.(shape) ?? null;
      } catch {
        return null;
      }
    }
  }
  return archetypeSizeOf(module);
}

/** A module no form draws is drawn by its archetype renderer; a table there sizes by its columns. */
function archetypeSizeOf(module: Sized): FormPrefers | null {
  if (module.envelope.status !== 'ready' || module.archetype !== 'table') return null;
  const parsed = ArchetypeDataSchemas.table.safeParse(module.envelope.data);
  if (!parsed.success) return null;
  return tablePrefers(parsed.data.columns.length, parsed.data.rows.length);
}
