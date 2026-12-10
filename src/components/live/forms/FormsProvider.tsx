'use client';

// The canvas tells each module body which form it draws with: no two modules on one canvas draw the
// same way while another form fits, and a module keeps its form when its neighbours change. Outside a canvas (a session's flowing modules, the gallery, a shared page) a
// module draws with the best form for its own shape.

import type { LiveModule } from '@continuum/contracts';
import { createContext, type ReactNode, useContext, useEffect, useMemo, useRef } from 'react';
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
  // What the canvas drew last, so a module keeps its form as others come and go (assignForms).
  const drawn = useRef<ReadonlyMap<string, string>>(new Map());
  const assigned = useMemo(() => assignForms(modules, drawn.current), [modules]);
  useEffect(() => {
    drawn.current = assigned;
  }, [assigned]);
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
