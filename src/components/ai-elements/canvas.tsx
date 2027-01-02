import type { Edge, Node, ReactFlowProps } from '@xyflow/react';
import { Background, ReactFlow } from '@xyflow/react';
import { useTranslations } from 'next-intl';
import { type ComponentProps, type ReactNode, useMemo } from 'react';
import '@xyflow/react/dist/style.css';

type CanvasProps<NodeType extends Node = Node, EdgeType extends Edge = Edge> = ReactFlowProps<
  NodeType,
  EdgeType
> & {
  children?: ReactNode;
  backgroundProps?: Partial<ComponentProps<typeof Background>>;
};

const deleteKeyCode = ['Backspace', 'Delete'];

export function Canvas<NodeType extends Node = Node, EdgeType extends Edge = Edge>({
  children,
  backgroundProps,
  proOptions,
  ariaLabelConfig,
  ...props
}: CanvasProps<NodeType, EdgeType>) {
  // React Flow names its zoom / fit / lock buttons (aria-label and tooltip) in English unless told
  // otherwise; every canvas here gets them in the reader's language. A caller's own label wins.
  const uiText = useTranslations('common');
  const labels = useMemo(
    () => ({
      'controls.ariaLabel': uiText('canvasControls'),
      'controls.zoomIn.ariaLabel': uiText('canvasZoomIn'),
      'controls.zoomOut.ariaLabel': uiText('canvasZoomOut'),
      'controls.fitView.ariaLabel': uiText('canvasFitView'),
      'controls.interactive.ariaLabel': uiText('canvasToggleInteractive'),
      ...ariaLabelConfig,
    }),
    [uiText, ariaLabelConfig],
  );
  return (
    <ReactFlow
      // Nodes are placed by React Flow's own transforms and load in as the graph lays out;
      // a row-by-row resolve (useRowResolve) here would animate a layout, not a loaded list.
      data-row-resolve="skip"
      deleteKeyCode={deleteKeyCode}
      fitView
      panOnDrag={false}
      panOnScroll
      selectionOnDrag={true}
      nodesFocusable
      edgesFocusable
      elementsSelectable
      zoomOnDoubleClick={false}
      {...props}
      ariaLabelConfig={labels}
      proOptions={{ ...proOptions, hideAttribution: true }}
    >
      <Background color="var(--studio-grid-dot)" gap={16} {...backgroundProps} />
      {children}
    </ReactFlow>
  );
}
