import { type ConnectionValidationCode, validateConnection } from '@continuum/contracts';
import type { Connection, Edge } from '@xyflow/react';
import type { StudioNode } from '../types';
import { drawnPorts } from './referenceWiring';

const inputRole = (id: string) => {
  if (id === 'prompt-in') return 'prompt';
  if (id === 'ref-images') return 'ref-image';
  return id;
};

export interface WirePlan {
  connections: Connection[];
  skipped: { nodeId: string; code: ConnectionValidationCode }[];
}

// Only fan out one end. A wire drawn *inside* a group still edits just that pair.
// Keep the port role when possible. Never guess between two different matches,
// e.g. first frame and last frame or prompt and negative prompt.
export function planSelectionWires(
  primary: Connection,
  nodes: StudioNode[],
  edges: Edge[],
  selection: ReadonlySet<string>,
): WirePlan | null {
  const sources = selection.has(primary.source);
  if (selection.size < 2 || sources === selection.has(primary.target)) return null;
  if (!validateConnection(primary, edges, nodes).valid) return null;
  const id = sources ? primary.source : primary.target;
  const handle = sources ? primary.sourceHandle : primary.targetHandle;
  const direction = sources ? 'output' : 'input';
  const original = nodes.find((n) => n.id === id);
  if (!original) return null;
  const port = drawnPorts(original, direction).find((p) => p.id === handle);
  if (!port) return null;
  const plan: WirePlan = { connections: [primary], skipped: [] };
  const pending = [...edges, primary];
  for (const node of nodes) {
    if (node.id === id || !selection.has(node.id) || !node.selected || node.hidden) continue;
    const matching = drawnPorts(node, direction).filter((p) => p.dataType === port.dataType);
    const peer =
      matching.find((p) => p.id === handle) ??
      (!sources ? matching.find((p) => inputRole(p.id) === inputRole(port.id)) : undefined) ??
      (matching.length === 1 ? matching[0] : undefined);
    if (!peer) {
      plan.skipped.push({ nodeId: node.id, code: 'incompatible_data_type' });
      continue;
    }
    const candidate = sources
      ? { ...primary, source: node.id, sourceHandle: peer.id }
      : { ...primary, target: node.id, targetHandle: peer.id };
    const verdict = validateConnection(candidate, pending, nodes);
    if (!verdict.valid) {
      plan.skipped.push({ nodeId: node.id, code: verdict.code });
      continue;
    }
    plan.connections.push(candidate);
    pending.push(candidate);
  }
  return plan.connections.length + plan.skipped.length > 1 ? plan : null;
}
