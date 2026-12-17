import { LIP_SYNC_FACES_HANDLE, LIP_SYNC_LINES_HANDLE } from '@continuum/contracts';
import {
  Handle,
  type NodeProps,
  NodeResizer,
  Position,
  type Node as ReactFlowNode,
  useEdges,
} from '@xyflow/react';
import { useTranslations as useUiTranslations } from 'next-intl';
import type React from 'react';
import { useCallback } from 'react';
import { Node as CanvasNode, NodeContent } from '@/components/ai-elements/node';
import { AudioLines, Spinner } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { NodeVideoPreview } from '../components/NodeVideoPreview';
import { useWorkflowExecution } from '../hooks/useWorkflowExecution';
import { useStudioStore } from '../stores/useStudioStore';
import type { LipSyncNodeData } from '../types';
import { executeWorkflow } from '../utils/executeWorkflow';
import { SPEAKER_LABELS, speakerForLine } from '../utils/lipSyncRequest';
import { workflowNodeError } from '../utils/workflowUiFailure';
import { NodeOverlayNote, NodeTitleBar } from './NodeChrome';
import { NodeDownloadButton } from './NodeDownloadButton';

const RESOLUTIONS = ['480p', '720p', '1080p'] as const;

export function LipSyncBlock({ id, data, selected }: NodeProps<ReactFlowNode<LipSyncNodeData>>) {
  const translateUi = useUiTranslations('studio');
  const edges = useEdges();
  const executionControls = useWorkflowExecution();
  const updateNodeData = useStudioStore((state) => state.updateNodeData);
  const brandId = useStudioStore((state) => state.brandId);
  const roomId = useStudioStore((state) => state.activeRoomId);

  const incoming = edges.filter((edge) => edge.target === id);
  const faceCount = incoming.filter((edge) => edge.targetHandle === LIP_SYNC_FACES_HANDLE).length;
  const lineCount = incoming.filter((edge) => edge.targetHandle === LIP_SYNC_LINES_HANDLE).length;
  const video = (data.generatedVideo as string | undefined) ?? data.generatedVideoUrl;

  const run = useCallback(async () => {
    await executeWorkflow(executionControls, {
      targetNodeId: id,
      clearDownstream: false,
      brandId,
      roomId,
    });
  }, [brandId, executionControls, id, roomId]);

  const setSpeaker = (line: number, speaker: number) => {
    const next = Array.from({ length: lineCount }, (_, index) =>
      speakerForLine(data.turnSpeakers, index, faceCount),
    );
    next[line] = speaker;
    updateNodeData(id, { turnSpeakers: next });
  };

  return (
    <div className="relative size-full min-h-[260px] min-w-[300px]">
      <NodeResizer
        minWidth={300}
        minHeight={260}
        isVisible={selected}
        lineClassName="border-brand-primary/60"
      />
      <CanvasNode
        handles={{ target: false, source: false }}
        selected={selected}
        className="size-full overflow-hidden border-border/60 bg-background"
      >
        <NodeTitleBar icon={AudioLines} label={translateUi('lip_sync_c1858435')}>
          <select
            className="nodrag h-5 rounded-sm border border-border/60 bg-background px-1 text-2xs"
            value={data.resolution ?? '720p'}
            aria-label={translateUi('lip_sync_resolution_cb9a33f3')}
            onChange={(event) =>
              updateNodeData(id, {
                resolution: event.target.value as LipSyncNodeData['resolution'],
              })
            }
          >
            {RESOLUTIONS.map((resolution) => (
              <option key={resolution} value={resolution}>
                {resolution}
              </option>
            ))}
          </select>
        </NodeTitleBar>
        <NodeContent className="group/preview relative flex min-h-0 flex-1 flex-col overflow-hidden bg-muted/30 p-0">
          {data.isExecuting ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 text-xs text-muted-foreground">
              <Spinner className="size-5 animate-spin" />
              {data.lipSyncProgress
                ? translateUi('value0_of_value1_lines_synced_33700e13', {
                    value0: data.lipSyncProgress.completed,
                    value1: data.lipSyncProgress.total,
                  })
                : null}
            </div>
          ) : video ? (
            <NodeVideoPreview src={video}>
              <NodeDownloadButton
                nodeType="lipSync"
                data={data}
                baseName={`lip-sync-${id}`}
                label={translateUi('download_lip_synced_video_ef60ee1e')}
              />
            </NodeVideoPreview>
          ) : lineCount === 0 || faceCount === 0 ? (
            <span className="m-auto px-3 text-center text-xs text-muted-foreground">
              {translateUi('wire_faces_and_audio_lines_the_9dee9fd5')}
            </span>
          ) : (
            <ol className="nodrag flex flex-col gap-1 overflow-y-auto p-2 text-xs">
              {Array.from({ length: lineCount }, (_, line) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: a line IS its position in spoken order
                <li key={line} className="flex items-center justify-between gap-2">
                  <span>{translateUi('line_value0_751dfdcf', { value0: line + 1 })}</span>
                  <select
                    className="h-5 rounded-sm border border-border/60 bg-background px-1 text-2xs"
                    value={speakerForLine(data.turnSpeakers, line, faceCount)}
                    disabled={faceCount < 2}
                    aria-label={translateUi('who_speaks_line_value0_23768b8c', {
                      value0: line + 1,
                    })}
                    onChange={(event) => setSpeaker(line, Number(event.target.value))}
                  >
                    {SPEAKER_LABELS.slice(0, faceCount).map((label, speaker) => (
                      <option key={label} value={speaker}>
                        {translateUi('speaker_value0_91c765d7', { value0: label })}
                      </option>
                    ))}
                  </select>
                </li>
              ))}
            </ol>
          )}
          <div className="flex items-center justify-between gap-2 border-t border-border/40 px-2 py-1.5">
            <span className="text-2xs text-muted-foreground">
              {translateUi('runs_on_your_elevenlabs_key_8cd3fb16')}
            </span>
            <Button
              className="nodrag h-6 px-2 text-xs"
              size="sm"
              disabled={faceCount === 0 || lineCount === 0 || data.isExecuting}
              onMouseDown={(event) => event.stopPropagation()}
              onClick={() => void run()}
            >
              {data.isExecuting ? <Spinner className="mr-1 size-3 animate-spin" /> : null}
              {translateUi('sync_8d261a37')}
            </Button>
          </div>
          {data.error && !data.isExecuting ? (
            <NodeOverlayNote tone="destructive">
              {workflowNodeError(data, translateUi)}
            </NodeOverlayNote>
          ) : null}
        </NodeContent>
      </CanvasNode>
      <Handle
        type="target"
        position={Position.Left}
        id={LIP_SYNC_FACES_HANDLE}
        title={translateUi('faces_one_image_per_speaker_4c1174fa')}
        className="studio-handle !size-3"
        style={{ top: '35%', ['--edge-color' as keyof React.CSSProperties]: 'var(--edge-image)' }}
      />
      <Handle
        type="target"
        position={Position.Left}
        id={LIP_SYNC_LINES_HANDLE}
        title={translateUi('lines_audio_in_spoken_order_34b62d8e')}
        className="studio-handle !size-3"
        style={{ top: '65%', ['--edge-color' as keyof React.CSSProperties]: 'var(--edge-audio)' }}
      />
      <Handle
        type="source"
        position={Position.Right}
        id="video"
        title={translateUi('lip_synced_video_8cbbb112')}
        className="studio-handle !size-3"
        style={{ ['--edge-color' as keyof React.CSSProperties]: 'var(--edge-video)' }}
      />
    </div>
  );
}
