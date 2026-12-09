'use client';

// The seam between the marks a renderer draws and the one floating field the provider owns.
// Marks only know how to say "this element was pointed at"; the provider decides what that
// means (replace the selection, extend it, open the field).

import type { LiveModule, LiveSelectionElement } from '@continuum/contracts';
import { createContext, useContext } from 'react';

export type LiveSelectionContextValue = {
  /**
   * Points at elements of one module. `additive` extends the selection (shift/ctrl/cmd) when it is
   * the same module's; otherwise the pointed-at elements replace it. Pointing at the only selected
   * element again takes the selection away.
   */
  select(
    module: LiveModule,
    elements: readonly LiveSelectionElement[],
    anchor: Element,
    additive: boolean,
  ): void;
  isSelected(moduleId: string, element: LiveSelectionElement): boolean;
};

export const LiveSelectionContext = createContext<LiveSelectionContextValue | null>(null);

/** Null outside a provider: a renderer drawn without one (a gallery, a thumbnail) is simply inert. */
export const useLiveSelectionContext = (): LiveSelectionContextValue | null =>
  useContext(LiveSelectionContext);
