import {
  type Edge,
  MiniMap,
  type Connection as ReactFlowConnection,
  ReactFlowProvider,
  reconnectEdge,
  SelectionMode,
  useReactFlow,
} from '@xyflow/react';
import { useTranslations as useUiTranslations } from 'next-intl';
import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from '@/i18n/navigation';
import '@xyflow/react/dist/style.css';
import {
  type ElementRecord,
  type MediaAsset,
  type UnfurlMediaItem,
  type UnsplashPhoto,
  validateWorkflowGraph,
} from '@continuum/contracts';
import { useQuery } from '@tanstack/react-query';
import { Palette } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { v4 as uuidv4 } from 'uuid';
import { useShallow } from 'zustand/react/shallow';
import { Canvas } from '@/components/ai-elements/canvas';
import { Connection as ConnectionLine } from '@/components/ai-elements/connection';
import { Controls } from '@/components/ai-elements/controls';
import { Panel } from '@/components/ai-elements/panel';
import { CanvasMediaLoader } from '@/components/ai-studio/CanvasMediaLoader';
import { AIStudioChat } from '@/components/ai-studio/chat/AIStudioChat';
import { CanvasComposer } from '@/components/ai-studio/composer/CanvasComposer';
import { ElementsPanel } from '@/components/ai-studio/elements/ElementsPanel';
import { useCanvasRealtime } from '@/components/ai-studio/hooks/useCanvasRealtime';
import { useCanvasRooms } from '@/components/ai-studio/hooks/useCanvasRooms';
import { useCanvasRunRequests } from '@/components/ai-studio/hooks/useCanvasRunRequests';
import { Cursor } from '@/components/realtime/cursor';
import { StylesShelfLazy } from '@/components/styles/StylesShelfLazy';
import { Button } from '@/components/ui/button';
import { ContextMenu, ContextMenuTrigger } from '@/components/ui/context-menu';
import { useToast } from '@/components/ui/ToastProvider';
import { canvasRoomHref } from '@/lib/ai-studio/canvasRoomLocation';
import { useElements } from '@/lib/ai-studio/elements';
import { inlineRemoteImage } from '@/lib/ai-studio/inlineRemoteImage';
import { buildElementDragPayload, ELEMENT_DRAG_TYPE } from '@/lib/ai-studio/referenceDrop';
import { isTechnique, techniqueApplyOptions, useTechniques } from '@/lib/ai-studio/techniques';
import { listAiStudioWorkflowsAction } from '@/lib/ai-studio/workflowActions';
import { trackUnsplashDownload } from '@/lib/api/aiStudioUnsplash.client';
import {
  buildStudioAssetDropPayload,
  STUDIO_ASSET_DROP_MIME,
} from '@/lib/creative-assets/studioAssetDrop';
import type { PlannerAiStudioHandoff } from '@/lib/organic/ai-studio-bridge';
import { CanvasRuntimeProvider } from '../contexts/CanvasRuntimeContext';
import { useApplyBackToPlanner } from '../hooks/useApplyBackToPlanner';
import { useApplyWorkflow } from '../hooks/useApplyWorkflow';
import { useCanvasDnD } from '../hooks/useCanvasDnD';
import { useCanvasKeyboardShortcuts } from '../hooks/useCanvasKeyboardShortcuts';
import { useCanvasRun } from '../hooks/useCanvasRun';
import { type PendingWire, useEdgeDropNode, wireEdgeFor } from '../hooks/useEdgeDropNode';
import { CANVAS_NODE_TYPES_WITH_FOLD, useFoldedGraph } from '../hooks/useFoldedGraph';
import { usePlannerSeedHydration } from '../hooks/usePlannerSeedHydration';
import { useStructuralNodes } from '../hooks/useStructuralNodes';
import { useTimelineRenderContinuations } from '../hooks/useTimelineRenderContinuations';
import { LibraryContextSync } from '../library/LibraryContextSync';
import { pipelineNodeFor } from '../nodes/pipeline/pipelineNodes';
import {
  listCuratedPipelineTemplates,
  pipelineTemplatePin,
} from '../nodes/pipeline/pipelineTemplates.client';
import { useStudioStore } from '../stores/useStudioStore';
import type { StudioNode } from '../types';
import { FULL_BRAND_BOOK_PIECES } from '../utils/brandEnforcement';
import { buildReferenceNodes, type ReferenceMediaItem } from '../utils/buildReferenceNodes';
import { createNodeConfig } from '../utils/createNodeConfig';
import { computeReadyNodeIds, computeStyledEdges } from '../utils/edgeStyling';
import { STUDIO_FIT_VIEW_OPTIONS } from '../utils/fitViewOptions';
import { arrivalFrameKey } from '../utils/frameArrival';
import { inlineReferenceImageNodes } from '../utils/inlineReferenceImageNodes';
import { isValidConnection } from '../utils/isValidConnection';
import { layoutInRow } from '../utils/layoutImportedNodes';
import { seedFocusNodeId } from '../utils/seedStarterFlow';
import { partitionSavedWorkflows } from '../utils/workflowList';
import { AddPalette, type AddPaletteProps, type AddPaletteTemplate } from './AddPalette';
import type { AddNodeRow, StudioCanvasNodeType } from './addNodeCatalog';
import { AgentPresenceLayer } from './agent/AgentPresenceLayer';
import { CanvasContextMenuContent } from './CanvasContextMenuContent';
import { CanvasFloatingPanel } from './CanvasFloatingPanel';
import { CanvasShortcutsPanel } from './CanvasShortcutsPanel';
import { CanvasValidationPanel } from './CanvasValidationPanel';
import { edgeTypes } from './canvasNodeTypes';
import { InteractionModeToggle } from './InteractionModeToggle';
import { LoadWorkflowDialog } from './LoadWorkflowDialog';
import { NodeInspectorPanel } from './NodeInspectorPanel';
import { PublishPipelinePanel } from './publish/PublishPipelinePanel';
import { SaveWorkflowDialog } from './SaveWorkflowDialog';
import { StudioCanvasHeader } from './StudioCanvasHeader';

function Flow({
  brandProfileId,
  realtime,
  activeRoomId,
  focusNodeId,
  organicPlannerSeed,
}: {
  brandProfileId?: string;
  realtime: ReturnType<typeof useCanvasRealtime>;
  activeRoomId?: string;
  focusNodeId?: string;
  organicPlannerSeed?: PlannerAiStudioHandoff | null;
}) {
  const translateUi = useUiTranslations('studio');

  // A bare useStudioStore() subscribes to the WHOLE store, so this 800-line component
  // re-rendered on every unrelated field change — clipboard, history, saveTrigger. The
  // shallow selector narrows that to the fields actually read here.
  const {
    nodes,
    edges,
    onNodesChange,
    onEdgesChange,
    onConnect,
    setNodes,
    setEdges,
    takeSnapshot,
    interactionMode,
    setInteractionMode,
    keyboardScope,
    triggerSave,
    setBrandId,
    setActiveRoomId,
    updateNodeData,
    defaultEdgeType,
  } = useStudioStore(
    useShallow((state) => ({
      nodes: state.nodes,
      edges: state.edges,
      onNodesChange: state.onNodesChange,
      onEdgesChange: state.onEdgesChange,
      onConnect: state.onConnect,
      setNodes: state.setNodes,
      setEdges: state.setEdges,
      takeSnapshot: state.takeSnapshot,
      interactionMode: state.interactionMode,
      setInteractionMode: state.setInteractionMode,
      keyboardScope: state.keyboardScope,
      triggerSave: state.triggerSave,
      setBrandId: state.setBrandId,
      setActiveRoomId: state.setActiveRoomId,
      updateNodeData: state.updateNodeData,
      defaultEdgeType: state.defaultEdgeType,
    })),
  );

  const { remoteCursors, updateCursor, isLoading } = realtime;

  // Only ids, types and data feed what is derived from the graph, so a drag frame
  // re-derives nothing.
  const structuralNodes = useStructuralNodes(nodes);

  // Once the user has moved the camera, they are steering. Framing every agent write
  // after that yanks the view away from what they are doing and, zoomed out on a large
  // room, mounts every node at once.
  const userSteeredCameraRef = useRef(false);
  const onMoveStart = useCallback((event: MouseEvent | TouchEvent | null) => {
    if (event) userSteeredCameraRef.current = true;
  }, []);

  // Follow this room's server runs, whoever started them (Run, an MCP agent, another tab):
  // per-node status from the run row; the server files each output into the graph.
  useCanvasRunRequests(brandProfileId || '', activeRoomId);
  useTimelineRenderContinuations(brandProfileId, activeRoomId);

  const reactFlowWrapper = useRef<HTMLDivElement>(null);
  const lastMousePositionRef = useRef({ x: 240, y: 180 });
  const contextMenuAnchorRef = useRef<{ x: number; y: number } | null>(null);

  const { screenToFlowPosition, fitView, setCenter, zoomIn, zoomOut } = useReactFlow();
  const [canvasReady, setCanvasReady] = useState(false);

  useEffect(() => {
    if (brandProfileId) {
      setBrandId(brandProfileId);
    }
  }, [brandProfileId, setBrandId]);

  useEffect(() => {
    setActiveRoomId(activeRoomId);
  }, [activeRoomId, setActiveRoomId]);

  // A planner handoff now appends into a room that may already be full, so the
  // seeded flow can land well outside the current viewport. Framing it is what makes
  // the handoff visible: seeded-but-off-screen looks identical to not seeded at all,
  // which is the report this change answers (#307). An explicit ?focusNodeId= still
  // wins — that one names a specific node the caller already chose.
  const seedFocus = organicPlannerSeed ? seedFocusNodeId(organicPlannerSeed) : undefined;
  const targetNodeId = focusNodeId ?? seedFocus;

  // One automatic frame per target, and per arrival batch. A position change used
  // to be part of the key, so dragging the focused node — or any later edit while
  // ?focusNodeId= was still in the URL — animated the camera back to its midpoint.
  const focusedNodeRef = useRef<string | null>(null);
  const framedArrivalRef = useRef<string | null>(null);
  const cameraRoomRef = useRef(activeRoomId);
  useEffect(() => {
    if (cameraRoomRef.current === activeRoomId) return;
    cameraRoomRef.current = activeRoomId;
    focusedNodeRef.current = null;
    framedArrivalRef.current = null;
    userSteeredCameraRef.current = false;
  }, [activeRoomId]);
  useEffect(() => {
    if (!targetNodeId || isLoading || !canvasReady) return;
    if (focusedNodeRef.current === targetNodeId) return;
    const target = nodes.find((node) => node.id === targetNodeId);
    if (!target) return;
    focusedNodeRef.current = targetNodeId;
    if (target.type === 'string') {
      // React Flow's initial whole-room fit can finish after this effect. Wait
      // for that camera move, then center the off-screen, unmeasured text node.
      const width = typeof target.style?.width === 'number' ? target.style.width : 420;
      const height = typeof target.style?.height === 'number' ? target.style.height : 240;
      setNodes(nodes.map((node) => ({ ...node, selected: node.id === targetNodeId })));
      void (async () => {
        await fitView({ ...STUDIO_FIT_VIEW_OPTIONS, duration: 0 });
        if (focusedNodeRef.current !== targetNodeId) return;
        await setCenter(target.position.x + width / 2, target.position.y + height / 2, {
          zoom: 0.8,
          duration: 0,
        });
      })();
      return;
    }
    setNodes(nodes.map((node) => ({ ...node, selected: node.id === targetNodeId })));
    if (!focusNodeId) return;
    requestAnimationFrame(() => {
      if (focusedNodeRef.current !== targetNodeId) return;
      void fitView({ nodes: [target], padding: 0.65, duration: 350 });
    });
  }, [canvasReady, fitView, focusNodeId, setCenter, targetNodeId, isLoading, nodes, setNodes]);

  // Co-play: the agent works while the user watches. An agent write appends BELOW
  // everything already on the canvas, so on a room that is not empty it lands off
  // screen, and `onlyRenderVisibleElements` then keeps it out of the DOM entirely —
  // indistinguishable from never having arrived, which is #307 again for a producer
  // that cannot navigate with a ?focusNodeId=. Fit the WHOLE canvas rather than just
  // the arrival: framing the new nodes alone pushes the user's own work off screen,
  // the same defect pointed the other way.
  // The arrival ids stay set after that first frame. Keying the effect on `nodes`
  // without remembering the batch re-ran fitView on every edit, measurement, and
  // pan-driven mount, which animated the camera back to the graph midpoint.
  // ponytail: React Flow's default minZoom (0.5) caps how far this can pull back, so a
  // canvas wider than ~2 viewports still leaves nodes outside — narrow the frame to the
  // arrival plus what is already in view, or lower minZoom, if that becomes the complaint.
  const { arrivedNodeIds } = realtime;
  useEffect(() => {
    if (targetNodeId || userSteeredCameraRef.current) return;
    const key = arrivalFrameKey(
      framedArrivalRef.current,
      arrivedNodeIds,
      new Set(structuralNodes.map((node) => node.id)),
    );
    if (!key) return;
    const handle = requestAnimationFrame(() => {
      framedArrivalRef.current = key;
      fitView({ ...STUDIO_FIT_VIEW_OPTIONS, duration: 350 });
    });
    return () => cancelAnimationFrame(handle);
  }, [arrivedNodeIds, structuralNodes, fitView, targetNodeId]);

  // When the walkthrough seeds starter nodes, frame them so the tour's node
  // steps always have an on-screen target. Runs once per Flow instance.
  const hasFitTourSeedRef = useRef(false);
  useEffect(() => {
    if (hasFitTourSeedRef.current) return;
    if (!nodes.some((node) => node.data?.isTourSeed === true)) return;
    hasFitTourSeedRef.current = true;
    const handle = requestAnimationFrame(() => {
      fitView({ ...STUDIO_FIT_VIEW_OPTIONS, duration: 0 });
    });
    return () => cancelAnimationFrame(handle);
  }, [nodes, fitView]);

  // The Add palette, open at a screen point; `wire` when a dropped wire opened it.
  const [palette, setPalette] = useState<{
    anchor: { x: number; y: number };
    wire?: PendingWire;
  } | null>(null);
  const openPaletteAt = useCallback((anchor: { x: number; y: number }) => {
    setPalette({ anchor });
  }, []);
  const openWirePalette = useCallback((wire: PendingWire) => {
    setPalette({ anchor: wire.screenPosition, wire });
  }, []);
  const { onConnectStart, onConnectEnd } = useEdgeDropNode(openWirePalette);
  const { show } = useToast();
  const [isLoadWorkflowOpen, setIsLoadWorkflowOpen] = useState(false);
  const [isElementsOpen, setIsElementsOpen] = useState(false);
  const [isStylesOpen, setIsStylesOpen] = useState(false);
  const [isSaveWorkflowOpen, setIsSaveWorkflowOpen] = useState(false);
  // Team chat open/closed lifted here so the composer can reserve the chat panel's
  // footprint and the two overlays never fight for the same bottom-right region.
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [saveSelectionNodes, setSaveSelectionNodes] = useState<StudioNode[]>([]);

  // Captured at open, not read at submit: the context menu closes on select and Base UI
  // clears the selection on its way out, so reading it later saves nothing.
  const openSave = useCallback(() => {
    setSaveSelectionNodes(nodes.filter((node) => node.selected));
    setIsSaveWorkflowOpen(true);
  }, [nodes]);

  // The Composer builds; the user runs. Same execution path as the toolbar's Run
  // Flow — the composed workflow is an ordinary canvas, with nothing special about it.
  const { start: runFlow } = useCanvasRun();
  const selectedNodeIds = useMemo(
    () => nodes.filter((node) => node.selected).map((node) => node.id),
    [nodes],
  );
  const handleComposerRun = useCallback(() => {
    void runFlow();
  }, [runFlow]);

  // Applies full brand-book enforcement to every selected generation node at once,
  // so the user can brand-enforce a whole flow in one action. Reference/text nodes
  // are ignored (they carry no generation prompt).
  const enforceBrandBookOnSelection = useCallback(() => {
    const targets = nodes.filter(
      (node) =>
        node.selected &&
        (node.type === 'nanoGen' ||
          node.type === 'videoGen' ||
          node.type === 'veoDirector' ||
          node.type === 'veoFast'),
    );
    if (targets.length === 0) {
      show({
        title: translateUi('no_generation_nodes_selected_09af20c4'),
        description: translateUi('select_image_or_video_generation_no_df4dd9e5'),
        variant: 'error',
      });
      return;
    }
    targets.forEach((node) => {
      updateNodeData(node.id, { brandBookPieces: FULL_BRAND_BOOK_PIECES });
    });
    triggerSave();
    show({
      title: translateUi('brand_book_enforced_c30d991e'),
      description: translateUi('value0_node_value1_will_follow_the__46e7ff79', {
        count: Number(targets.length),
      }),
      variant: 'success',
    });
  }, [nodes, show, triggerSave, updateNodeData, translateUi]);

  // Places unfurled media as unattached reference nodes, laid out in a row centred on
  // the palette's point. Nodes have no edges, so they are inert references until the
  // user wires them into a generator.
  const placeImportedReferenceNodes = useCallback(
    (
      items: ReferenceMediaItem[],
      at: { x: number; y: number },
      { inline = true }: { inline?: boolean } = {},
    ) => {
      if (items.length === 0) return;
      takeSnapshot();
      const positions = layoutInRow(items.length, screenToFlowPosition(at));
      const built = buildReferenceNodes(items, positions, () => uuidv4());
      const newNodes = built.map(
        (node) =>
          ({
            id: node.id,
            type: node.type,
            position: node.position,
            data: node.data as StudioNode['data'],
            style: node.style,
          }) as StudioNode,
      );
      setNodes(nodes.concat(newNodes));
      triggerSave();

      // Instagram CDN urls EXPIRE, so those references are inlined to base64 in
      // the background. Sources whose urls are durable and public opt out with
      // `inline: false` and stay hotlinked — which the wire already supports
      // (a node holding an http url ships as `reference_images[].image_url`, and
      // the Backend fetches it at generation time).
      if (inline) {
        void inlineReferenceImageNodes(built, {
          inline: inlineRemoteImage,
          updateNodeData,
        });
      }
    },
    [nodes, screenToFlowPosition, setNodes, takeSnapshot, triggerSave, updateNodeData],
  );

  // Unsplash photos stay hotlinked rather than inlined: their urls are durable
  // and public, and the licence requires the CDN url to be the one displayed.
  // Selecting a photo is also the moment Unsplash must be told about — that ping
  // credits the photographer, so it fires here and is deliberately not awaited.
  const placeUnsplashPhoto = useCallback(
    (photo: UnsplashPhoto, at: { x: number; y: number }) => {
      if (brandProfileId) {
        void trackUnsplashDownload({
          brandId: brandProfileId,
          downloadLocation: photo.downloadLocation,
        });
      }
      placeImportedReferenceNodes(
        [
          {
            kind: 'image',
            url: photo.url,
            width: photo.width,
            height: photo.height,
            ...(photo.alt ? { alt: photo.alt } : {}),
            attribution: {
              provider: 'unsplash',
              photographerName: photo.photographerName,
              photographerUrl: photo.photographerUrl,
              sourceUrl: photo.unsplashUrl,
            },
          },
        ],
        at,
        { inline: false },
      );
    },
    [brandProfileId, placeImportedReferenceNodes],
  );

  const handleMouseMove = useCallback(
    (event: React.MouseEvent) => {
      lastMousePositionRef.current = { x: event.clientX, y: event.clientY };
      if (!reactFlowWrapper.current) return;
      const { x, y } = screenToFlowPosition({ x: event.clientX, y: event.clientY });
      updateCursor(x, y);
    },
    [screenToFlowPosition, updateCursor],
  );

  const { placeDrop, onDragOver, onDrop, onNodeDragStart, onNodeDragStop } = useCanvasDnD();
  const applyWorkflow = useApplyWorkflow();

  // A palette node row becomes the same node the agent write path and every other add
  // creates, at the palette's point; after a wire drop it is wired to that wire.
  const addNodeFromPalette = useCallback(
    (row: AddNodeRow) => {
      if (!palette) return;
      takeSnapshot();
      const node = paletteNode(row, uuidv4());
      const placed = { ...node, position: screenToFlowPosition(palette.anchor) } as StudioNode;
      setNodes(nodes.concat(placed));
      const edge = palette.wire
        ? wireEdgeFor(palette.wire, placed, nodes, edges, defaultEdgeType)
        : null;
      if (edge) setEdges(edges.concat(edge));
      triggerSave();
    },
    [
      palette,
      nodes,
      edges,
      defaultEdgeType,
      screenToFlowPosition,
      setNodes,
      setEdges,
      takeSnapshot,
      triggerSave,
    ],
  );

  // Judged once per wire against the graph as it was when the wire landed: re-judging on
  // every remote write would reshuffle the list under the pointer.
  const paletteWire = palette?.wire;
  // biome-ignore lint/correctness/useExhaustiveDependencies: the graph is read at open time on purpose (above)
  const wireFilter = useMemo<AddPaletteProps['wire']>(() => {
    if (!paletteWire) return undefined;
    return {
      compatibleOnly: paletteWire.compatibleOnly,
      accepts: (row) =>
        wireEdgeFor(paletteWire, paletteNode(row, '__candidate__'), nodes, edges) !== null,
    };
  }, [paletteWire]);

  const applyTemplate = useCallback(
    (item: AddPaletteTemplate, { collapsed }: { collapsed: boolean }) => {
      if (!palette) return;
      const position = screenToFlowPosition(palette.anchor);
      if (item.kind === 'technique') {
        void applyWorkflow(item.technique.workflow, techniqueApplyOptions(position, collapsed));
        return;
      }
      if (item.kind === 'workflow') {
        void applyWorkflow(item.workflow, { position });
        return;
      }
      // A pipeline lands as ONE pinned node, never as its sub-graph; a curated one is adopted
      // into the brand's pipelines first.
      void pipelineTemplatePin(item, brandProfileId)
        .then((pin) => {
          if (!pin) throw new Error('Not a published pipeline');
          const store = useStudioStore.getState();
          store.takeSnapshot();
          store.setNodes(store.nodes.concat(pipelineNodeFor(pin, uuidv4(), position)));
          store.triggerSave();
        })
        .catch(() => show({ title: translateUi('pipelineTemplateFailed'), variant: 'error' }));
    },
    [applyWorkflow, brandProfileId, palette, screenToFlowPosition, show, translateUi],
  );

  // An Element or Library asset picked in the palette is placed exactly as if it had
  // been dragged to the palette's point — the drop path also wires it to a generator there.
  const placeTransfer = useCallback(
    (mime: string, payload: string) => {
      if (!palette) return;
      void placeDrop({ getData: (type) => (type === mime ? payload : '') }, palette.anchor);
    },
    [palette, placeDrop],
  );
  const placeElement = useCallback(
    (element: ElementRecord) =>
      placeTransfer(
        ELEMENT_DRAG_TYPE,
        buildElementDragPayload({
          elementId: element.id,
          name: element.name,
          category: element.category,
        }),
      ),
    [placeTransfer],
  );
  const placeAsset = useCallback(
    (asset: MediaAsset) =>
      placeTransfer(STUDIO_ASSET_DROP_MIME, JSON.stringify(buildStudioAssetDropPayload(asset))),
    [placeTransfer],
  );

  const [contextNodeId, setContextNodeId] = useState<string | null>(null);
  const handleCanvasContextMenu = useCallback((event: MouseEvent | React.MouseEvent) => {
    contextMenuAnchorRef.current = { x: event.clientX, y: event.clientY };
    setContextNodeId(null);
  }, []);
  // A node without a menu of its own bubbles its right-click to the canvas menu.
  const handleNodeContextMenu = useCallback((event: React.MouseEvent, node: { id: string }) => {
    contextMenuAnchorRef.current = { x: event.clientX, y: event.clientY };
    setContextNodeId(node.id);
  }, []);

  const openPaletteAtPointer = useCallback(() => {
    openPaletteAt(lastMousePositionRef.current);
  }, [openPaletteAt]);

  const handleDoubleClick = useCallback(
    (event: React.MouseEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest('.react-flow__pane')) return;
      openPaletteAt({ x: event.clientX, y: event.clientY });
    },
    [openPaletteAt],
  );

  const clearCanvas = useCallback(() => {
    takeSnapshot();
    setNodes([]);
    setEdges([]);
    triggerSave();
  }, [setEdges, setNodes, takeSnapshot, triggerSave]);

  usePlannerSeedHydration({ organicPlannerSeed, activeRoomId, isLoading });

  useCanvasKeyboardShortcuts(openPaletteAtPointer);

  const readyNodeIds = useMemo(
    () => computeReadyNodeIds(structuralNodes, edges),
    [edges, structuralNodes],
  );

  const styledEdges = useMemo(
    () => computeStyledEdges(edges, structuralNodes, readyNodeIds),
    [edges, structuralNodes, readyNodeIds],
  );

  const isValidConnectionCallback = useCallback(
    (connection: ReactFlowConnection | Edge) => {
      return isValidConnection(connection, edges, structuralNodes);
    },
    [edges, structuralNodes],
  );

  // Collapsed-technique fold: a pure display derivation between the store and the
  // canvas. With nothing collapsed it returns the inputs by reference and every
  // handler unwrapped, so an unfolded canvas is bit-for-bit unchanged.
  const folded = useFoldedGraph(nodes, styledEdges, {
    onNodesChange,
    onConnect,
    isValidConnection: isValidConnectionCallback,
  });
  const validationIssues = useMemo(
    () => validateWorkflowGraph({ nodes: structuralNodes, edges }).issues,
    [edges, structuralNodes],
  );

  // xyflow only fires onReconnect when the dragged endpoint lands on a handle. Dropping it
  // on empty canvas fires nothing at all, so without the pair below the edge silently snaps
  // back: the user watches the image detach and reattach, and the publisher keeps counting
  // it as connected because state.edges never changed.
  const reconnectLandedOnHandle = useRef(false);

  const onReconnectStart = useCallback(() => {
    reconnectLandedOnHandle.current = false;
  }, []);

  const onReconnect = useCallback(
    (oldEdge: Edge, connection: ReactFlowConnection) => {
      // Set before validating: an incompatible handle is still a drop on a handle, and that
      // must keep the edge — we warn instead — rather than fall through to deletion.
      reconnectLandedOnHandle.current = true;
      const normalized = connection as ReactFlowConnection;
      const remainingEdges = edges.filter((edge) => edge.id !== oldEdge.id);
      if (!isValidConnection(normalized, remainingEdges, nodes)) {
        show({
          title: translateUi('that_connection_does_not_fit_84445a7c'),
          description: translateUi('choose_a_compatible_port_with_avail_35a42cb4'),
          variant: 'error',
        });
        return;
      }
      takeSnapshot();
      setEdges(reconnectEdge(oldEdge, normalized, edges));
      triggerSave();
    },
    [edges, nodes, setEdges, show, takeSnapshot, triggerSave, translateUi],
  );

  const onReconnectEnd = useCallback(
    (_event: MouseEvent | TouchEvent, oldEdge: Edge) => {
      if (reconnectLandedOnHandle.current) return;
      takeSnapshot();
      setEdges(edges.filter((edge) => edge.id !== oldEdge.id));
      triggerSave();
    },
    [edges, setEdges, takeSnapshot, triggerSave],
  );

  if (isLoading) {
    return <CanvasMediaLoader />;
  }

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: canvas wrapper tracks cursor position for real-time collaboration; no semantic role applies
    <div
      className="relative h-full min-h-0 w-full"
      ref={reactFlowWrapper}
      onMouseMove={handleMouseMove}
      onDoubleClick={handleDoubleClick}
    >
      {/* A modal editor portals to document.body but stays inside the REACT tree under
          the trigger, so its right-clicks bubble into ContextMenuTrigger's onContextMenu
          and open the canvas menu over the dialog. Base UI's trigger has no disabled prop
          of its own — it reads the menu ROOT's `disabled` off the store and bails before
          opening — so the stand-down belongs here, on the root, mirroring deleteKeyCode. */}
      <ContextMenu disabled={keyboardScope === 'modal'}>
        <ContextMenuTrigger className="block h-full w-full">
          <Canvas
            onInit={() => setCanvasReady(true)}
            // React Flow mounts every node in the graph unless told otherwise, so a
            // 300-node canvas rendered 300 nodes to show the ~20 that fit on screen —
            // and pulled 440 MB of full-resolution media to do it. Culling to the
            // viewport is the difference between work that is seen and work that is not.
            // Off-screen nodes unmount, which is why useDebouncedSave flushes on unmount.
            onlyRenderVisibleElements
            onMoveStart={onMoveStart}
            nodes={folded.nodes}
            edges={folded.edges}
            onNodesChange={folded.onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={folded.onConnect}
            onReconnect={onReconnect}
            onReconnectStart={onReconnectStart}
            onReconnectEnd={onReconnectEnd}
            edgesReconnectable
            nodeTypes={CANVAS_NODE_TYPES_WITH_FOLD}
            edgeTypes={edgeTypes}
            onDragOver={onDragOver}
            onDrop={onDrop}
            onNodeDragStart={onNodeDragStart}
            onNodeDragStop={onNodeDragStop}
            onConnectStart={onConnectStart}
            onConnectEnd={onConnectEnd}
            isValidConnection={folded.isValidConnection}
            connectionLineComponent={ConnectionLine}
            // Default 20px is tight against our 12-16px handles, especially on
            // video-generator nodes stacking up to 6 target handles closely.
            connectionRadius={24}
            // While a modal editor owns the keyboard, disable React Flow's own
            // Backspace/Delete node-deletion. Spread conditionally: passing
            // deleteKeyCode={undefined} would still override the Canvas default
            // (["Backspace","Delete"]) since Canvas spreads props after it, so
            // only inject the prop in the modal case. null = no delete key.
            {...(keyboardScope === 'modal' ? { deleteKeyCode: null } : {})}
            panOnDrag={interactionMode === 'pan'}
            panOnScroll
            selectionOnDrag={interactionMode === 'select'}
            selectionMode={SelectionMode.Partial}
            className="studio-canvas"
            onPaneContextMenu={handleCanvasContextMenu}
            onNodeContextMenu={handleNodeContextMenu}
            defaultEdgeOptions={{
              type: 'dataType',
              animated: false,
              className: 'studio-edge',
            }}
          >
            <Panel
              position="top-left"
              className="flex items-center gap-2 bg-background/95 p-1 backdrop-blur"
            >
              <InteractionModeToggle />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsStylesOpen((open) => !open)}
                aria-label={translateUi('browse_styles_83e5ad00')}
              >
                <Palette className="mr-2 h-4 w-4" /> {translateUi('styles_3626e7fd')}
              </Button>
            </Panel>

            {isStylesOpen && (
              <CanvasFloatingPanel
                title={translateUi('styles_3626e7fd')}
                icon={<Palette className="size-4" aria-hidden />}
                onClose={() => setIsStylesOpen(false)}
                className="h-[560px] w-[360px]"
              >
                <StylesShelfLazy brandId={brandProfileId || ''} className="p-3" />
              </CanvasFloatingPanel>
            )}

            <CanvasValidationPanel
              issues={validationIssues}
              onFocusIssue={(nodeId) => {
                setNodes(nodes.map((node) => ({ ...node, selected: node.id === nodeId })));
                void fitView({ nodes: [{ id: nodeId }], duration: 250, padding: 0.5 });
              }}
            />

            <NodeInspectorPanel onEnforceBrandBook={enforceBrandBookOnSelection} />

            <Controls fitViewOptions={STUDIO_FIT_VIEW_OPTIONS} />
            {/* Same corner as Controls; the left margin clears the control bar so they sit side by side. */}
            <MiniMap position="bottom-left" className="!ml-14 !border !bg-background/95" />

            <AgentPresenceLayer brandProfileId={brandProfileId} roomId={activeRoomId} />

            {Object.entries(remoteCursors).map(([userId, cursor]) => (
              <Cursor
                key={userId}
                x={cursor.x}
                y={cursor.y}
                color={cursor.color}
                name={cursor.name}
              />
            ))}

            <Panel
              position="bottom-right"
              className="mb-4 mr-4 border-none bg-transparent p-0 shadow-none"
            >
              <AIStudioChat
                brandProfileId={brandProfileId || ''}
                roomId={activeRoomId}
                onOpenChange={setIsChatOpen}
              />
            </Panel>

            <CanvasShortcutsPanel />
          </Canvas>
        </ContextMenuTrigger>

        <CanvasContextMenuContent
          openAddPalette={() => {
            if (contextMenuAnchorRef.current) openPaletteAt(contextMenuAnchorRef.current);
          }}
          openLoadWorkflow={() => setIsLoadWorkflowOpen(true)}
          openSave={openSave}
          enforceBrandBookOnSelection={enforceBrandBookOnSelection}
          clearCanvas={clearCanvas}
          hasSelection={nodes.some((node) => node.selected)}
          contextNodeId={contextNodeId}
          interactionMode={interactionMode}
          setInteractionMode={setInteractionMode}
          zoomIn={zoomIn}
          zoomOut={zoomOut}
          fitView={fitView}
        />
      </ContextMenu>
      {/* Overlaid on the canvas rather than mounted as a React Flow Panel: the hero
          state centres itself on an empty canvas, which the Panel grid cannot express. */}
      <CanvasComposer
        brandProfileId={brandProfileId}
        roomId={activeRoomId}
        isCanvasEmpty={nodes.length === 0}
        selectedNodeIds={selectedNodeIds}
        chatOpen={isChatOpen}
        onRun={handleComposerRun}
      />
      {palette ? (
        <CanvasAddPalette
          anchor={palette.anchor}
          brandProfileId={brandProfileId}
          wire={wireFilter}
          onClose={() => setPalette(null)}
          onAddNode={addNodeFromPalette}
          onPlaceElement={placeElement}
          onManageElements={() => setIsElementsOpen(true)}
          onApplyTemplate={applyTemplate}
          onPlaceAsset={placeAsset}
          onPlaceUnsplash={(photo) => placeUnsplashPhoto(photo, palette.anchor)}
          onPlaceInstagram={(items: UnfurlMediaItem[]) =>
            placeImportedReferenceNodes(items, palette.anchor)
          }
        />
      ) : null}
      <ElementsPanel
        open={isElementsOpen}
        onOpenChange={setIsElementsOpen}
        brandId={brandProfileId}
      />
      <LoadWorkflowDialog
        brandProfileId={brandProfileId}
        open={isLoadWorkflowOpen}
        onOpenChange={setIsLoadWorkflowOpen}
        showTrigger={false}
      />
      <SaveWorkflowDialog
        open={isSaveWorkflowOpen}
        onOpenChange={setIsSaveWorkflowOpen}
        showTrigger={false}
        brandProfileId={brandProfileId}
        roomId={activeRoomId}
        selection={saveSelectionNodes}
      />
      <PublishPipelinePanel brandProfileId={brandProfileId} roomId={activeRoomId} />
    </div>
  );
}

/** The node a palette row creates. The legacy Veo aliases are born as `videoGen`. */
function paletteNode(row: AddNodeRow, id: string) {
  const type: StudioCanvasNodeType =
    row.type === 'veoDirector' || row.type === 'veoFast' ? 'videoGen' : row.type;
  const { data, style } = createNodeConfig(
    type,
    row.model ? { model: row.model } : row.actionId ? { actionId: row.actionId } : undefined,
  );
  return { id, type, data, style, position: { x: 0, y: 0 } };
}

/**
 * The palette's lists, fetched only while it is open: a canvas nobody adds to never pays
 * for the brand's Elements, workflows or techniques.
 */
function CanvasAddPalette(props: Omit<AddPaletteProps, 'elements' | 'templates'>) {
  const { brandProfileId } = props;
  const elements = useElements(brandProfileId);
  const techniques = useTechniques(brandProfileId);
  const workflows = useQuery({
    queryKey: ['add-palette-workflows', brandProfileId],
    queryFn: () => listAiStudioWorkflowsAction(brandProfileId as string),
    enabled: Boolean(brandProfileId),
  });
  const curated = useQuery({
    queryKey: ['add-palette-curated-pipelines', brandProfileId],
    queryFn: () => listCuratedPipelineTemplates(brandProfileId as string),
    enabled: Boolean(brandProfileId),
  });
  const templates = useMemo(() => {
    // A published pipeline leaves the saved list (see partitionSavedWorkflows); a technique
    // is already listed through useTechniques with its ports.
    const { saved, pipelines } = partitionSavedWorkflows(workflows.data ?? []);
    const items: AddPaletteTemplate[] = [
      ...techniques.items.map((technique) => ({ kind: 'technique' as const, technique })),
      ...saved
        .filter((workflow) => !isTechnique(workflow))
        .map((workflow) => ({ kind: 'workflow' as const, workflow })),
      ...pipelines.map((workflow) => ({ kind: 'pipeline' as const, workflow })),
      ...(curated.data ?? []).map((template) => ({ kind: 'curated' as const, template })),
    ];
    return {
      items,
      isLoading: techniques.isLoading || workflows.isLoading || curated.isLoading,
    };
  }, [techniques, workflows.data, workflows.isLoading, curated.data, curated.isLoading]);

  return (
    <AddPalette
      {...props}
      elements={{ items: elements.elements, isLoading: elements.isLoading }}
      templates={templates}
    />
  );
}

interface StudioCanvasProps {
  embedded?: boolean;
  brandProfileId?: string;
  initialRoomId?: string;
  focusNodeId?: string;
  organicPlannerSeed?: PlannerAiStudioHandoff | null;
}

export function StudioCanvas({
  embedded = false,
  brandProfileId,
  initialRoomId,
  focusNodeId,
  organicPlannerSeed,
}: StudioCanvasProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const currentSearch = searchParams.toString();
  const { rooms, isLoading: roomsLoading } = useCanvasRooms(brandProfileId || '');
  // A room id only means something paired with the brand it was picked for. An in-app brand
  // switch is a soft refresh, so this component stays mounted and a room held on its own is
  // still the PREVIOUS brand's on the render the new brand arrives — which realtime, its
  // canvas_active_view heartbeat and the run-request hooks would all read as a real pair,
  // before any effect gets a chance to correct it. Stamping the brand onto the selection and
  // deriving the room during render makes that pair unrepresentable, while the
  // server-resolved initialRoomId still connects on first paint.
  const [roomSelection, setRoomSelection] = useState<{
    brandProfileId?: string;
    roomId?: string;
  }>(() => ({ brandProfileId, roomId: initialRoomId }));
  const activeRoomId =
    roomSelection.brandProfileId === brandProfileId ? roomSelection.roomId : undefined;
  const selectRoom = useCallback(
    (roomId: string | undefined) => {
      if (roomId !== activeRoomId) {
        useStudioStore.getState().resetForRoomSwitch();
      }
      setRoomSelection({ brandProfileId, roomId });
      router.replace(canvasRoomHref(currentSearch, roomId), { scroll: false });
    },
    [activeRoomId, brandProfileId, currentSearch, router],
  );
  const plannerApply = useApplyBackToPlanner({ brandProfileId, organicPlannerSeed, focusNodeId });

  // The room itself is fenced above; this drops the previous brand's graph and its room
  // param. resetForBrandSwitch takes the new brand because child effects run before parent
  // ones — Flow's setBrandId has already run by the time this does, and an arg-less reset
  // would wipe it back to undefined.
  const previousBrandRef = useRef(brandProfileId);
  useEffect(() => {
    if (previousBrandRef.current === brandProfileId) return;
    previousBrandRef.current = brandProfileId;
    useStudioStore.getState().resetForBrandSwitch(brandProfileId);
    router.replace(canvasRoomHref(currentSearch, undefined), { scroll: false });
  }, [brandProfileId, currentSearch, router]);

  // useCanvasRooms keeps the previous brand's rows until its refetch lands, so fall back to
  // the first room OF THIS BRAND rather than the first row in the array.
  useEffect(() => {
    if (activeRoomId) return;
    const firstBrandRoom = rooms.find((room) => room.brand_profile_id === brandProfileId);
    if (firstBrandRoom) {
      selectRoom(firstBrandRoom.id);
    }
  }, [activeRoomId, brandProfileId, rooms, selectRoom]);

  const realtime = useCanvasRealtime(brandProfileId || '', activeRoomId);
  const canvasRuntime = useMemo(
    () =>
      brandProfileId && activeRoomId
        ? {
            brandProfileId,
            roomId: activeRoomId,
            flushSave: realtime.saveCanvasToDatabase,
          }
        : null,
    [activeRoomId, brandProfileId, realtime.saveCanvasToDatabase],
  );
  return (
    <ReactFlowProvider>
      <div className="flex h-full min-h-0 w-full flex-col bg-background">
        {!embedded && (
          <StudioCanvasHeader
            brandProfileId={brandProfileId}
            activeRoomId={activeRoomId}
            onRoomChange={selectRoom}
            roomsLoading={roomsLoading}
            realtime={realtime}
            apply={plannerApply}
          />
        )}

        <main className="relative flex-1 min-h-0 overflow-hidden bg-slate-50 dark:bg-slate-950">
          <CanvasRuntimeProvider value={canvasRuntime}>
            <LibraryContextSync />
            <Flow
              brandProfileId={brandProfileId}
              realtime={realtime}
              activeRoomId={activeRoomId}
              focusNodeId={focusNodeId}
              organicPlannerSeed={organicPlannerSeed}
            />
          </CanvasRuntimeProvider>
        </main>
      </div>
    </ReactFlowProvider>
  );
}
