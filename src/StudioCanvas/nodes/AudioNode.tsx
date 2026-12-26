import {
  type NodeProps,
  NodeResizer,
  Position,
  type Node as ReactFlowNode,
  useNodeConnections,
} from '@xyflow/react';
import { useLocale as useDropLocale, useTranslations as useUiTranslations } from 'next-intl';
import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Node as CanvasNode, NodeContent } from '@/components/ai-elements/node';
import { AudioLines, Copy, Pause, Play, Trash2, Unlink, Volume2 } from '@/components/icons';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuTrigger,
} from '@/components/ui/context-menu';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/components/ui/ToastProvider';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { useUiErrorMessage } from '@/i18n/errors';
import { resolveDroppedBase64 } from '@/lib/ai-studio/referenceDropClient';
import { CREATIVE_ASSET_DRAG_TYPE } from '@/lib/creative-assets/drag';
import { cn } from '@/lib/utils';
import { useNodeSelection } from '../contexts/PresenceContext';
import { useNodeHasEdges } from '../stores/studioSelectors';
import { useStudioStore } from '../stores/useStudioStore';
import type { AudioNodeData } from '../types';
import { resolveCreativeAssetDrop } from '../utils/resolveCreativeAssetDrop';
import { stageAndUploadReferenceFile } from '../utils/uploadReferenceFile';
import { ElevenLabsSpeechDialog } from './ElevenLabsSpeechDialog';
import { MediaTrimStrip } from './media/MediaTrimStrip';
import { CLEARED_TRIM } from './media/mediaTrim';
import { PortHandle } from './PortHandle';
import { VideoEditMenuItem } from './timeline/VideoEditMenuItem';

const RF_DRAG_MIME = 'application/reactflow-node-data';
const TEXT_MIME = 'text/plain';

export function AudioNode({ id, data, selected }: NodeProps<ReactFlowNode<AudioNodeData>>) {
  const dropUiLocale = useDropLocale();

  const uiErrorText = useUiErrorMessage();

  const translateUi = useUiTranslations('studio');

  const updateNodeData = useStudioStore((state) => state.updateNodeData);
  const brandId = useStudioStore((state) => state.brandId);
  const triggerSave = useStudioStore((state) => state.triggerSave);
  const duplicateNode = useStudioStore((state) => state.duplicateNode);
  const deleteNode = useStudioStore((state) => state.deleteNode);
  const detachNodeConnections = useStudioStore((state) => state.detachNodeConnections);
  const hasEdges = useNodeHasEdges(id);
  const [audioSrc, setAudioSrc] = useState<string | undefined>(data.audio);
  const { show } = useToast();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const { isSelectedByOther, selectingUser } = useNodeSelection(id);
  const [speechOpen, setSpeechOpen] = useState(false);

  const audioConnections = useNodeConnections({
    id,
    handleType: 'source',
    handleId: 'audio',
  }).length;

  useEffect(() => {
    if (data.audio) {
      setAudioSrc(data.audio);
    }
  }, [data.audio]);

  // isPlaying follows the element's own play/pause events, because the trim strip
  // pauses playback at the out-point without going through this button.
  const togglePlay = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      audio.play().catch(console.error);
    } else {
      audio.pause();
    }
  }, []);

  const handleFileUpload = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (file) {
        const reader = new FileReader();
        reader.onloadend = () => {
          const result = reader.result as string;
          setAudioSrc(result);
          if (brandId) {
            void stageAndUploadReferenceFile(
              {
                nodeId: id,
                file,
                brandId,
                field: 'audio',
                previewData: {
                  audio: result,
                  fileName: file.name,
                  assetId: undefined,
                  assetVersionId: undefined,
                  sourcePath: undefined,
                  bucket: undefined,
                  sourceUrl: undefined,
                  ...CLEARED_TRIM,
                },
              },
              { updateNodeData, triggerSave },
            );
          } else {
            updateNodeData(id, { audio: result, fileName: file.name, ...CLEARED_TRIM });
          }
        };
        reader.readAsDataURL(file);
      }
    },
    [brandId, id, triggerSave, updateNodeData],
  );

  const handleDragOver = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = 'copy';
  }, []);

  const fileToDataUrl = useCallback(
    (file: File) =>
      new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result as string);
        reader.onerror = () => reject(new Error('Failed to read file'));
        reader.readAsDataURL(file);
      }),
    [],
  );

  const handleDrop = useCallback(
    async (event: React.DragEvent) => {
      event.preventDefault();
      event.stopPropagation();

      const file = event.dataTransfer.files?.[0];
      if (file) {
        if (!file.type.startsWith('audio/')) {
          show({
            title: translateUi('unsupported_asset_add38b25'),
            description: translateUi('only_audio_files_can_be_dropped_her_a46af896'),
            variant: 'warning',
          });
          return;
        }
        try {
          const result = await fileToDataUrl(file);
          setAudioSrc(result);
          if (brandId) {
            void stageAndUploadReferenceFile(
              {
                nodeId: id,
                file,
                brandId,
                field: 'audio',
                previewData: {
                  audio: result,
                  fileName: file.name,
                  assetId: undefined,
                  assetVersionId: undefined,
                  sourcePath: undefined,
                  bucket: undefined,
                  sourceUrl: undefined,
                  ...CLEARED_TRIM,
                },
              },
              { updateNodeData, triggerSave },
            );
          } else {
            updateNodeData(id, { audio: result, fileName: file.name, ...CLEARED_TRIM });
          }
        } catch (error) {
          const message = uiErrorText(error);
          show({
            title: translateUi('drop_failed_abc2b996'),
            description: message,
            variant: 'error',
          });
        }
        return;
      }

      const rawPayload =
        event.dataTransfer.getData(CREATIVE_ASSET_DRAG_TYPE) ||
        event.dataTransfer.getData(RF_DRAG_MIME) ||
        event.dataTransfer.getData(TEXT_MIME);

      if (!rawPayload) return;

      const resolved = await resolveCreativeAssetDrop(rawPayload, resolveDroppedBase64, undefined, {
        t: translateUi,
        locale: dropUiLocale,
        errorText: uiErrorText,
      });
      if (resolved.status === 'error') {
        show({
          title: resolved.title,
          description: resolved.description,
          variant: resolved.variant ?? 'error',
        });
        return;
      }

      if (resolved.nodeType !== 'audio') {
        show({
          title: translateUi('unsupported_asset_add38b25'),
          description: translateUi('only_audio_assets_can_be_dropped_he_c9a03d9f'),
          variant: 'warning',
        });
        return;
      }

      setAudioSrc(resolved.dataUrl);
      updateNodeData(id, {
        audio: resolved.sourceUrl ?? resolved.dataUrl,
        fileName: resolved.fileName,
        assetId: resolved.assetId,
        assetVersionId: resolved.assetVersionId,
        sourcePath: resolved.sourcePath,
        bucket: resolved.bucket,
        sourceUrl: resolved.sourceUrl,
        referenceStatus: resolved.assetId ? 'ready' : undefined,
        ...CLEARED_TRIM,
      });
      triggerSave();
    },
    [
      brandId,
      fileToDataUrl,
      id,
      triggerSave,
      updateNodeData,
      show,
      translateUi,
      uiErrorText,
      dropUiLocale,
    ],
  );

  return (
    <TooltipProvider>
      <ContextMenu>
        <ContextMenuTrigger
          render={
            // biome-ignore lint/a11y/noStaticElementInteractions: the canvas drop surface must receive native drag events
            <div
              className={cn(
                'relative group w-full h-full min-w-[180px] min-h-[100px] rounded-xl transition-shadow',
                isSelectedByOther && 'selected-by-other',
              )}
              style={{ '--other-user-color': selectingUser?.color } as React.CSSProperties}
              onDragOver={handleDragOver}
              onDrop={handleDrop}
            >
              <NodeResizer
                minWidth={160}
                minHeight={100}
                isVisible={selected}
                lineClassName="border-brand-primary/60"
                handleClassName="h-3 w-3 bg-brand-primary border-2 border-background rounded-full"
              />
              <CanvasNode
                handles={{ target: false, source: false }}
                selected={selected}
                className="relative h-full w-full min-w-0 overflow-hidden border-border/60 bg-background p-0 shadow-sm transition-shadow hover:shadow-md"
              >
                <NodeContent className="relative flex flex-1 min-h-0 flex-col p-0 bg-muted/30">
                  <Label
                    htmlFor={`file-${id}`}
                    className="cursor-pointer flex min-h-0 w-full flex-1 items-center justify-center transition-colors hover:bg-muted/40"
                    onDragOver={handleDragOver}
                    onDrop={handleDrop}
                  >
                    {audioSrc ? (
                      <div className="flex h-full w-full items-center justify-center p-2">
                        {/* biome-ignore lint/a11y/useMediaCaption: this is an arbitrary user audio reference, not authored dialogue */}
                        <audio
                          ref={audioRef}
                          src={audioSrc}
                          onPlay={() => setIsPlaying(true)}
                          onPause={() => setIsPlaying(false)}
                          className="hidden"
                        />

                        <div className="nodrag flex w-full max-w-[220px] items-center gap-3 rounded-md border border-border/70 bg-background/90 px-3 py-2 shadow-sm">
                          <button
                            type="button"
                            onClick={togglePlay}
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white transition-colors hover:bg-emerald-700"
                            aria-label={
                              isPlaying
                                ? translateUi('pause_audio_4b5a6403')
                                : translateUi('play_audio_33b31bc6')
                            }
                          >
                            {isPlaying ? (
                              <Pause className="h-4 w-4" />
                            ) : (
                              <Play className="ml-0.5 h-4 w-4" />
                            )}
                          </button>

                          <div className="min-w-0 flex-1 text-left">
                            <p className="truncate text-xs font-medium text-foreground">
                              {data.fileName || translateUi('audio_file_adf9b647')}
                            </p>
                            <p className="text-2xs text-muted-foreground">
                              {isPlaying
                                ? translateUi('playing_a9fcbd2b')
                                : translateUi('click_to_play_6a526407')}
                            </p>
                          </div>

                          <div className="rounded-sm bg-emerald-500/10 p-1.5 text-emerald-600">
                            <Volume2 className="h-4 w-4" />
                          </div>
                        </div>
                      </div>
                    ) : (
                      <Empty>
                        <EmptyHeader>
                          <EmptyMedia variant="icon">
                            <Volume2 />
                          </EmptyMedia>
                          <EmptyTitle>{translateUi('upload_audio_31997f80')}</EmptyTitle>
                          <EmptyDescription>
                            {translateUi('drag_drop_or_click_f5869ccd')}
                          </EmptyDescription>
                        </EmptyHeader>
                      </Empty>
                    )}
                  </Label>
                  {/* Outside the Label, so a drag on a trim handle never opens the file picker. */}
                  {audioSrc && (
                    <MediaTrimStrip
                      nodeId={id}
                      src={audioSrc}
                      mediaRef={audioRef}
                      trimStartMs={data.trimStartMs}
                      trimEndMs={data.trimEndMs}
                      atOutPoint="pause"
                    />
                  )}
                  <Input
                    id={`file-${id}`}
                    type="file"
                    accept="audio/*"
                    className="hidden"
                    onChange={handleFileUpload}
                  />
                </NodeContent>
              </CanvasNode>

              <Tooltip>
                <TooltipTrigger
                  render={
                    <PortHandle
                      type="source"
                      position={Position.Right}
                      id="audio"
                      style={{
                        ['--edge-color' as keyof React.CSSProperties]: 'var(--edge-audio, #10b981)',
                      }}
                      className="!w-4 !h-4 !border-2 shadow-sm !-right-2 transition-transform hover:scale-125 top-1/2"
                    />
                  }
                />
                <TooltipContent>
                  <p>
                    {translateUi('audio_output_ff184ce1')} {audioConnections}{' '}
                    {translateUi('connections_1e5fac86')}
                  </p>
                </TooltipContent>
              </Tooltip>
            </div>
          }
        />
        <ContextMenuContent className="w-64">
          <ContextMenuLabel>{translateUi('audio_reference_7cc3183d')}</ContextMenuLabel>
          {audioSrc && <VideoEditMenuItem nodeId={id} />}
          <ContextMenuSeparator />
          <ContextMenuItem onClick={() => setSpeechOpen(true)}>
            <AudioLines className="mr-2 h-4 w-4" /> {translateUi('speak_with_elevenlabs_010c91b7')}
          </ContextMenuItem>
          <ContextMenuItem onClick={() => duplicateNode(id)}>
            <Copy className="mr-2 h-4 w-4" /> {translateUi('duplicate_02cdaabf')}{' '}
            <ContextMenuShortcut>⌘D</ContextMenuShortcut>
          </ContextMenuItem>
          <ContextMenuItem disabled={!hasEdges} onClick={() => detachNodeConnections(id)}>
            <Unlink className="mr-2 h-4 w-4" /> {translateUi('detach_connections_ea1e2b08')}
          </ContextMenuItem>
          <ContextMenuItem
            className="text-destructive focus:text-destructive"
            onClick={() => deleteNode(id)}
          >
            <Trash2 className="mr-2 h-4 w-4" /> {translateUi('delete_e2d0a549')}{' '}
            <ContextMenuShortcut>⌫</ContextMenuShortcut>
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>
      <ElevenLabsSpeechDialog
        brandId={brandId}
        open={speechOpen}
        onOpenChange={setSpeechOpen}
        onSpoken={(audio, text) => {
          setAudioSrc(audio.url);
          updateNodeData(id, {
            audio: audio.url,
            fileName: `${text.slice(0, 40)}.mp3`,
            assetId: audio.assetId ?? undefined,
            assetVersionId: undefined,
            sourcePath: audio.storagePath,
            bucket: audio.bucket,
            sourceUrl: audio.url,
            referenceStatus: audio.assetId ? 'ready' : undefined,
            ...CLEARED_TRIM,
          });
          triggerSave();
        }}
      />
    </TooltipProvider>
  );
}
