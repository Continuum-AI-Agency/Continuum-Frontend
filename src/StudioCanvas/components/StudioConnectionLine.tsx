import type { ConnectionValidationCode } from '@continuum/contracts';
import {
  type Connection,
  type ConnectionLineComponentProps,
  EdgeLabelRenderer,
  useStore,
  useStoreApi,
} from '@xyflow/react';
import { useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { Check, CircleSlash } from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { portKindKey, portTypeOf } from '../nodes/PortHandle';
import type { WirePlan } from '../utils/selectionWires';
import { wireMessage } from '../utils/wireValidation';

type Endpoint = Pick<ConnectionLineComponentProps['fromHandle'], 'id' | 'type'>;
function typeAt(node: ConnectionLineComponentProps['fromNode'], handle: Endpoint) {
  return portTypeOf(handle.id ?? '', handle.type, {
    id: node.id,
    type: node.type ?? '',
    data: node.data,
  });
}

export function StudioConnectionLine({
  fromX,
  fromY,
  toX,
  toY,
  fromHandle,
  fromNode,
  toHandle,
  toNode,
  connectionStatus,
  check,
  preview,
}: ConnectionLineComponentProps & {
  check: (c: Connection) => ConnectionValidationCode;
  preview?: (candidate: Connection) => WirePlan | null;
}) {
  const t = useTranslations('studio');
  const zoom = useStore((state) => state.transform[2]);
  const kind = useMemo(() => typeAt(fromNode, fromHandle), [fromNode, fromHandle]);
  const targetId = toHandle?.id;
  const side = toHandle?.type;
  const other = useMemo(
    () => (toNode && side ? typeAt(toNode, { id: targetId, type: side }) : null),
    [toNode, side, targetId],
  );
  const ready = connectionStatus === 'valid';
  const blocked = !!toHandle && !ready;
  const color = blocked ? 'var(--destructive)' : ready ? 'var(--success)' : `var(--edge-${kind})`;
  const mid = (fromX + toX) / 2;
  const label = t(portKindKey(fromHandle.id, kind));
  const peer = other && t(portKindKey(targetId, other));
  const forward = fromHandle.type === 'source';
  const api = useStoreApi();
  const fromId = fromHandle.nodeId;
  const toId = toHandle?.nodeId;
  const originPort = fromHandle.id;
  // Cache by port ids, never by the pointer coordinates. The store is read
  // again on drop, in case a peer changed a capacity while we were dragging.
  const batch = useMemo(() => {
    if (!preview || !ready || !toId) return null;
    const primary = forward
      ? {
          source: fromId,
          sourceHandle: originPort ?? null,
          target: toId,
          targetHandle: targetId ?? null,
        }
      : {
          target: fromId,
          targetHandle: originPort ?? null,
          source: toId,
          sourceHandle: targetId ?? null,
        };
    const plan = preview(primary);
    if (!plan) return null;
    const { nodeLookup } = api.getState();
    const point = (id: string, handleId: string | null, type: 'source' | 'target') => {
      const node = nodeLookup.get(id)?.internals;
      const port = node?.handleBounds?.[type]?.find((h) => h.id === handleId);
      if (!node || !port) return null;
      return {
        x: node.positionAbsolute.x + port.x + port.width / 2,
        y: node.positionAbsolute.y + port.y + port.height / 2,
      };
    };
    const paths = plan.connections.slice(1).map((c) => {
      const start = point(c.source, c.sourceHandle, 'source');
      const end = point(c.target, c.targetHandle, 'target');
      if (!start || !end) return null;
      const x = (start.x + end.x) / 2;
      return (
        <path
          key={JSON.stringify([c.source, c.target])}
          className="studio-connection-line"
          d={`M${start.x},${start.y} C ${x},${start.y} ${x},${end.y} ${end.x},${end.y}`}
          fill="none"
          vectorEffect="non-scaling-stroke"
        />
      );
    });
    return { paths, count: plan.connections.length, skipped: plan.skipped.length };
  }, [api, preview, ready, toId, forward, fromId, originPort, targetId]);
  const message = batch
    ? t('wireSelectionPreview', { count: batch.count, skipped: batch.skipped })
    : toHandle && t(wireMessage(fromHandle, toHandle, ready, check));
  return (
    <g
      data-wire-state={blocked ? 'invalid' : ready ? 'snapped' : 'dragging'}
      style={{ '--edge-color': color } as React.CSSProperties}
    >
      {batch?.paths}
      <path
        className="studio-connection-line"
        d={`M${fromX},${fromY} C ${mid},${fromY} ${mid},${toY} ${toX},${toY}`}
        fill="none"
        vectorEffect="non-scaling-stroke"
      />
      <circle
        cx={toX}
        cy={toY}
        r={(ready ? 7 : 4) / zoom}
        fill="var(--background)"
        stroke={color}
        strokeWidth={2 / zoom}
      />
      <EdgeLabelRenderer>
        <div
          role="status"
          className="absolute pointer-events-none z-50"
          style={{
            transformOrigin: '0 0',
            transform: `translate(${toX}px,${toY}px) scale(${1 / zoom}) translate(${side === 'target' ? 'calc(-100% - 15px)' : side === 'source' ? '15px' : '-50%'},calc(-100% - 18px))`,
          }}
        >
          <Badge
            data-slot="wire-feedback"
            variant={blocked ? 'destructive' : ready ? 'success' : 'outline'}
            className="gap-1.5 bg-background px-2.5 py-1 shadow-sm"
          >
            {ready ? <Check aria-hidden /> : blocked ? <CircleSlash aria-hidden /> : null}
            {peer ? (
              <>
                {forward ? label : peer} → {forward ? peer : label}
              </>
            ) : (
              t('wirePort', { kind: label, side: forward ? 'output' : 'input' })
            )}
            {message && <span className="border-l pl-1.5">{message}</span>}
          </Badge>
        </div>
      </EdgeLabelRenderer>
    </g>
  );
}
