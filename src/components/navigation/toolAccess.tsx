'use client';

// What the tool catalog's gates read for the active brand and the person reading: the products the
// brand lacks (LockedProductsProvider), whether Automatizaciones can be used (the shell decides it
// from the deployment and the person's admin flag) and whether the brand has Live. The menu, the
// palette and the «Herramientas» group in Live's tab index all ask here, so they always agree.

import { createContext, type ReactNode, useContext, useMemo } from 'react';
import { useProductLocked } from '@/lib/billing/lockedProducts';
import { useHasLive } from './LiveNavProvider';
import type { ToolAccess } from './toolCatalog';

// Outside the shell nobody can use Automatizaciones: the most careful answer.
const AutomationsContext = createContext(false);

export function ToolAccessProvider({
  automations,
  children,
}: {
  /** `canAccessAutomations` for this person and deployment. */
  automations: boolean;
  children: ReactNode;
}) {
  return <AutomationsContext.Provider value={automations}>{children}</AutomationsContext.Provider>;
}

export function useToolAccess(): ToolAccess {
  const studio = useProductLocked('studio');
  const organic = useProductLocked('organic_agent');
  const paid = useProductLocked('paid_media');
  const automations = useContext(AutomationsContext);
  const hasLive = useHasLive();
  return useMemo(() => {
    const locked: ToolAccess['locked'] = [
      ...(studio ? (['studio'] as const) : []),
      ...(organic ? (['organic_agent'] as const) : []),
      ...(paid ? (['paid_media'] as const) : []),
    ];
    return { locked, automations, hasLive };
  }, [studio, organic, paid, automations, hasLive]);
}
