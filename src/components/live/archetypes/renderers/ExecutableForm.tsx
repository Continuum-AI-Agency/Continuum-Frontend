'use client';

// executable_form — a prepared write with every variable editable, previewed, then confirmed.
// The form itself (fields, preview → confirm token, receipt, undo) is lane J's <ExecutableForm>;
// this renderer only gives it the archetype frame so it sizes and themes like every other module.

import { ExecutableForm } from '../../executable';
import { ArchetypeRoot } from '../primitives';
import type { ArchetypeViewProps } from '../types';

export function ExecutableFormView({ module, size }: ArchetypeViewProps<'executable_form'>) {
  return (
    <ArchetypeRoot archetype="executable_form" size={size}>
      <ExecutableForm module={module} />
    </ArchetypeRoot>
  );
}
