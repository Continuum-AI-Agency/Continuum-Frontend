// A pass-through that pins one modality and hands it to everyone downstream.
//
// It draws exactly ONE source handle. The fan-out is MANY EDGES leaving that handle,
// not many handles — which is the entire point of the node: one upstream result, wired
// once, reused by every consumer without re-running the thing that produced it. A node
// with N output ports would be a splitter, and would need N of everything.

import {
  ROUTER_INPUT_HANDLE,
  ROUTER_OUTPUT_HANDLE,
  type StudioEmittedModality,
} from '@continuum/contracts';
import { type NodeProps, Position, type Node as ReactFlowNode } from '@xyflow/react';
import { useTranslations as useUiTranslations } from 'next-intl';
import type React from 'react';
import { Node as CanvasNode, NodeContent } from '@/components/ai-elements/node';
import { Share2 } from '@/components/icons';
import type { RouterNodeData } from '../types';
import { EDGE_COLOR_BY_MODALITY, ModalityPreview } from './modalityPreview';
import { NodeBadge, NodeTitleBar } from './NodeChrome';
import { PortHandle } from './PortHandle';

const MODALITY_LABEL: Readonly<Record<StudioEmittedModality, string>> = {
  image: 'Image',
  video: 'Video',
  text: 'Text',
};

const handleStyle = (locked: StudioEmittedModality | null): React.CSSProperties => ({
  ['--edge-color' as keyof React.CSSProperties]: locked
    ? EDGE_COLOR_BY_MODALITY[locked]
    : 'var(--edge-text)',
});

export function RouterNode({ data, selected }: NodeProps<ReactFlowNode<RouterNodeData>>) {
  const translateUi = useUiTranslations('studio');

  const locked = data.lockedType;

  return (
    // `size-full`, never a hardcoded box: the node is created 200x120 by `createNodeData`,
    // and a card drawn 180x110 inside it leaves React Flow's selection outline bounding
    // something the user cannot see — the same defect as #295's resize handles.
    <div className="relative size-full min-h-[110px] min-w-[180px]">
      <CanvasNode
        handles={{ target: false, source: false }}
        selected={selected}
        className="size-full overflow-hidden border-border/60 bg-background"
      >
        <NodeTitleBar icon={Share2} label={translateUi('router_065d8e6c')}>
          <NodeBadge>{locked ? MODALITY_LABEL[locked] : translateUi('unset_8d2dd4e8')}</NodeBadge>
        </NodeTitleBar>
        <NodeContent className="flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-muted/30 p-0">
          <ModalityPreview
            modality={locked}
            data={data}
            emptyLabel={
              locked
                ? translateUi('nothing_through_yet_2eaa4f98')
                : translateUi('connect_a_source_97918e01')
            }
          />
        </NodeContent>
      </CanvasNode>
      <PortHandle
        type="target"
        position={Position.Left}
        id={ROUTER_INPUT_HANDLE}
        className="!size-3"
        style={handleStyle(locked)}
      />
      <PortHandle
        type="source"
        position={Position.Right}
        id={ROUTER_OUTPUT_HANDLE}
        className="!size-3"
        style={handleStyle(locked)}
      />
    </div>
  );
}
