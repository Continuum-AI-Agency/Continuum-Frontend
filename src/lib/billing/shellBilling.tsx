'use client';

// The active brand's plan and credits as the app shell read them on the server (sidebarBilling.ts),
// for the places that show them away from the shell: the Live "…" menu's Créditos and the profile
// menu's "Plan y créditos". Null while billing is not live, as the shell's own widget.

import { createContext, useContext } from 'react';
import type { SidebarBillingView } from './sidebarBilling';

export type ShellBilling = {
  view: SidebarBillingView | null;
  /** The reader owns the active brand: Top up opens where they are (others go to Billing). */
  owner: boolean;
};

const ShellBillingContext = createContext<ShellBilling>({ view: null, owner: false });

export const ShellBillingProvider = ShellBillingContext.Provider;

export function useShellBilling(): ShellBilling {
  return useContext(ShellBillingContext);
}

/**
 * How full the credit meter is: what is left over everything the period holds (the plan's
 * included credits plus rollover and purchased ones). Null for a brand that is not metered.
 */
export function creditsMeter(
  view: SidebarBillingView | null,
): { remaining: number; total: number; share: number } | null {
  if (view?.kind !== 'metered') return null;
  const total = view.includedCredits + view.rolloverCredits + view.purchasedCredits;
  const remaining = view.remainingCredits;
  const share = total > 0 ? Math.max(0, Math.min(1, remaining / total)) : remaining > 0 ? 1 : 0;
  return { remaining, total, share };
}
