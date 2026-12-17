import {
  canvasNodeBindingId,
  editorCommandBatchSchema,
  TIMELINE_MEDIA_INPUT_HANDLE,
  TIMELINE_MEDIA_POOL_LIMIT,
  timelineAuthoringDocumentSchema,
  timelineDocumentFingerprint,
} from '@continuum/contracts';
import {
  Handle,
  type HandleProps,
  type NodeProps,
  NodeResizer,
  Position,
  type Node as ReactFlowNode,
  useEdges,
  useNodeId,
} from '@xyflow/react';
import { useTranslations as useUiTranslations } from 'next-intl';
import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Node as CanvasNode, NodeContent } from '@/components/ai-elements/node';
import { Toolbar } from '@/components/ai-elements/toolbar';
import {
  ArrowDownToLine,
  Copy,
  Diamond,
  Library,
  Play,
  RotateCcw,
  SquareArrowOutUpRight,
  SquarePen,
  Trash2,
  Video,
} from '@/components/icons';
import { Button } from '@/components/ui/button';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuTrigger,
} from '@/components/ui/context-menu';
import { Progress } from '@/components/ui/progress';
import { useToast } from '@/components/ui/ToastProvider';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { useUiErrorMessage } from '@/i18n/errors';
import { useRouter } from '@/i18n/navigation';
import { studioVideoHref } from '@/lib/ai-studio/studioVideoHref';
import {
  applyVideoProjectCommands,
  createVideoProject,
  getVideoProject,
  getVideoProjectSummary,
  resolveVideoProject,
} from '@/lib/api/videoProjects.client';
import { cn } from '@/lib/utils';
import { GenerationPulseLoader } from '../components/GenerationPulseLoader';
import { useNodeSelection } from '../contexts/PresenceContext';
import { useStudioStore } from '../stores/useStudioStore';
import type { TimelineEditorNodeData } from '../types';
import { downloadAsset } from '../utils/downloadAsset';
import { workflowNodeError } from '../utils/workflowUiFailure';
import { useCanvasTimelineAdapter } from './timeline/useCanvasTimelineAdapter';
import { useTimelineRender } from './timeline/useTimelineRender';

// Compact launcher for the Video Editor (timelineEditor) break-point node. The
// real editing happens at `/studio/video/[projectId]`. The node surfaces the
// input pool, a clip count, the awaiting gate, and the rendered output. Inputs
// land on a single multi-connection `media-in` pool handle. `view=motion` opens
// Assembly on the property timeline; `view=assembly` skips the production funnel.

const LimitedHandle = ({
  maxConnections,
  isConnectable,
  ...props
}: HandleProps & { maxConnections?: number }) => {
  const edges = useEdges();
  const nodeId = useNodeId();
  const handleId = props.id ?? null;

  const connectionCount = edges.filter((edge) => {
    if (!nodeId) return false;
    if (props.type === 'target') {
      return edge.target === nodeId && (edge.targetHandle ?? null) === handleId;
    }
    return edge.source === nodeId && (edge.sourceHandle ?? null) === handleId;
  }).length;

  const withinLimit = !maxConnections || connectionCount < maxConnections;
  const baseConnectable = isConnectable ?? true;
  return <Handle {...props} isConnectable={baseConnectable && withinLimit} />;
};

export function TimelineEditorBlock({
  id,
  data,
  selected,
}: NodeProps<ReactFlowNode<TimelineEditorNodeData>>) {
  const uiErrorText = useUiErrorMessage();

  const translateUi = useUiTranslations('studio');

  const updateNode = useStudioStore((state) => state.updateNode);
  const triggerSave = useStudioStore((state) => state.triggerSave);
  const duplicateNode = useStudioStore((state) => state.duplicateNode);
  const deleteNode = useStudioStore((state) => state.deleteNode);
  const { show } = useToast();
  const router = useRouter();
  const roomId = useStudioStore((state) => state.activeRoomId);
  const { isSelectedByOther, selectingUser } = useNodeSelection(id);
  // The editor runs against a host adapter, not the canvas store. The canvas one
  // is built here and shared by the node's Render button and the editor dialog.
  const adapter = useCanvasTimelineAdapter(id);
  const {
    render,
    isRendering,
    progress: renderProgress,
    status,
    support,
  } = useTimelineRender(adapter);

  const [isHovered, setIsHovered] = useState(false);
  const projectSetup = useRef(false);
  const seedSetup = useRef(false);
  const handledRenderRequests = useRef(new Set<string>());

  const edges = useEdges();
  const openStudio = (view: 'assembly' | 'motion' = 'assembly') => {
    if (!data.videoProjectId) return;
    router.push(
      studioVideoHref({
        projectId: data.videoProjectId,
        origin: 'canvas',
        view,
      }),
    );
  };

  useEffect(() => {
    if (!adapter.brandId || !roomId || data.videoProjectId || projectSetup.current) return;
    projectSetup.current = true;
    let cancelled = false;
    // Room-qualified: node ids repeat across canvases (#405), a project belongs to one room.
    const binding = {
      bindingType: 'canvas_node' as const,
      externalId: canvasNodeBindingId(roomId, id),
    };
    void (async () => {
      let projectId = await resolveVideoProject({ brandId: adapter.brandId as string, binding });
      if (!projectId) {
        try {
          const project = await createVideoProject({
            brandId: adapter.brandId as string,
            title:
              typeof data.label === 'string' && data.label.trim()
                ? data.label
                : translateUi('video_production_6228b399'),
            width: 1080,
            height: 1920,
            binding,
          });
          projectId = project.projectId;
        } catch (error) {
          // A second tab may have won the unique binding race. Resolve once more
          // before surfacing an error.
          projectId = await resolveVideoProject({ brandId: adapter.brandId as string, binding });
          if (!projectId) throw error;
        }
      }
      if (cancelled) return;
      const summary = await getVideoProjectSummary(projectId);
      updateNode(id, (node) => ({
        ...node,
        data: {
          ...(node.data as TimelineEditorNodeData),
          videoProjectId: projectId,
          videoProductionSummary: summary,
        },
      }));
      triggerSave();
    })().catch((error) => {
      projectSetup.current = false;
      if (cancelled) return;
      show({
        title: translateUi('video_production_unavailable_a4b16930'),
        description: uiErrorText(error),
        variant: 'error',
      });
    });
    return () => {
      cancelled = true;
    };
  }, [
    adapter.brandId,
    data.label,
    data.videoProjectId,
    id,
    roomId,
    show,
    triggerSave,
    updateNode,
    uiErrorText,
    translateUi,
  ]);

  useEffect(() => {
    if (!data.videoProjectId) return;
    const refresh = () =>
      void getVideoProjectSummary(data.videoProjectId as string)
        .then((summary) => {
          updateNode(id, (node) => ({
            ...node,
            data: { ...(node.data as TimelineEditorNodeData), videoProductionSummary: summary },
          }));
        })
        .catch(() => undefined);
    refresh();
    const interval = window.setInterval(refresh, 5_000);
    return () => window.clearInterval(interval);
  }, [data.videoProjectId, id, updateNode]);

  useEffect(() => {
    const seed = data.productionSeed;
    if (!seed || !data.videoProjectId || data.videoProductionSeeded || seedSetup.current) return;
    seedSetup.current = true;
    let cancelled = false;
    void (async () => {
      const project = await getVideoProject(data.videoProjectId as string);
      const poolById = new Map(adapter.pool.map((source) => [source.nodeId, source]));
      const references = seed.references.flatMap((reference) => {
        const source = poolById.get(reference.nodeId);
        if (!source?.sourceAssetId || !source.sourceVersionId) return [];
        return [
          {
            id: reference.nodeId,
            role: reference.role,
            asset: { assetId: source.sourceAssetId, versionId: source.sourceVersionId },
            label: source.label,
          },
        ];
      });
      const commandDrafts = [
        ...(seed.sourceScript !== undefined && project.production.sourceScript !== seed.sourceScript
          ? [{ commandType: 'set_production_script' as const, sourceScript: seed.sourceScript }]
          : []),
        ...(references.length > 0 && project.production.references.length === 0
          ? [{ commandType: 'set_production_references' as const, references }]
          : []),
        ...(project.production.shots.length === 0
          ? seed.shots.map((shot) => ({
              commandType: 'upsert_shot' as const,
              shot: { ...shot, referenceIds: shot.referenceIds ?? [], takes: [], selection: {} },
            }))
          : []),
      ];
      if (commandDrafts.length > 0) {
        const issuedAt = new Date().toISOString();
        const actor = { actorId: 'current-user', actorType: 'user' as const };
        const batchId = crypto.randomUUID();
        const batch = editorCommandBatchSchema.parse({
          batchId,
          projectId: project.projectId,
          sequenceId: project.sequenceId,
          idempotencyKey: `production-seed:${batchId}`,
          expectedRevision: project.revision,
          expectedFingerprint: project.fingerprint,
          atomic: true,
          issuedAt,
          actor,
          commands: commandDrafts.map((command) => {
            const commandId = crypto.randomUUID();
            return {
              ...command,
              commandId,
              idempotencyKey: `production-seed-command:${commandId}`,
              expectedRevision: project.revision,
              issuedAt,
              actor,
            };
          }),
        });
        await applyVideoProjectCommands(batch);
      }
      if (cancelled) return;
      const fullyPinned = references.length === seed.references.length;
      if (!fullyPinned) seedSetup.current = false;
      updateNode(id, (node) => ({
        ...node,
        data: {
          ...(node.data as TimelineEditorNodeData),
          videoProductionSeeded: fullyPinned,
        },
      }));
      triggerSave();
    })().catch(() => {
      seedSetup.current = false;
    });
    return () => {
      cancelled = true;
    };
  }, [
    adapter.pool,
    data.productionSeed,
    data.videoProductionSeeded,
    data.videoProjectId,
    id,
    triggerSave,
    updateNode,
  ]);

  useEffect(() => {
    if (!support) return;
    if (!support.ok && data.unsupportedReason !== support.reason) {
      updateNode(id, (node) => ({
        ...node,
        data: { ...(node.data as TimelineEditorNodeData), unsupportedReason: support.reason },
      }));
    } else if (support.ok && data.unsupportedReason) {
      updateNode(id, (node) => ({
        ...node,
        data: { ...(node.data as TimelineEditorNodeData), unsupportedReason: undefined },
      }));
    }
  }, [support, data.unsupportedReason, id, updateNode]);

  useEffect(() => {
    const request = data.agentRenderRequest;
    if (
      !request ||
      request.status !== 'pending' ||
      !support ||
      handledRenderRequests.current.has(request.requestId)
    ) {
      return;
    }
    handledRenderRequests.current.add(request.requestId);

    const settle = (status: 'accepted' | 'stale' | 'error', error?: string): void => {
      updateNode(id, (node) => ({
        ...node,
        data: {
          ...(node.data as TimelineEditorNodeData),
          agentRenderRequest: { ...request, status, error },
        },
      }));
      triggerSave();
    };

    if (!support.ok) {
      settle('error', support.reason);
      return;
    }
    const document = timelineAuthoringDocumentSchema.safeParse(adapter.getDocument());
    if (!document.success) {
      settle('error', 'The Video Editor document is invalid and cannot be rendered.');
      return;
    }
    if (timelineDocumentFingerprint(document.data) !== request.requestedFingerprint) {
      settle('stale', 'The timeline changed before the browser accepted this render.');
      return;
    }

    settle('accepted');
    void render().then((accepted) => {
      if (!accepted) {
        settle('error', 'The browser render queue could not accept this request.');
      }
    });
  }, [adapter, data.agentRenderRequest, id, render, support, triggerSave, updateNode]);

  const inputCount = useMemo(
    () =>
      new Set(
        edges
          .filter(
            (edge) =>
              edge.target === id && (edge.targetHandle ?? '') === TIMELINE_MEDIA_INPUT_HANDLE,
          )
          .map((edge) => edge.source),
      ).size,
    [edges, id],
  );

  const clipCount = (data.items ?? []).length;
  const production = data.videoProductionSummary;
  const isRunning = Boolean(data.isExecuting) || isRendering;
  const isAwaiting =
    Boolean((data as { awaitingInput?: boolean }).awaitingInput) && !data.committed;
  const progress = isRendering
    ? renderProgress
    : typeof data.progress === 'number'
      ? Math.max(0, Math.min(1, data.progress))
      : 0;
  const displayVideo = data.generatedVideo ?? data.generatedVideoUrl;
  // A finished render always lands in the media Library, even when it could not be
  // applied back to the node (timeline changed mid-render). Nothing on the node used
  // to name that destination, so the tester watched it render and had no idea where
  // it went (#253).
  const libraryHref = data.renderOutputAssetId
    ? `/library?assetId=${encodeURIComponent(data.renderOutputAssetId)}`
    : null;

  const handleDownload = useCallback(() => {
    const success = downloadAsset({
      translate: translateUi,
      data: displayVideo,
      baseName: `video-edit-${id}`,
      fallbackExtension: 'mp4',
    });
    if (!success) {
      show({
        title: translateUi('download_unavailable_2f180e49'),
        description: translateUi('render_the_timeline_first_660dd748'),
        variant: 'warning',
      });
    }
  }, [displayVideo, id, show, translateUi]);

  const isToolbarVisible = selected || isHovered || Boolean(data.isToolbarVisible);
  const renderDisabled = isRunning || clipCount === 0 || (support ? !support.ok : false);

  return (
    <TooltipProvider>
      <ContextMenu>
        <ContextMenuTrigger
          render={
            // biome-ignore lint/a11y/noStaticElementInteractions: node hover only toggles toolbar visibility; no semantic role applies
            <div
              className={cn(
                'relative group h-full w-full min-w-[280px] min-h-[220px] rounded-xl transition-shadow',
                isSelectedByOther && 'selected-by-other',
              )}
              style={{ '--other-user-color': selectingUser?.color } as React.CSSProperties}
              onMouseEnter={() => setIsHovered(true)}
              onMouseLeave={() => setIsHovered(false)}
            >
              <NodeResizer
                minWidth={280}
                minHeight={220}
                isVisible={selected}
                lineClassName="border-brand-primary/60"
                handleClassName="h-3 w-3 bg-brand-primary border-2 border-background rounded-full"
              />

              <Toolbar
                isVisible={isToolbarVisible}
                position={Position.Top}
                className="gap-1.5 border-border/80 bg-background/95 shadow-lg backdrop-blur-sm"
              >
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  onClick={() => {
                    openStudio('assembly');
                  }}
                  title={translateUi('open_editor_550697e0')}
                >
                  <SquarePen className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  onClick={() => {
                    openStudio('motion');
                  }}
                  disabled={!data.videoProjectId}
                  title={translateUi('edit_motion_8d0989c4')}
                >
                  <Diamond className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  onClick={() => {
                    if (data.videoProjectId) {
                      openStudio();
                      return;
                    }
                    void render();
                  }}
                  disabled={data.videoProjectId ? false : renderDisabled}
                  title={
                    data.videoProjectId
                      ? translateUi('open_production_2fbe3ddd')
                      : translateUi('render_continue_e998df3b')
                  }
                >
                  <Play className="h-4 w-4" />
                </Button>
              </Toolbar>

              <CanvasNode
                handles={{ target: false, source: false }}
                selected={selected}
                className="h-full w-full overflow-hidden border-border/60 bg-background p-0 shadow-sm transition-shadow hover:shadow-md"
              >
                <NodeContent
                  className="flex h-full w-full flex-col gap-2 p-3"
                  onDoubleClick={(event) => {
                    event.stopPropagation();
                    openStudio();
                  }}
                >
                  <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                    <span>{translateUi('video_editor_d9393765')}</span>
                    {/*
                      What is WIRED IN always leads. A production summary used to replace
                      this readout entirely, so a node with a clip connected and no shots
                      yet read "0/0 masters" — the count of a workflow the user had not
                      started, in place of the one thing they had actually done (#294).
                    */}
                    <span>
                      {translateUi('value0_input_value1_e71c5b4e', { count: Number(inputCount) })}
                      {production && production.shotCount > 0
                        ? translateUi('value0_value1_masters_ced9801c', {
                            value0: String(production.approvedMasters),
                            value1: String(production.shotCount),
                          })
                        : clipCount > 0
                          ? translateUi('value0_clip_value1_7bfd6846', { count: Number(clipCount) })
                          : ''}
                    </span>
                  </div>

                  {support && !support.ok ? (
                    <div className="rounded-md border border-destructive/30 bg-destructive/5 px-2 py-1.5 text-xs text-destructive">
                      {support.reason}
                    </div>
                  ) : null}

                  {isAwaiting ? (
                    <div className="rounded-md border border-amber-400/40 bg-amber-400/10 px-2 py-1.5 text-xs text-amber-600 dark:text-amber-400">
                      {translateUi('paused_open_the_editor_and_click_re_c47a0bec')}
                    </div>
                  ) : null}

                  <div
                    className="relative flex-1 overflow-hidden rounded-md border border-border/60 bg-black/85"
                    style={{ aspectRatio: '16 / 9' }}
                  >
                    {isRunning ? (
                      <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-muted p-4">
                        <GenerationPulseLoader />
                        <Progress value={progress * 100} className="h-1.5 w-3/4" />
                        <span className="text-2xs text-muted-foreground">
                          {status === 'queued'
                            ? translateUi('queued_for_browser_rendering_0491f07c')
                            : status === 'preparing'
                              ? translateUi('preparing_media_e86f6a5e')
                              : status === 'saving'
                                ? translateUi('saving_render_2b77224f')
                                : translateUi('value0_rendering_in_browser_bb825cb7', {
                                    value0: String(Math.round(progress * 100)),
                                  })}
                        </span>
                      </div>
                    ) : displayVideo ? (
                      <>
                        {/* biome-ignore lint/a11y/useMediaCaption: user-rendered edited clip has no caption track */}
                        <video
                          preload="none"
                          src={displayVideo}
                          controls
                          className="h-full w-full object-contain"
                        />
                        <Button
                          variant="secondary"
                          size="icon"
                          className="nodrag absolute right-2 top-2 z-20 h-7 w-7 border border-border/70 bg-background/90 opacity-90 shadow-sm backdrop-blur-sm hover:opacity-100"
                          onMouseDown={(event) => event.stopPropagation()}
                          onClick={(event) => {
                            event.stopPropagation();
                            handleDownload();
                          }}
                          title={translateUi('download_output_446be1d3')}
                          aria-label={translateUi('download_edited_video_dfbb7382')}
                        >
                          <ArrowDownToLine className="h-4 w-4" />
                        </Button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          openStudio();
                        }}
                        className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-muted-foreground transition-colors hover:text-foreground"
                      >
                        <Video className="h-6 w-6 opacity-30" />
                        <span className="text-2xs">
                          {production
                            ? production.stage.replaceAll('_', ' ')
                            : translateUi('double_click_to_open_the_editor_63f1506d')}
                        </span>
                      </button>
                    )}
                  </div>

                  {data.error ? (
                    <div
                      className="rounded-md border border-destructive/30 bg-destructive/5 px-2 py-1.5 text-xs text-destructive"
                      data-testid="studio-timeline-render-error"
                    >
                      {workflowNodeError(data, translateUi)}
                      {!data.videoProjectId && !renderDisabled ? (
                        <Button
                          variant="outline"
                          size="sm"
                          className="nodrag mt-1.5 h-6 text-2xs"
                          onMouseDown={(event) => event.stopPropagation()}
                          onClick={(event) => {
                            event.stopPropagation();
                            void render();
                          }}
                        >
                          <RotateCcw data-icon="inline-start" /> {translateUi('retry_942087cc')}
                        </Button>
                      ) : null}
                    </div>
                  ) : null}

                  {libraryHref ? (
                    <a
                      href={libraryHref}
                      target="_blank"
                      rel="noreferrer"
                      data-testid="studio-timeline-render-destination"
                      onMouseDown={(event) => event.stopPropagation()}
                      onClick={(event) => event.stopPropagation()}
                      className="nodrag nopan flex items-center gap-1.5 rounded-md border border-border/60 bg-muted/40 px-2 py-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
                    >
                      <Library className="h-3.5 w-3.5" />
                      <span className="font-medium text-foreground">
                        {translateUi('saved_to_library_7ffd8133')}
                      </span>
                      <SquareArrowOutUpRight className="ml-auto h-3 w-3" />
                    </a>
                  ) : null}

                  <div className="flex gap-2">
                    <Button
                      variant="default"
                      size="sm"
                      className="h-8 flex-1 justify-center text-xs"
                      onClick={() => {
                        openStudio('assembly');
                      }}
                    >
                      <SquarePen className="mr-1 h-3.5 w-3.5" />
                      {production
                        ? translateUi('open_production_2fbe3ddd')
                        : translateUi('open_editor_550697e0')}
                    </Button>
                    {data.videoProjectId ? (
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-8 justify-center text-xs"
                        onClick={() => {
                          openStudio('motion');
                        }}
                      >
                        <Diamond className="mr-1 h-3.5 w-3.5" /> {translateUi(
                          'motion_8ca34424',
                        )}{' '}
                      </Button>
                    ) : null}
                  </div>
                </NodeContent>
              </CanvasNode>

              <div
                className="pointer-events-none absolute -left-2 top-1/2 -translate-y-1/2"
                style={{ ['--edge-color' as keyof React.CSSProperties]: 'var(--edge-video)' }}
              >
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <LimitedHandle
                        type="target"
                        position={Position.Left}
                        id={TIMELINE_MEDIA_INPUT_HANDLE}
                        maxConnections={TIMELINE_MEDIA_POOL_LIMIT}
                        className="studio-handle pointer-events-auto !h-4 !w-4 !border-2 shadow-sm transition-transform hover:scale-125"
                      />
                    }
                  />
                  <TooltipContent>
                    <p>{translateUi('connect_images_videos_to_place_in_t_513faa01')}</p>
                  </TooltipContent>
                </Tooltip>
              </div>

              <div
                className="pointer-events-none absolute -right-2 top-1/2 -translate-y-1/2"
                style={{ ['--edge-color' as keyof React.CSSProperties]: 'var(--edge-video)' }}
              >
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <Handle
                        type="source"
                        position={Position.Right}
                        id="video"
                        className="studio-handle pointer-events-auto !h-4 !w-4 !border-2 shadow-sm transition-transform hover:scale-125"
                      />
                    }
                  />
                  <TooltipContent>
                    <p>{translateUi('edited_video_output_84f72883')}</p>
                  </TooltipContent>
                </Tooltip>
              </div>
            </div>
          }
        />
        <ContextMenuContent className="w-56">
          <ContextMenuLabel>{translateUi('video_editor_d9393765')}</ContextMenuLabel>
          <ContextMenuSeparator />
          <ContextMenuItem onClick={() => openStudio('assembly')} disabled={!data.videoProjectId}>
            <SquarePen className="mr-2 h-4 w-4" /> {translateUi('open_editor_550697e0')}
          </ContextMenuItem>
          <ContextMenuItem onClick={() => openStudio('motion')} disabled={!data.videoProjectId}>
            <Diamond className="mr-2 h-4 w-4" /> {translateUi('edit_motion_8d0989c4')}
          </ContextMenuItem>
          <ContextMenuItem
            onClick={() => {
              if (data.videoProjectId) openStudio();
              else void render();
            }}
            disabled={data.videoProjectId ? false : renderDisabled}
          >
            <Play className="mr-2 h-4 w-4" />
            {data.videoProjectId
              ? translateUi('open_production_2fbe3ddd')
              : translateUi('render_continue_e998df3b')}
            <ContextMenuShortcut>R</ContextMenuShortcut>
          </ContextMenuItem>
          <ContextMenuItem onClick={() => duplicateNode(id)}>
            <Copy className="mr-2 h-4 w-4" /> {translateUi('duplicate_02cdaabf')}{' '}
            <ContextMenuShortcut>⌘D</ContextMenuShortcut>
          </ContextMenuItem>
          <ContextMenuItem onClick={handleDownload} disabled={!displayVideo}>
            <ArrowDownToLine className="mr-2 h-4 w-4" /> {translateUi('download_output_b86e2324')}
          </ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuItem
            className="text-destructive focus:text-destructive"
            onClick={() => deleteNode(id)}
          >
            <Trash2 className="mr-2 h-4 w-4" /> {translateUi('delete_e2d0a549')}{' '}
            <ContextMenuShortcut>⌫</ContextMenuShortcut>
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>
    </TooltipProvider>
  );
}
