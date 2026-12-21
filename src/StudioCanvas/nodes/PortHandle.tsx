'use client';

import {
  DRAFT_INPUT_HANDLE,
  DRAFT_OUTPUT_HANDLE,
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

const PORT_TYPE_KEYS = {
  image: 'image_1aa4cb0b',
  video: 'video_d534be82',
  audio: 'audio_bc1b8890',
  text: 'text_71988c4d',
  document: 'document_d6bd8c0a',
  direction: 'direction_9c8a9579',
  media: 'media_d357175c',
} as const satisfies Record<StudioPortDataType, string>;

// Draft IDs travel as text, but the publisher only accepts a Planner draft.
export function portKindKey(handleId: string | null | undefined, kind: StudioPortDataType) {
  return handleId === DRAFT_INPUT_HANDLE || handleId === DRAFT_OUTPUT_HANDLE
    ? 'planner_draft_32cbb428'
    : PORT_TYPE_KEYS[kind];
}

function portMetadata(handleId: string, side: HandleProps['type'], node: NodeShellValue | null) {
  const direction = side === 'source' ? 'output' : 'input';
  return node
    ? getStudioPortMetadata(node, direction).find((entry) => entry.id === handleId)
    : undefined;
}

export function portTypeOf(
  handleId: string,
  side: HandleProps['type'],
  node: NodeShellValue | null,
) {
  return portMetadata(handleId, side, node)?.dataType ?? typeFromHandleId(handleId);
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

  const port = useMemo(
    () => (dataType && name ? undefined : portMetadata(handleId, props.type, node)),
    [dataType, name, handleId, props.type, node],
  );
  const portType = dataType ?? port?.dataType ?? typeFromHandleId(handleId);
  const kind = translateUi(portKindKey(handleId, portType));
  const direction = props.type === 'source' ? 'output' : 'input';
  const limit = maxConnections ?? port?.maxConnections;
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
  const withinLimit = limit === undefined || connectionCount < limit;
  const portLabel = translateUi('wirePort', { kind, side: direction });
  const capacity =
    limit == null
      ? ''
      : withinLimit
        ? translateUi('wireCapacity', { connected: connectionCount, limit })
        : translateUi('wireFull');
  const label = translateUi('port_handle_label_5c0e1a77', {
    name: name ?? port?.name ?? handleId.replaceAll('-', ' '),
    direction,
    portType: kind,
    connected: connectionCount,
    limit: limit ?? 'none',
  });

  return (
    <Handle
      {...props}
      isConnectable={(isConnectable ?? true) && withinLimit}
      aria-label={label}
      data-port-type={portType}
      data-port-label={capacity ? `${portLabel} · ${capacity}` : portLabel}
      data-port-direction={direction}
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
