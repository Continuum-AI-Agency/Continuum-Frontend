'use client';

// A published pipeline as ONE collapsed box: its name, the pinned revision, its declared
// ports as typed handles, and what the last server run filed on it. "View inside" shows the
// pinned graph read-only; Detach inlines it, one way, as ordinary nodes. A pin whose row was
// republished or unpublished says so here, because the server refuses to run it.

import {
  PIPELINE_OUTPUTS_KEY,
  type PipelineNodePort,
  pipelineInputHandle,
  pipelineOutputHandle,
  readPipelineNodeData,
  STUDIO_NODE_REGISTRY,
  type StudioNodeType,
} from '@continuum/contracts';
import { useQuery } from '@tanstack/react-query';
import { type Edge, type NodeProps, Position, type Node as ReactFlowNode } from '@xyflow/react';
import { useTranslations as useUiTranslations } from 'next-intl';
import { useState } from 'react';
import { Node as CanvasNode, NodeContent } from '@/components/ai-elements/node';
import { Plug } from '@/components/icons';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { listAiStudioWorkflowsAction } from '@/lib/ai-studio/workflowActions';
import type { AiStudioWorkflow } from '@/lib/schemas/aiStudio';
import { nodeThumbnail } from '../../components/NodeShell';
import { useStudioMetadata } from '../../hooks/useStudioMetadata';
import { useStudioStore } from '../../stores/useStudioStore';
import type { StudioNode } from '../../types';
import { rehydrateWorkflowMediaNodes } from '../../utils/rehydrateWorkflowMedia';
import { normalizeWorkflowSnapshot } from '../../utils/workflowSerialization';
import { NodeBadge, NodeOverlayNote, NodeTitleBar } from '../NodeChrome';
import { PortHandle } from '../PortHandle';
import { detachPipelineNode, pipelinePinState } from './pipelineNodes';

type GraphNode = { id: string; type?: string; data?: { label?: unknown } };
type GraphEdge = { id?: string; source: string; target: string };

/** The brand's saved workflows: the same query (and cache) the Add palette lists templates from. */
const useBrandWorkflows = (brandId: string | undefined, enabled: boolean) =>
  useQuery({
    queryKey: ['add-palette-workflows', brandId],
    queryFn: () => listAiStudioWorkflowsAction(brandId as string),
    enabled: enabled && Boolean(brandId),
    staleTime: 60_000,
  });

async function detach(nodeId: string, row: AiStudioWorkflow) {
  const before = useStudioStore.getState();
  const snapshot = normalizeWorkflowSnapshot(
    { nodes: row.nodes as StudioNode[], edges: row.edges as Edge[] },
    before.defaultEdgeType,
  );
  const graph = {
    nodes: await rehydrateWorkflowMediaNodes(snapshot.nodes, undefined, before.brandId),
    edges: snapshot.edges,
  };
  const store = useStudioStore.getState();
  const node = store.nodes.find((candidate) => candidate.id === nodeId);
  if (!node) return;
  const next = detachPipelineNode({
    node,
    graph,
    metadata: row.metadata,
    nodes: store.nodes,
    edges: store.edges,
  });
  if (!next) return;
  store.takeSnapshot();
  // Recorded as a deletion so collaborators drop the box too; the wires that survive the
  // rewire keep their ids and must not be.
  store.deleteNode(nodeId);
  store.setNodes(next.nodes);
  store.setEdges(next.edges);
  store.clearDeletedIds(
    [],
    next.edges.map((edge) => edge.id),
  );
  store.triggerSave();
}

function PortRow({ port, direction }: { port: PipelineNodePort; direction: 'input' | 'output' }) {
  const input = direction === 'input';
  return (
    <li className={input ? 'relative pl-2' : 'relative pr-2 text-right'}>
      <span className="truncate text-2xs text-muted-foreground">
        {port.label}
        {port.required ? ' *' : ''}
      </span>
      <PortHandle
        type={input ? 'target' : 'source'}
        position={input ? Position.Left : Position.Right}
        id={input ? pipelineInputHandle(port.id) : pipelineOutputHandle(port.id)}
        name={port.label}
        dataType={port.kind}
        className="!size-3"
      />
    </li>
  );
}

function InsideDialog({
  row,
  open,
  onOpenChange,
  revision,
}: {
  row: AiStudioWorkflow;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  revision: number;
}) {
  const translateUi = useUiTranslations('studio');
  const metadata = useStudioMetadata();
  const nodes = row.nodes as GraphNode[];
  const edges = row.edges as GraphEdge[];
  const nameOf = (id: string) => {
    const node = nodes.find((candidate) => candidate.id === id);
    if (!node) return id;
    if (typeof node.data?.label === 'string' && node.data.label) return node.data.label;
    return metadata(STUDIO_NODE_REGISTRY[node.type as StudioNodeType]?.label ?? node.type ?? id);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>
            {translateUi('pipelineNodeInsideTitle', { name: row.name, revision })}
          </DialogTitle>
          <DialogDescription>
            {translateUi('pipelineNodeInsideDescription', {
              nodes: nodes.length,
              edges: edges.length,
            })}
          </DialogDescription>
        </DialogHeader>
        <ol className="max-h-80 space-y-1 overflow-y-auto text-sm" data-testid="pipeline-inside">
          {nodes.map((node) => (
            <li key={node.id}>
              <span className="font-medium">{nameOf(node.id)}</span>
              {edges
                .filter((edge) => edge.source === node.id)
                .map((edge) => (
                  <span
                    key={edge.id ?? `${edge.source}-${edge.target}`}
                    className="ml-2 text-xs text-muted-foreground"
                  >
                    → {nameOf(edge.target)}
                  </span>
                ))}
            </li>
          ))}
        </ol>
      </DialogContent>
    </Dialog>
  );
}

export function PipelineNode({
  id,
  data,
  selected,
}: NodeProps<ReactFlowNode<Record<string, unknown>>>) {
  const translateUi = useUiTranslations('studio');
  const metadata = useStudioMetadata();
  const pin = readPipelineNodeData(data);
  const brandId = useStudioStore((state) => state.brandId);
  const rows = useBrandWorkflows(brandId, Boolean(pin));
  const [inside, setInside] = useState(false);
  const [confirming, setConfirming] = useState(false);

  if (!pin) {
    return (
      <CanvasNode
        handles={{ target: false, source: false }}
        selected={selected}
        className="min-w-[240px]"
      >
        <NodeTitleBar icon={Plug} label={metadata('Pipeline')} />
        <NodeContent className="p-3 text-xs text-muted-foreground">
          {translateUi('pipelineNodeUnpinned')}
        </NodeContent>
      </CanvasNode>
    );
  }

  const state = pipelinePinState(pin, rows.data);
  const row = rows.data?.find((candidate) => candidate.id === pin.pipelineId);
  const produced = Object.keys((data[PIPELINE_OUTPUTS_KEY] as Record<string, unknown>) ?? {});
  const thumbnail = nodeThumbnail(data);

  return (
    <div className="relative min-w-[240px]">
      <CanvasNode
        handles={{ target: false, source: false }}
        selected={selected}
        className="overflow-visible border-border/60 bg-background"
      >
        <NodeTitleBar icon={Plug} label={pin.name} title={metadata('Pipeline')}>
          <NodeBadge>{translateUi('pipelineNodeRevision', { revision: pin.revision })}</NodeBadge>
        </NodeTitleBar>
        <NodeContent className="flex flex-col gap-2 p-0 py-2">
          <div className="grid grid-cols-2 gap-2">
            <ul aria-label={translateUi('inputs_7abc49df')} className="space-y-1.5">
              {pin.inputs.map((port) => (
                <PortRow key={port.id} port={port} direction="input" />
              ))}
            </ul>
            <ul aria-label={translateUi('pipelineNodeOutputs')} className="space-y-1.5">
              {pin.outputs.map((port) => (
                <PortRow key={port.id} port={port} direction="output" />
              ))}
            </ul>
          </div>
          <div className="px-2" data-testid="pipeline-last-run">
            {thumbnail ? (
              // biome-ignore lint/performance/noImgElement: signed rendition URLs.
              <img
                src={thumbnail}
                alt=""
                className="mb-1 max-h-32 w-full rounded-sm bg-muted object-contain"
              />
            ) : null}
            <p className="text-2xs text-muted-foreground">
              {produced.length > 0
                ? pin.outputs
                    .filter((port) => produced.includes(port.id))
                    .map((port) => port.label)
                    .join(' · ')
                : translateUi('pipelineNodeNotRun')}
            </p>
          </div>
          {state === 'stale' || state === 'missing' ? (
            <p
              role="status"
              className="mx-2 rounded-sm bg-destructive/10 px-1.5 py-1 text-2xs text-destructive"
            >
              {state === 'stale'
                ? translateUi('pipelineNodeStale', { revision: pin.revision })
                : translateUi('pipelineNodeMissing')}
            </p>
          ) : null}
          <div className="flex gap-1 px-2">
            <Button
              size="sm"
              variant="outline"
              className="nodrag h-6 px-2 text-xs"
              disabled={!row}
              onClick={() => setInside(true)}
            >
              {translateUi('pipelineNodeViewInside')}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="nodrag h-6 px-2 text-xs"
              disabled={!row || state === 'missing'}
              onClick={() => setConfirming(true)}
            >
              {translateUi('pipelineNodeDetach')}
            </Button>
          </div>
          {rows.isError ? (
            <NodeOverlayNote tone="destructive">
              {translateUi('pipelineNodeLoadFailed')}
            </NodeOverlayNote>
          ) : null}
        </NodeContent>
      </CanvasNode>
      {row ? (
        <InsideDialog row={row} open={inside} onOpenChange={setInside} revision={pin.revision} />
      ) : null}
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{translateUi('pipelineNodeDetachTitle')}</AlertDialogTitle>
            <AlertDialogDescription>{translateUi('pipelineNodeDetachBody')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{translateUi('cancel_19766ed6')}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirming(false);
                if (row) void detach(id, row);
              }}
            >
              {translateUi('pipelineNodeDetach')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
