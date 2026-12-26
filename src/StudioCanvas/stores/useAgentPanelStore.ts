'use client';

import type { AgentSpendMode, CanvasPresenceClaim } from '@continuum/contracts';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

// The agent panel's canvas-wide state: the person's spend mode (remembered per browser, a UI
// preference) and the presence claims broadcast on the open room (never persisted).

type AgentPanelState = {
  mode: AgentSpendMode;
  setMode: (mode: AgentSpendMode) => void;
  /** Latest claim per agent on the open room, as broadcast; lapsed ones are filtered on read. */
  claims: Record<string, CanvasPresenceClaim>;
  applyClaim: (claim: CanvasPresenceClaim) => void;
  clearClaims: () => void;
};

export const useAgentPanelStore = create<AgentPanelState>()(
  persist(
    (set) => ({
      mode: 'assist',
      setMode: (mode) => set({ mode }),
      claims: {},
      applyClaim: (claim) =>
        set((state) => ({ claims: { ...state.claims, [claim.agentId]: claim } })),
      clearClaims: () => set({ claims: {} }),
    }),
    { name: 'canvas-agent-mode', partialize: (state) => ({ mode: state.mode }) },
  ),
);
