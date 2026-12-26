'use client';

import { create } from 'zustand';

type PublishPanelState = {
  open: boolean;
  /** The nodes being published, captured when the panel opened; null publishes the canvas. */
  scopeNodeIds: string[] | null;
};

/** One publish panel per canvas, opened from the header or the canvas menu. */
export const usePublishPanelStore = create<PublishPanelState>(() => ({
  open: false,
  scopeNodeIds: null,
}));

/** Opens the panel on these nodes (the selection when the menu opened), or the whole canvas. */
export function openPublishPanel(nodeIds: string[]): void {
  usePublishPanelStore.setState({ open: true, scopeNodeIds: nodeIds.length > 0 ? nodeIds : null });
}

export function closePublishPanel(): void {
  usePublishPanelStore.setState({ open: false, scopeNodeIds: null });
}
