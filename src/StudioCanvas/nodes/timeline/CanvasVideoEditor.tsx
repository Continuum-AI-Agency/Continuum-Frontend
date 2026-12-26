'use client';

import { canvasNodeBindingId, type VideoEditorOpOutput } from '@continuum/contracts';
import { useReactFlow } from '@xyflow/react';
import { useTranslations } from 'next-intl';
import {
  createContext,
  lazy,
  type ReactNode,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/ToastProvider';
import { useUiErrorMessage } from '@/i18n/errors';
import {
  createVideoProject,
  getVideoProjectSummary,
  resolveVideoProject,
} from '@/lib/api/videoProjects.client';
import { useBrandRole } from '@/lib/library/useBrandRole';
import { useCanvasRuntime } from '../../contexts/CanvasRuntimeContext';
import { useStudioStore } from '../../stores/useStudioStore';
import type { TimelineEditorNodeData } from '../../types';

import { StartContext } from './VideoEditMenuItem';
import { videoEdit } from './videoEdit';

const loadWorkspace = () => import('./VideoProductionWorkspaceDialog');
const Workspace = lazy(async () => ({
  default: (await loadWorkspace()).VideoStudioWorkspace,
}));

type View = 'assembly' | 'motion';
type Target = { brandId: string; roomId: string; nodeId: string; projectId: string; view: View };
type OpenEditor = (
  nodeId: string,
  projectId: string | undefined,
  view: View | 'prepare',
) => Promise<void>;
const OpenContext = createContext<OpenEditor | null>(null);
export const useOpenCanvasEditor = () => useContext(OpenContext);

// undefined in standalone Studio, null on the Organic canvas, node ID during an edit.
const PaneContext = createContext<string | null | undefined>(undefined);
export const useCanvasEditorPane = () => useContext(PaneContext);

function holdsProject(state: ReturnType<typeof useStudioStore.getState>, target: Target) {
  return (
    state.brandId === target.brandId &&
    state.activeRoomId === target.roomId &&
    state.nodes.some(
      (node) =>
        node.id === target.nodeId &&
        node.type === 'timelineEditor' &&
        (node.data as TimelineEditorNodeData).videoProjectId === target.projectId,
    )
  );
}

async function confirmBinding(target: Target) {
  const id = await resolveVideoProject({
    brandId: target.brandId,
    binding: {
      bindingType: 'canvas_node',
      externalId: canvasNodeBindingId(target.roomId, target.nodeId),
    },
  });
  return id === target.projectId && holdsProject(useStudioStore.getState(), target);
}

// A node is culled outside the viewport. The active editor belongs to the room.
export function CanvasVideoEditorProvider({
  children,
  inPane = false,
}: {
  children: ReactNode;
  inPane?: boolean;
}) {
  const pane = useRef<HTMLElement>(null);
  const runtime = useCanvasRuntime();
  const role = useBrandRole(runtime?.brandProfileId);
  const editable = role === 'owner' || role === 'admin' || role === 'operator';
  const { show } = useToast();
  const t = useTranslations('studio');
  const describe = useUiErrorMessage();
  const { screenToFlowPosition, fitView } = useReactFlow();
  const preparing = useRef(new Map<string, Promise<string | undefined>>());
  const opening = useRef(false);
  const activeSession = useRef<Target | null>(null);
  const [target, setTarget] = useState<Target | null>(null);
  const attached = useStudioStore((state) => target && holdsProject(state, target));
  const visible =
    attached &&
    editable &&
    runtime?.brandProfileId === target?.brandId &&
    runtime?.roomId === target?.roomId;

  const open = useCallback<OpenEditor>(
    async (nodeId, projectId, view) => {
      if (!runtime || !editable || (view !== 'prepare' && opening.current)) return;
      const brandId = runtime.brandProfileId;
      const roomId = runtime.roomId;
      const current = () => {
        const state = useStudioStore.getState();
        if (state.brandId !== brandId || state.activeRoomId !== roomId) return;
        return state.nodes.find((n) => n.id === nodeId && n.type === 'timelineEditor')?.data as
          | TimelineEditorNodeData
          | undefined;
      };
      if (!current()) return;
      if (view !== 'prepare') {
        opening.current = true;
        // Overlap this explicit open with the save and binding checks. No editor code on prepare.
        void loadWorkspace().catch(() => undefined);
      }
      try {
        let id = projectId ?? current()?.videoProjectId;
        if (!id) {
          const key = canvasNodeBindingId(roomId, nodeId);
          // A shortcut and a newly mounted node can request the same binding.
          let pending = preparing.current.get(key);
          if (!pending) {
            pending = (async () => {
              const binding = { bindingType: 'canvas_node' as const, externalId: key };
              let resolved = await resolveVideoProject({ brandId, binding, intent: 'prepare' });
              const data = current();
              if (!data || data.videoProjectId) return data?.videoProjectId;
              if (!resolved) {
                try {
                  resolved = (
                    await createVideoProject({
                      brandId,
                      binding,
                      width: 1080,
                      height: 1920,
                      title:
                        typeof data.label === 'string' && data.label.trim()
                          ? data.label
                          : t('video_production_6228b399'),
                    })
                  ).projectId;
                } catch (error) {
                  // A second tab may have won the unique binding race.
                  resolved = await resolveVideoProject({ brandId, binding, intent: 'prepare' });
                  if (!resolved) throw error;
                }
              }
              const summary = await getVideoProjectSummary(resolved);
              const latest = current();
              if (!latest || latest.videoProjectId) return latest?.videoProjectId;
              if (summary.projectId !== resolved) throw new Error(t('canvasEditorBindingChanged'));
              const state = useStudioStore.getState();
              state.updateNodeData(nodeId, {
                videoProjectId: resolved,
                videoProductionSummary: summary,
              });
              state.triggerSave();
              return resolved;
            })().finally(() => preparing.current.delete(key));
            preparing.current.set(key, pending);
          }
          id = await pending;
        }
        if (view === 'prepare' || !id || current()?.videoProjectId !== id) return;
        const next = { brandId, roomId, nodeId, projectId: id, view };
        if (!(await runtime.flushSaveChecked?.())) {
          show({ title: t('save_failed_53ad6f99'), variant: 'error' });
          return;
        }
        if (!(await confirmBinding(next))) {
          show({ title: t('canvasEditorBindingChanged'), variant: 'error' });
          return;
        }
        setTarget(next);
      } catch (error) {
        show({
          title: t('video_production_unavailable_a4b16930'),
          description: describe(error),
          variant: 'error',
        });
      } finally {
        if (view !== 'prepare') opening.current = false;
      }
    },
    [runtime, editable, show, t, describe],
  );

  const start = useCallback(
    (sourceId?: string) => {
      const state = useStudioStore.getState();
      if (
        !runtime ||
        !editable ||
        opening.current ||
        state.brandId !== runtime.brandProfileId ||
        state.activeRoomId !== runtime.roomId
      )
        return;
      const point = screenToFlowPosition({
        x: window.innerWidth / 2 - 160,
        y: window.innerHeight / 2 - 100,
      });
      const plan = videoEdit(state.nodes, state.edges, point, state.defaultEdgeType, sourceId);
      if (!plan) {
        show({ title: t('canvasEditSelection'), variant: 'error' });
        return;
      }
      const { editor, wires } = plan;
      if (wires) {
        state.takeSnapshot();
        state.setNodes([
          ...state.nodes.map((n) => (n.selected ? { ...n, selected: false } : n)),
          editor,
        ]);
        if (wires.length) state.setEdges([...state.edges, ...wires]);
        state.triggerSave();
      }
      void fitView({ nodes: [{ id: editor.id }], padding: 0.35, maxZoom: 1 });
      void open(editor.id, undefined, 'assembly');
    },
    [runtime, editable, screenToFlowPosition, fitView, open, show, t],
  );

  useEffect(() => {
    if (!visible) {
      if (target) setTarget(null);
      return;
    }
    activeSession.current = target;
    const previous = document.activeElement;
    const editor = pane.current;
    editor?.focus({ preventScroll: true });
    useStudioStore.getState().setKeyboardScope('modal');
    return () => {
      activeSession.current = null;
      if (
        editor &&
        previous instanceof HTMLElement &&
        previous.isConnected &&
        (document.activeElement === document.body || editor.contains(document.activeElement))
      ) {
        previous.focus({ preventScroll: true });
      }
      useStudioStore.getState().setKeyboardScope('canvas');
    };
  }, [visible, target]);

  const close = () => {
    activeSession.current = null;
    setTarget(null);
    // The pane resumes the nodes' summary reads on Back.
    if (!target || inPane) return;
    void getVideoProjectSummary(target.projectId)
      .then((summary) => {
        const state = useStudioStore.getState();
        if (summary.projectId === target.projectId && holdsProject(state, target))
          state.updateNodeData(target.nodeId, { videoProductionSummary: summary });
      })
      .catch(() => undefined);
  };

  const applyExport = async (status: VideoEditorOpOutput<'export_status'>) => {
    const output = status.canvasOutput;
    if (
      !target ||
      !runtime ||
      !editable ||
      !output ||
      !status.assetId ||
      status.state !== 'completed'
    )
      return;
    const previous = useStudioStore
      .getState()
      .nodes.find((node) => node.id === target.nodeId)?.data;
    const summary = await getVideoProjectSummary(target.projectId);
    if (
      summary.projectId !== target.projectId ||
      !output.sourceRevision.startsWith(`export:${summary.fingerprint}:`) ||
      !(await confirmBinding(target))
    ) {
      throw new Error(t('canvasEditorStaleOutput'));
    }
    const state = useStudioStore.getState();
    const current = state.nodes.find((node) => node.id === target.nodeId)
      ?.data as TimelineEditorNodeData;
    // Back, a room switch, or another render can win while the reads are in flight.
    if (activeSession.current !== target) return;
    if (
      !current ||
      previous?.lastRenderJobId !== current.lastRenderJobId ||
      previous?.renderOutputAssetVersionId !== current.renderOutputAssetVersionId
    )
      throw new Error(t('canvasEditorStaleOutput'));
    const versions = Array.isArray(current.outputVersions) ? [...current.outputVersions] : [];
    if (!versions.length && current.generatedVideoStoragePath && current.generatedVideoBucket) {
      versions.push({
        kind: 'video',
        storagePath: current.generatedVideoStoragePath,
        bucket: current.generatedVideoBucket,
        assetId: current.renderOutputAssetId,
        assetVersionId: current.renderOutputAssetVersionId,
      });
    }
    if (!versions.some((item) => item?.assetVersionId === output.versionId)) {
      versions.push({
        kind: 'video',
        storagePath: output.storagePath,
        bucket: output.bucket,
        assetId: status.assetId,
        assetVersionId: output.versionId,
      });
    }
    state.takeSnapshot();
    state.updateNodeData(target.nodeId, {
      videoProductionSummary: summary,
      generatedVideo: status.downloadUrl,
      generatedVideoUrl: status.downloadUrl,
      generatedVideoBucket: output.bucket,
      generatedVideoStoragePath: output.storagePath,
      renderOutputAssetId: status.assetId,
      renderOutputAssetVersionId: output.versionId,
      lastRenderJobId: status.jobId,
      outputVersions: versions.slice(-20),
      committed: true,
      isComplete: true,
      awaitingInput: false,
      error: undefined,
    });
    if (!(await runtime.flushSaveChecked?.())) throw new Error(t('save_failed_53ad6f99'));
    if (activeSession.current === target) setTarget(null);
  };

  const editor =
    target && visible ? (
      <Suspense fallback={t('opening_the_editor_cc472a43')}>
        <Workspace
          key={target.projectId}
          brandId={target.brandId}
          projectId={target.projectId}
          origin="canvas"
          inPane={inPane}
          view={target.view}
          onClose={close}
          onUseOutput={applyExport}
        />
      </Suspense>
    ) : null;
  const editing = editor !== null;
  return (
    <OpenContext.Provider value={editable && runtime ? open : null}>
      <StartContext.Provider value={editable && runtime ? start : null}>
        {inPane ? (
          <PaneContext.Provider value={editing && target ? target.nodeId : null}>
            {/* Keep the room writer, viewport and run listeners alive underneath. */}
            <div
              className="h-full"
              inert={editing}
              data-keep-inert=""
              style={editing ? { contentVisibility: 'hidden' } : undefined}
            >
              {children}
            </div>
          </PaneContext.Provider>
        ) : (
          children
        )}
      </StartContext.Provider>
      {editor && inPane ? (
        <section
          ref={pane}
          tabIndex={-1}
          aria-label={t('video_editor_d9393765')}
          data-canvas-editor=""
          className="absolute inset-0 isolate overflow-auto bg-background outline-none [--app-content-h:100%]"
        >
          {editor}
        </section>
      ) : editor ? (
        <Dialog
          open
          onOpenChange={(next) => {
            if (!next) close();
          }}
        >
          <DialogContent
            data-canvas-editor=""
            showCloseButton={false}
            className="block h-dvh max-h-dvh max-w-none overflow-auto rounded-none p-0 sm:max-w-none [--app-content-h:100dvh]"
          >
            <DialogTitle className="sr-only">{t('video_editor_d9393765')}</DialogTitle>
            {editor}
          </DialogContent>
        </Dialog>
      ) : null}
    </OpenContext.Provider>
  );
}
