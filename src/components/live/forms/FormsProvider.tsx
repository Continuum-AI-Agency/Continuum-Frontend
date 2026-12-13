'use client';

// The canvas tells each module body which form it draws with: no two modules on one canvas draw the
// same way while another form fits, and a module keeps its form when its neighbours change. Outside a canvas (a session's flowing modules, the gallery, a shared page) a
// module draws with the best form for its own shape.
//
// The provider hands out a store, not the assignment itself: each body subscribes to its own
// module's form id (a string), so a realtime fold that changes one module re-renders only the
// bodies whose form actually changed, never every module on the canvas.

import type { LiveModule } from '@continuum/contracts';
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react';
import { assignForms, chooseForm, formById } from './choose';
import type { VisualShape } from './shape';
import type { AnyFormSpec } from './types';

type FormsStore = {
  formOf: (moduleId: string) => string | undefined;
  subscribe: (listener: () => void) => () => void;
  /** What the canvas drew last, so a module keeps its form as others come and go (assignForms). */
  assign: (modules: readonly LiveModule[]) => void;
};

function createFormsStore(modules: readonly LiveModule[]): FormsStore {
  let assigned: ReadonlyMap<string, string> = assignForms(modules);
  const listeners = new Set<() => void>();
  return {
    formOf: (moduleId) => assigned.get(moduleId),
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    assign: (next) => {
      const fresh = assignForms(next, assigned);
      const same =
        fresh.size === assigned.size &&
        [...fresh].every(([moduleId, formId]) => assigned.get(moduleId) === formId);
      if (same) return;
      assigned = fresh;
      for (const listener of listeners) listener();
    },
  };
}

const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

const FormsContext = createContext<FormsStore | null>(null);

export function FormsProvider({
  modules,
  children,
}: {
  modules: readonly LiveModule[];
  children: ReactNode;
}) {
  const [store] = useState(() => createFormsStore(modules));
  // Before paint, so a body whose form changed redraws in the same frame as its data.
  useIsomorphicLayoutEffect(() => store.assign(modules), [store, modules]);
  return <FormsContext.Provider value={store}>{children}</FormsContext.Provider>;
}

const NO_SUBSCRIPTION = () => () => undefined;
const NO_FORM = () => undefined;

export function useFormFor(moduleId: string, shape: VisualShape | null): AnyFormSpec | null {
  const store = useContext(FormsContext);
  const id = useSyncExternalStore(
    store?.subscribe ?? NO_SUBSCRIPTION,
    store ? () => store.formOf(moduleId) : NO_FORM,
    store ? () => store.formOf(moduleId) : NO_FORM,
  );
  return useMemo(() => {
    if (!shape) return null;
    const form = id ? formById(id) : undefined;
    return form && form.kind === shape.kind ? form : chooseForm(shape);
  }, [id, shape]);
}
