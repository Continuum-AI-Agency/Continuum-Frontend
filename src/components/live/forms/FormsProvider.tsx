'use client';

// The canvas tells each module body which form it drew with, so no two modules on one canvas draw
// the same way. Outside a canvas (a session's flowing modules, the gallery, a shared page) a
// module draws with the best form for its own shape.

import type { LiveModule } from '@continuum/contracts';
import { createContext, type ReactNode, useContext, useMemo } from 'react';
import { assignForms, chooseForm, formById } from './choose';
import type { VisualShape } from './shape';
import type { AnyFormSpec } from './types';

const FormsContext = createContext<ReadonlyMap<string, string> | null>(null);

export function FormsProvider({
  modules,
  children,
}: {
  modules: readonly LiveModule[];
  children: ReactNode;
}) {
  const assigned = useMemo(() => assignForms(modules), [modules]);
  return <FormsContext.Provider value={assigned}>{children}</FormsContext.Provider>;
}

export function useFormFor(moduleId: string, shape: VisualShape | null): AnyFormSpec | null {
  const assigned = useContext(FormsContext);
  return useMemo(() => {
    if (!shape) return null;
    const id = assigned?.get(moduleId);
    const form = id ? formById(id) : undefined;
    return form && form.kind === shape.kind ? form : chooseForm(shape);
  }, [assigned, moduleId, shape]);
}
