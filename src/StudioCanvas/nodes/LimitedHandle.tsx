import { Handle, type HandleProps, useNodeConnections } from '@xyflow/react';

/**
 * A handle that stops accepting connections once `maxConnections` edges land on it.
 *
 * Counted through React Flow's per-handle connection lookup, so the node re-renders when
 * THIS handle's connections change, not on every edge change anywhere on the canvas.
 * `nodeId` is passed rather than read from context because a node rendered outside a
 * React Flow node wrapper (its own unit tests) has no node-id context to read.
 */
export function LimitedHandle({
  nodeId,
  maxConnections,
  isConnectable,
  ...props
}: HandleProps & { id: string; nodeId: string; maxConnections?: number }) {
  const connectionCount = useNodeConnections({
    id: nodeId,
    handleType: props.type,
    handleId: props.id,
  }).length;
  const withinLimit = !maxConnections || connectionCount < maxConnections;
  return <Handle {...props} isConnectable={(isConnectable ?? true) && withinLimit} />;
}
