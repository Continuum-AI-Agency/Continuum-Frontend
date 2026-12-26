import {
  type ConnectionLineComponent,
  type Edge,
  MiniMap,
  type OnConnectEnd,
  type OnMoveEnd,
  type Connection as ReactFlowConnection,
  type ReactFlowProps,
  ReactFlowProvider,
  reconnectEdge,
  SelectionMode,
  useReactFlow,
} from '@xyflow/react';
import dynamic from 'next/dynamic';
import { useTranslations as useUiTranslations } from 'next-intl';
import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useHasLive } from '@/components/navigation/LiveNavProvider';
import { useRouter } from '@/i18n/navigation';
import { readStudioBookmark, rememberStudio } from '@/lib/ai-studio/workspaceSwitch';
import { LiveAdHandoff } from './LiveAdHandoff';
import '@xyflow/react/dist/style.css';
import {
  type ElementRecord,
  getAllowedSourceHandles,
  type MediaAsset,
  type UnfurlMediaItem,
  type UnsplashPhoto,
  validateWorkflowGraph,
} from '@continuum/contracts';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import { v4 as uuidv4 } from 'uuid';
import { useShallow } from 'zustand/react/shallow';
import { Canvas } from '@/components/ai-elements/canvas';
import { Panel } from '@/components/ai-elements/panel';
import { CanvasMediaLoader } from '@/components/ai-studio/CanvasMediaLoader';
import { AIStudioChat } from '@/components/ai-studio/chat/AIStudioChat';
import { CanvasComposer } from '@/components/ai-studio/composer/CanvasComposer';
import { ElementsPanel } from '@/components/ai-studio/elements/ElementsPanel';
import { useCanvasRealtime } from '@/components/ai-studio/hooks/useCanvasRealtime';
import { useCanvasRooms } from '@/components/ai-studio/hooks/useCanvasRooms';
import { useCanvasRunRequests } from '@/components/ai-studio/hooks/useCanvasRunRequests';
import { Palette } from '@/components/icons';
import { CreativeCanvasPreview } from '@/components/organic/CreativeCanvasPreview';
import { useCreativeWorkspace } from '@/components/organic/CreativeWorkspaceContext';
import { resultMediaRefs } from '@/components/organic/proposals/proposalModel';
import { Cursor } from '@/components/realtime/cursor';
import { StylesShelfLazy } from '@/components/styles/StylesShelfLazy';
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
import { useSelectionWires } from '../hooks/useSelectionWires';
import { useStructuralNodes } from '../hooks/useStructuralNodes';
import { useTimelineRenderContinuations } from '../hooks/useTimelineRenderContinuations';
import { LibraryContextSync } from '../library/LibraryContextSync';
import { pipelineNodeFor } from '../nodes/pipeline/pipelineNodes';
import {
  listCuratedPipelineTemplates,
  pipelineTemplatePin,
} from '../nodes/pipeline/pipelineTemplates.client';
import {
  CanvasVideoEditorProvider,
  useCanvasEditorPane,
} from '../nodes/timeline/CanvasVideoEditor';
import { nodesBeforeDrag, useStudioStore } from '../stores/useStudioStore';
import type { StudioNode } from '../types';
import { FULL_BRAND_BOOK_PIECES } from '../utils/brandEnforcement';
import { buildReferenceNodes, type ReferenceMediaItem } from '../utils/buildReferenceNodes';
import { createNodeConfig } from '../utils/createNodeConfig';
import { computeReadyNodeIds, computeStyledEdges } from '../utils/edgeStyling';
import { STUDIO_FIT_VIEW_OPTIONS } from '../utils/fitViewOptions';
import { isRectInView } from '../utils/isRectInView';
import { arrivalFrameKey } from '../utils/frameArrival';
import { frameSample } from '../utils/frameSample';
import { inlineReferenceImageNodes } from '../utils/inlineReferenceImageNodes';
import { layoutInRow } from '../utils/layoutImportedNodes';
import { seedFocusNodeId } from '../utils/seedStarterFlow';
import {
  createWireCheck,
  shouldDetachWire,
  wireMessage,
  wireRadius,
} from '../utils/wireValidation';
import { partitionSavedWorkflows } from '../utils/workflowList';
import { AddPalette, type AddPaletteProps, type AddPaletteTemplate } from './AddPalette';
import type { AddNodeRow, StudioCanvasNodeType } from './addNodeCatalog';
import { AgentPresenceLayer } from './agent/AgentPresenceLayer';
import { CanvasContextMenuContent } from './CanvasContextMenuContent';
import { CanvasFloatingPanel } from './CanvasFloatingPanel';
import { CanvasShortcutsPanel } from './CanvasShortcutsPanel';
import { CanvasTools } from './CanvasTools';
import { CanvasValidationPanel } from './CanvasValidationPanel';
import { edgeTypes } from './canvasNodeTypes';
import { LoadWorkflowDialog } from './LoadWorkflowDialog';
import { NodeInspectorPanel } from './NodeInspectorPanel';
import { PublishPipelinePanel } from './publish/PublishPipelinePanel';
import { SaveWorkflowDialog } from './SaveWorkflowDialog';
import { StudioCanvasHeader } from './StudioCanvasHeader';
import { StudioConnectionLine } from './StudioConnectionLine';
import { StudioViewportControls } from './StudioViewportControls';

const ReviewDialog = dynamic(() => import('../review/ReviewDialog').then((m) => m.ReviewDialog));
const CustomActionDialog = dynamic(() =>
  import('./CustomActionDialog').then((m) => m.CustomActionDialog),
);
const ZOOM_KEYS = ['Control', 'Meta'];
const CANVAS_GRID = { gap: 32, size: 1.5 };
const DEFAULT_EDGE_OPTIONS = { type: 'dataType', animated: false, className: 'studio-edge' };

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
  const stationaryNodes = nodesBeforeDrag(nodes);
  const structuralNodes = useStructuralNodes(stationaryNodes);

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

  const { screenToFlowPosition, fitView, getViewport, setCenter, zoomIn, zoomOut, setViewport } =
    useReactFlow();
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
  const { show } = useToast();
  const params = useSearchParams();
  const resume = params?.get('resume') === '1';
  const [review, setReview] = useState<{ ids: string[]; versions?: string[] } | null>(null);
  const [customActionOpen, setCustomActionOpen] = useState(false);
  const reviewSelection = useCallback((ids: string[]) => setReview({ ids }), []);
  const openReview = useCallback(
    () =>
      reviewSelection(
        useStudioStore
          .getState()
          .nodes.filter((n) => n.selected)
          .map((n) => n.id),
      ),
    [reviewSelection],
  );
  const openActionBuilder = useCallback(() => setCustomActionOpen(true), []);
  const openedSelection = useRef<string | null>(null);
  useEffect(() => {
    setReview(null);
    setCustomActionOpen(false);
    openedSelection.current = null;
  }, [activeRoomId, brandProfileId]);
  const modalOpen = Boolean(review || customActionOpen);
  useEffect(() => {
    if (!modalOpen) return;
    const { setKeyboardScope } = useStudioStore.getState();
    setKeyboardScope('modal');
    return () => setKeyboardScope('canvas');
  }, [modalOpen]);
  useEffect(() => {
    if (
      !canvasReady ||
      isLoading ||
      !activeRoomId ||
      params?.get('roomId') !== activeRoomId ||
      !params.has('studioSelection') ||
      !nodes.length
    )
      return;
    const key = params.toString();
    if (openedSelection.current === key) return;
    const requested = new Set(params.getAll('studioSelection'));
    const targets = nodes.filter((n) => requested.has(n.id));
    openedSelection.current = key;
    if (!targets.length) {
      show({ title: translateUi('reviewMissing'), variant: 'error' });
      return;
    }
    userSteeredCameraRef.current = true;
    setNodes(
      nodes.map((n) =>
        Boolean(n.selected) === requested.has(n.id) ? n : { ...n, selected: requested.has(n.id) },
      ),
    );
    void fitView({ nodes: targets, padding: 0.25 });
    const versions = params.getAll('reviewVersion');
    if (versions.length) setReview({ ids: targets.map((n) => n.id), versions });
  }, [activeRoomId, params, canvasReady, isLoading, nodes, setNodes, fitView, show, translateUi]);
  const bookmark = useMemo(() => {
    if (!resume || targetNodeId || !brandProfileId) return;
    const saved = readStudioBookmark(brandProfileId);
    return saved?.roomId === activeRoomId ? saved : undefined;
  }, [resume, targetNodeId, brandProfileId, activeRoomId]);
  const restored = useRef(false);
  useEffect(() => {
    if (!bookmark || restored.current || !canvasReady || isLoading || !nodes.length) return;
    const saved = bookmark;
    restored.current = true;
    userSteeredCameraRef.current = true;
    const ids = new Set(saved.nodeIds);
    setNodes(
      nodes.map((n) =>
        Boolean(n.selected) === ids.has(n.id) ? n : { ...n, selected: ids.has(n.id) },
      ),
    );
    void setViewport(saved.viewport);
  }, [bookmark, canvasReady, isLoading, nodes, setNodes, setViewport]);

  useEffect(() => {
    if (!targetNodeId || isLoading || !canvasReady) return;
    if (focusedNodeRef.current === targetNodeId) return;
    const target = nodes.find((node) => node.id === targetNodeId);
    if (!target) return;
    focusedNodeRef.current = targetNodeId;
    if (target.type === 'string' || !focusNodeId) {
      // React Flow's initial whole-room fit can finish after this effect. Wait
      // for that camera move, then center the off-screen, unmeasured node. That fit
      // stops at the minimum zoom, so on a busy canvas it leaves the seed outside.
      const width = typeof target.style?.width === 'number' ? target.style.width : 420;
      const height = typeof target.style?.height === 'number' ? target.style.height : 240;
      setNodes(nodes.map((node) => ({ ...node, selected: node.id === targetNodeId })));
      void (async () => {
        await fitView({ ...STUDIO_FIT_VIEW_OPTIONS, duration: 0 });
        if (focusedNodeRef.current !== targetNodeId) return;
        const pane = reactFlowWrapper.current?.getBoundingClientRect();
        const rect = { ...target.position, width, height };
        // Already framed next to the user's own work: a closer look would push that out.
        if (target.type !== 'string' && pane && isRectInView(rect, getViewport(), pane)) return;
        await setCenter(target.position.x + width / 2, target.position.y + height / 2, {
          zoom: 0.8,
          duration: 0,
        });
      })();
      return;
    }
    setNodes(nodes.map((node) => ({ ...node, selected: node.id === targetNodeId })));
    requestAnimationFrame(() => {
      if (focusedNodeRef.current !== targetNodeId) return;
      void fitView({ nodes: [target], padding: 0.65, duration: 300 });
    });
  }, [canvasReady, fitView, focusNodeId, getViewport, setCenter, targetNodeId, isLoading, nodes, setNodes]);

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
      fitView({ ...STUDIO_FIT_VIEW_OPTIONS, duration: 300 });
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
    initialSection?: AddPaletteProps['initialSection'];
    initialFilter?: AddPaletteProps['initialFilter'];
  } | null>(null);
  const openPaletteAt = useCallback((anchor: { x: number; y: number }) => {
    setPalette({ anchor });
  }, []);
  const openWirePalette = useCallback((wire: PendingWire) => {
    setPalette({ anchor: wire.screenPosition, wire });
  }, []);
  const { onConnectStart, onConnectEnd: finishWireDrop } = useEdgeDropNode(openWirePalette);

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
  const selectedNodes = useMemo(
    () => stationaryNodes.filter((node) => node.selected),
    [stationaryNodes],
  );
  const creative = useCreativeWorkspace();
  // Never open Review with an empty selection: it would silently include the entire room.
  const reviewRequest = creative?.target?.review;
  const reviewedProposal = creative?.proposal;
  const finishReviewRequest = creative?.finishReviewRequest;
  useEffect(() => {
    if (
      !reviewRequest ||
      !reviewedProposal ||
      !canvasReady ||
      isLoading ||
      reviewedProposal.roomId !== activeRoomId
    )
      return;
    finishReviewRequest?.(reviewRequest);
    const ids = resultMediaRefs(reviewedProposal)
      .map((ref) => reviewedProposal.refToId[ref])
      .filter((id): id is string => !!id && nodes.some((n) => n.id === id));
    if (!ids.length) {
      show({ title: translateUi('reviewMissing'), variant: 'error' });
      return;
    }
    reviewSelection(ids);
  }, [
    reviewRequest,
    reviewedProposal,
    activeRoomId,
    canvasReady,
    isLoading,
    nodes,
    reviewSelection,
    finishReviewRequest,
    show,
    translateUi,
  ]);
  const reportSelection = creative?.selection;
  const editingNodeId = useCanvasEditorPane();
  const selectedNodeIds = useMemo(() => selectedNodes.map((node) => node.id), [selectedNodes]);
  useEffect(() => {
    reportSelection?.(editingNodeId ? [editingNodeId] : selectedNodeIds);
  }, [editingNodeId, reportSelection, selectedNodeIds]);
  const source = selectedNodes.length === 1 ? selectedNodes[0] : undefined;
  const handles = useMemo(() => (source ? getAllowedSourceHandles(source) : []), [source]);
  const sourceId = source?.id;
  const handleId = handles.length === 1 ? handles[0] : undefined;
  const handleComposerRun = useCallback(() => {
    void runFlow(selectedNodeIds.length ? { nodeIds: selectedNodeIds } : {});
  }, [runFlow, selectedNodeIds]);

  const openTools = useCallback(
    (connect: boolean, initialSection?: AddPaletteProps['initialSection']) => {
      const bounds = reactFlowWrapper.current?.getBoundingClientRect();
      if (!bounds) return;
      const anchor = { x: bounds.left + bounds.width * 0.45, y: bounds.top + bounds.height * 0.32 };
      if (connect && sourceId && handleId) {
        openWirePalette({
          nodeId: sourceId,
          handleId,
          handleType: 'source',
          screenPosition: anchor,
          compatibleOnly: true,
        });
      } else {
        setPalette({ anchor, initialSection });
      }
    },
    [sourceId, handleId, openWirePalette],
  );
  const addTool = useCallback(() => openTools(false), [openTools]);
  const connectTool = useCallback(() => openTools(true), [openTools]);
  const toggleStyles = useCallback(() => setIsStylesOpen((open) => !open), []);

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

  const cursor = useMemo(
    () =>
      frameSample<{ x: number; y: number }>((position) => {
        if (!reactFlowWrapper.current) return;
        const { x, y } = screenToFlowPosition(position);
        updateCursor(x, y);
      }),
    [screenToFlowPosition, updateCursor],
  );
  useEffect(() => cursor.cancel, [cursor, activeRoomId]);
  const handleMouseMove = useCallback(
    (event: React.MouseEvent) => {
      lastMousePositionRef.current = { x: event.clientX, y: event.clientY };
      cursor.push(lastMousePositionRef.current);
    },
    [cursor],
  );

  const {
    placeDrop,
    onDragOver,
    onDrop,
    onNodeDragStart,
    onNodeDragStop,
    onNodeChanges: onNodesChange,
  } = useCanvasDnD(creative?.chatTarget);
  const applyWorkflow = useApplyWorkflow();

  // A palette node row becomes the same node the agent write path and every other add
  // creates, at the palette's point; after a wire drop it is wired to that wire.
  const addNodeFromPalette = useCallback(
    (row: Pick<AddNodeRow, 'type' | 'model' | 'actionId'>, at = palette) => {
      if (!at) return;
      takeSnapshot();
      const node = paletteNode(row, uuidv4());
      const placed = {
        ...node,
        position: screenToFlowPosition(at.anchor),
        selected: true,
      } as StudioNode;
      setNodes([...nodes.map((n) => (n.selected ? { ...n, selected: false } : n)), placed]);
      const edge = at.wire ? wireEdgeFor(at.wire, placed, nodes, edges, defaultEdgeType) : null;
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

  const [connectionRadius, setConnectionRadius] = useState(wireRadius(1));
  const onMoveEnd = useCallback<OnMoveEnd>(
    (_, viewport) => setConnectionRadius(wireRadius(viewport.zoom)),
    [],
  );
  const reconnecting = useRef<string | undefined>(undefined);
  const check = useMemo(() => createWireCheck(structuralNodes, edges), [structuralNodes, edges]);
  const isValidConnectionCallback = useCallback(
    (candidate: ReactFlowConnection | Edge) => check(candidate, reconnecting.current) === 'valid',
    [check],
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

  const checkDrawnWire = useCallback(
    (candidate: ReactFlowConnection) =>
      check(folded.resolveConnection(candidate), reconnecting.current),
    [check, folded.resolveConnection],
  );
  const { connect, preview } = useSelectionWires(folded.nodes, folded.onConnect, reconnecting);
  const ConnectionLine = useCallback<ConnectionLineComponent>(
    (props) => <StudioConnectionLine {...props} check={checkDrawnWire} preview={preview} />,
    [checkDrawnWire, preview],
  );

  const onConnectEnd = useCallback<OnConnectEnd>(
    (event, state) => {
      if (state.fromHandle && state.toHandle && !state.isValid) {
        show({
          title: translateUi('that_connection_does_not_fit_84445a7c'),
          description: translateUi(
            wireMessage(state.fromHandle, state.toHandle, false, checkDrawnWire),
          ),
          variant: 'error',
        });
      }
      if (!reconnecting.current) finishWireDrop(event, state);
    },
    [checkDrawnWire, show, translateUi, finishWireDrop],
  );

  const onReconnectStart = useCallback((_event: React.MouseEvent, edge: Edge) => {
    reconnecting.current = edge.id;
  }, []);

  const onReconnect = useCallback(
    (oldEdge: Edge, connection: ReactFlowConnection) => {
      const resolved = folded.resolveConnection(connection);
      if (check(resolved, oldEdge.id) !== 'valid') return;
      takeSnapshot();
      setEdges(reconnectEdge(oldEdge, resolved, edges));
      triggerSave();
    },
    [check, folded.resolveConnection, edges, setEdges, takeSnapshot, triggerSave],
  );

  // React Flow skips onReconnect entirely on an incompatible drop.
  const onReconnectEnd = useCallback<NonNullable<ReactFlowProps['onReconnectEnd']>>(
    (event, oldEdge, _side, state) => {
      reconnecting.current = undefined;
      if (!shouldDetachWire(event, state)) return;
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
      style={{ '--port-scale': connectionRadius / wireRadius(1) } as React.CSSProperties}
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
            fitView={!bookmark}
            minZoom={0.05}
            maxZoom={4}
            zoomActivationKeyCode={ZOOM_KEYS}
            backgroundProps={CANVAS_GRID}
            fitViewOptions={STUDIO_FIT_VIEW_OPTIONS}
            onInit={(flow) => {
              setConnectionRadius(wireRadius(flow.getZoom()));
              setCanvasReady(true);
            }}
            onMoveEnd={onMoveEnd}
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
            onConnect={connect}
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
            onSelectionDragStart={onNodeDragStart}
            onSelectionDragStop={onNodeDragStop}
            onConnectStart={onConnectStart}
            onConnectEnd={onConnectEnd}
            isValidConnection={folded.isValidConnection}
            connectionLineComponent={ConnectionLine}
            connectionRadius={connectionRadius}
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
            defaultEdgeOptions={DEFAULT_EDGE_OPTIONS}
          >
            <CanvasTools
              onReview={openReview}
              onCreateAction={brandProfileId ? openActionBuilder : undefined}
              onAdd={addTool}
              onConnect={handleId ? connectTool : undefined}
              onStyles={toggleStyles}
              stylesOpen={isStylesOpen}
            />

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

            <NodeInspectorPanel
              onRunSelection={(nodeIds) => void runFlow({ nodeIds })}
              onEnforceBrandBook={enforceBrandBookOnSelection}
            />

            <StudioViewportControls
              onSteer={() => {
                userSteeredCameraRef.current = true;
              }}
            />
            {/* Same corner as Controls; the left margin clears the control bar so they sit side by side. */}
            <MiniMap position="bottom-left" className="!ml-20 !border !bg-background/95" />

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

            {creative ? (
              <CreativeCanvasPreview roomId={activeRoomId} />
            ) : (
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
            )}

            <CanvasShortcutsPanel />
          </Canvas>
        </ContextMenuTrigger>

        <CanvasContextMenuContent
          addGenerator={(type) => {
            const anchor = contextMenuAnchorRef.current;
            if (anchor) addNodeFromPalette({ type }, { anchor });
          }}
          openAddPalette={(initialFilter) => {
            const anchor = contextMenuAnchorRef.current;
            if (anchor) setPalette({ anchor, initialFilter });
          }}
          openLoadWorkflow={() => setIsLoadWorkflowOpen(true)}
          openSave={openSave}
          enforceBrandBookOnSelection={enforceBrandBookOnSelection}
          clearCanvas={clearCanvas}
          hasSelection={selectedNodeIds.length > 0}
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
      {!creative && (
        <CanvasComposer
          brandProfileId={brandProfileId}
          roomId={activeRoomId}
          isCanvasEmpty={nodes.length === 0}
          selectedNodeIds={selectedNodeIds}
          chatOpen={isChatOpen}
          onStart={(section) => openTools(false, section)}
          onClearSelection={() =>
            setNodes(nodes.map((n) => (n.selected ? { ...n, selected: false } : n)))
          }
          onRun={handleComposerRun}
        />
      )}
      {palette ? (
        <CanvasAddPalette
          initialSection={palette.initialSection}
          initialFilter={palette.initialFilter}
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
      <LiveAdHandoff
        brandId={brandProfileId}
        roomId={activeRoomId}
        ready={canvasReady && !isLoading}
        onReview={reviewSelection}
      />
      {review && (
        <ReviewDialog
          key={JSON.stringify([brandProfileId, activeRoomId, review])}
          brandId={brandProfileId}
          roomId={activeRoomId}
          selection={review}
          onClose={() => setReview(null)}
        />
      )}
      {customActionOpen && brandProfileId && (
        <CustomActionDialog
          key={brandProfileId}
          open
          onOpenChange={setCustomActionOpen}
          brandProfileId={brandProfileId}
        />
      )}
      <PublishPipelinePanel brandProfileId={brandProfileId} roomId={activeRoomId} />
    </div>
  );
}

/** The node a palette row creates. The legacy Veo aliases are born as `videoGen`. */
function paletteNode(row: Pick<AddNodeRow, 'type' | 'model' | 'actionId'>, id: string) {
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
  const hasLive = useHasLive();
  const { show } = useToast();
  const t = useUiTranslations('studio');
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
  const workspace = useCreativeWorkspace();
  const bindRoom = workspace?.bindRoom;
  const registerFlush = workspace?.registerFlush;
  const [roomSelection, setRoomSelection] = useState<{
    brandProfileId?: string;
    roomId?: string;
  }>(() => ({ brandProfileId, roomId: initialRoomId }));
  const activeRoomId =
    workspace?.roomId ??
    (roomSelection.brandProfileId === brandProfileId ? roomSelection.roomId : undefined);
  const selectRoom = useCallback(
    (roomId: string | undefined) => {
      if (roomId !== activeRoomId) {
        useStudioStore.getState().resetForRoomSwitch();
      }
      setRoomSelection({ brandProfileId, roomId });
      if (bindRoom && roomId) bindRoom(roomId);
      else router.replace(canvasRoomHref(currentSearch, roomId), { scroll: false });
    },
    [activeRoomId, bindRoom, brandProfileId, currentSearch, router],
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
  useEffect(() => {
    if (activeRoomId && !workspace?.roomId) bindRoom?.(activeRoomId);
  }, [activeRoomId, workspace?.roomId, bindRoom]);
  useEffect(
    () => registerFlush?.(realtime.flushSaveChecked),
    [registerFlush, realtime.flushSaveChecked],
  );
  const canvasRuntime = useMemo(
    () =>
      brandProfileId && activeRoomId
        ? {
            brandProfileId,
            roomId: activeRoomId,
            flushSave: realtime.saveCanvasToDatabase,
            flushSaveChecked: realtime.flushSaveChecked,
          }
        : null,
    [activeRoomId, brandProfileId, realtime.saveCanvasToDatabase, realtime.flushSaveChecked],
  );
  return (
    <ReactFlowProvider>
      <div className="flex h-full min-h-0 w-full flex-col bg-background">
        {!embedded && (
          <StudioCanvasHeader
            brandProfileId={brandProfileId}
            activeRoomId={activeRoomId}
            onRoomChange={selectRoom}
            onLive={
              hasLive && activeRoomId && brandProfileId
                ? async (viewport) => {
                    const saved = await realtime.flushSaveChecked();
                    const current = useStudioStore.getState();
                    if (current.brandId !== brandProfileId || current.activeRoomId !== activeRoomId)
                      return;
                    if (
                      !saved ||
                      !rememberStudio(brandProfileId, {
                        roomId: activeRoomId,
                        nodeIds: current.nodes.filter((n) => n.selected).map((n) => n.id),
                        viewport,
                      })
                    ) {
                      show({ title: t('saveBeforeLive'), variant: 'error' });
                      return;
                    }
                    router.push('/dashboard');
                  }
                : undefined
            }
            roomsLoading={roomsLoading}
            realtime={realtime}
            apply={plannerApply}
          />
        )}

        <main className="relative flex-1 min-h-0 overflow-hidden bg-background">
          <CanvasRuntimeProvider value={canvasRuntime}>
            <LibraryContextSync />
            <CanvasVideoEditorProvider key={brandProfileId} inPane={embedded}>
              <Flow
                brandProfileId={brandProfileId}
                realtime={realtime}
                activeRoomId={activeRoomId}
                focusNodeId={focusNodeId}
                organicPlannerSeed={organicPlannerSeed}
              />
            </CanvasVideoEditorProvider>
          </CanvasRuntimeProvider>
        </main>
      </div>
    </ReactFlowProvider>
  );
}
