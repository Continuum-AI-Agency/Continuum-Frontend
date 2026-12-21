import {
  type ConnectionValidationCode,
  type GraphNodeLike,
  validateConnection,
} from '@continuum/contracts';
import type { Connection, ConnectionLineComponentProps, Edge } from '@xyflow/react';

// React Flow compares distances in graph units. Keep the catch area in screen pixels.
export const wireRadius = (zoom: number) => 24 / zoom;

type Endpoint = Pick<ConnectionLineComponentProps['fromHandle'], 'id' | 'nodeId' | 'type'>;
export type WireCheck = (
  candidate: Connection | Edge,
  replacing?: string,
) => ConnectionValidationCode;

// Pointer events over a single pair must not rebuild the graph's cycle index on each move.
// A new graph snapshot gets its own validator. Only the last candidate is retained.
export function createWireCheck(nodes: GraphNodeLike[], edges: Edge[]): WireCheck {
  let previous:
    | { candidate: Connection | Edge; replacing?: string; code: ConnectionValidationCode }
    | undefined;
  return (candidate, replacing) => {
    const last = previous?.candidate;
    if (
      previous &&
      last &&
      previous.replacing === replacing &&
      last.source === candidate.source &&
      last.target === candidate.target &&
      last.sourceHandle === candidate.sourceHandle &&
      last.targetHandle === candidate.targetHandle
    )
      return previous.code;
    const remaining = replacing ? edges.filter((e) => e.id !== replacing) : edges;
    const { code } = validateConnection(candidate, remaining, nodes);
    previous = { candidate, replacing, code };
    return code;
  };
}

export const WIRE_MESSAGES = {
  valid: 'wireReady',
  self_connection: 'wireSelf',
  cycle: 'wireLoop',
  duplicate_connection: 'wireDuplicate',
  target_at_capacity: 'wireFull',
  incompatible_data_type: 'wireMismatch',
  missing_node: 'wireMissing',
  unknown_source_port: 'wireMissing',
  unknown_target_port: 'wireMissing',
  source_has_no_output: 'wireMissing',
} as const satisfies Record<ConnectionValidationCode, string>;

export function wireMessage(
  from: Endpoint,
  to: Endpoint,
  valid: boolean,
  check: (c: Connection) => ConnectionValidationCode,
) {
  if (from.type === to.type) return 'wireSameSide';
  if (valid) return WIRE_MESSAGES.valid;
  const [source, target] = from.type === 'source' ? [from, to] : [to, from];
  const code = check({
    source: source.nodeId,
    sourceHandle: source.id ?? null,
    target: target.nodeId,
    targetHandle: target.id ?? null,
  });
  // A handle may also be disabled by its editor.
  return code === 'valid' ? 'wireMissing' : WIRE_MESSAGES[code];
}

export function shouldDetachWire(
  event: MouseEvent | TouchEvent,
  state: { toNode: unknown; toHandle: unknown; isValid: boolean | null },
) {
  if (state.toHandle || state.toNode || state.isValid || event.type === 'touchcancel') return false;
  const touch = 'changedTouches' in event ? event.changedTouches[0] : null;
  const target = touch ? document.elementFromPoint(touch.clientX, touch.clientY) : event.target;
  return target instanceof Element && target.classList.contains('react-flow__pane');
}
