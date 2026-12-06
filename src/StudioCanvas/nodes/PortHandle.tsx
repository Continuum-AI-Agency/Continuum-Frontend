'use client';

import {
  getStudioPortMetadata,
  readPipelinePortMarks,
  type StudioPortDataType,
} from '@continuum/contracts';
import { Handle, type HandleProps, useNodeConnections, useNodeId } from '@xyflow/react';
import { useTranslations as useUiTranslations } from 'next-intl';
import { type CSSProperties, useMemo } from 'react';
import { cn } from '@/lib/utils';
import { type NodeShellValue, useNodeShell } from './nodeShellContext';
import { PipelinePortBadge } from './pipeline/PipelinePortBadge';

/** A handle id read on its own, for a handle drawn outside a shell (a node's unit test). */
const typeFromHandleId = (handleId: string): StudioPortDataType => {
  if (handleId.includes('image') || handleId.includes('frame')) return 'image';
  if (handleId.includes('video') || handleId.startsWith('clip-')) return 'video';
  if (handleId.includes('audio')) return 'audio';
  if (handleId.includes('document')) return 'document';
  return 'text';
};

/**
 * The port's data type, from the same contracts metadata the graph validator reads, so a
 * handle's colour and the connections it accepts cannot disagree. Router, batch and
 * action ports carry what their data says they carry, which only the node can tell.
 */
export function portTypeOf(
  handleId: string,
  handleType: HandleProps['type'],
  node: NodeShellValue | null,
): StudioPortDataType {
  if (node) {
    const direction = handleType === 'source' ? 'output' : 'input';
    const port = getStudioPortMetadata(node, direction).find((entry) => entry.id === handleId);
    if (port) return port.dataType;
  }
  return typeFromHandleId(handleId);
}

export type PortHandleProps = HandleProps & {
  /** Read from the node wrapper when absent; a node's own unit test has no wrapper. */
  nodeId?: string;
  /** Stops accepting connections once this many edges land on the handle. */
  maxConnections?: number;
  /** Human-readable port name; defaults to the handle id. */
  name?: string;
  /** Overrides the type the node's port metadata reports. */
  dataType?: StudioPortDataType;
};

/**
 * Every handle on the canvas: coloured by the type of data it carries, named for screen
 * readers, and closed once it holds `maxConnections` edges.
 *
 * Connections are counted through React Flow's per-handle lookup, so the handle re-renders
 * when ITS connections change, never on an edge change elsewhere on the canvas.
 */
export function PortHandle({
  nodeId,
  maxConnections,
  name,
  dataType,
  isConnectable,
  className,
  style,
  ...props
}: PortHandleProps) {
  const translateUi = useUiTranslations('studio');
  const node = useNodeShell();
  const contextNodeId = useNodeId();
  const handleId = props.id ?? props.type;
  const connectionCount = useNodeConnections({
    id: nodeId ?? node?.id ?? contextNodeId ?? '__detached_port_handle__',
    handleType: props.type,
    handleId: props.id ?? undefined,
  }).length;

  const portType = useMemo(
    () => dataType ?? portTypeOf(handleId, props.type, node),
    [dataType, handleId, props.type, node],
  );
  // A draft-pipeline input marked on THIS handle is drawn at it (the card hides it: there the
  // shell stacks every mark on the input side).
  const marks = useMemo(
    () =>
      props.type === 'target' && node
        ? readPipelinePortMarks(node.data).flatMap((mark) =>
            mark.direction === 'input' && mark.handleId === handleId ? [mark] : [],
          )
        : [],
    [handleId, props.type, node],
  );
  const withinLimit = maxConnections === undefined || connectionCount < maxConnections;
  const label = translateUi('port_handle_label_5c0e1a77', {
    name: name ?? handleId.replaceAll('-', ' '),
    direction: props.type === 'source' ? 'output' : 'input',
    portType,
    connected: connectionCount,
    limit: maxConnections ?? 'none',
  });

  return (
    <Handle
      {...props}
      isConnectable={(isConnectable ?? true) && withinLimit}
      aria-label={label}
      data-port-type={portType}
      data-at-limit={withinLimit ? undefined : true}
      className={cn('port-handle', className)}
      style={{ ['--edge-color' as keyof CSSProperties]: `var(--edge-${portType})`, ...style }}
    >
      {marks.map((mark) => (
        <PipelinePortBadge key={mark.id} label={mark.label} kind={mark.kind} direction="input" />
      ))}
    </Handle>
  );
}
