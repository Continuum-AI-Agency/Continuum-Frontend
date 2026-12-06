import { createContext, useContext } from 'react';

/**
 * The node a handle belongs to, handed down by the NodeShell so a PortHandle can resolve
 * its port type without subscribing to the graph. The value changes only when THIS node's
 * type or data does, so a handle never re-renders for another node's change.
 */
export type NodeShellValue = { id: string; type: string; data: Record<string, unknown> };

export const NodeShellContext = createContext<NodeShellValue | null>(null);

export const useNodeShell = (): NodeShellValue | null => useContext(NodeShellContext);
