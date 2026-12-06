// The cut, made: reads the Direction wired into `direction-in` and lists its shots in direction
// order, each with the clip the last run resolved for it (thumbnail from the clip itself, at the
// shot's in-point) and the length the cut holds. Once run, the spliced MP4 plays above the list.

import {
  type DirectionShot,
  parseDirectionSequence,
  SEQUENCE_CLIPS_INPUT_HANDLE,
  SEQUENCE_DIRECTION_INPUT_HANDLE,
  SEQUENCE_VIDEO_OUTPUT_HANDLE,
  type SequenceResolvedShot,
} from '@continuum/contracts';
import { type NodeProps, Position, type Node as ReactFlowNode } from '@xyflow/react';
import { Film, SquareSplitHorizontal, Sparkles } from 'lucide-react';
import { useTranslations as useUiTranslations } from 'next-intl';
import { useMemo } from 'react';

import { Node as CanvasNode, NodeContent } from '@/components/ai-elements/node';
import { NodeVideoPreview } from '../../components/NodeVideoPreview';
import { useNodeNeighborhood } from '../../stores/studioSelectors';
import type { SequenceNodeData } from '../../types';
import { NodeBadge, NodeTitleBar } from '../NodeChrome';
import { PortHandle } from '../PortHandle';
import { DirectionTotal } from './DirectionStrip';
import { shotSeconds, shotTitle } from './directionDraft';

/** The sequence of the Direction wired into this node, or null when none is (validly) wired. */
function useWiredDirection(nodeId: string): DirectionShot[] | null {
  const { nodes, edges } = useNodeNeighborhood(nodeId);
  return useMemo(() => {
    const edge = edges.find(
      (candidate) =>
        candidate.target === nodeId && candidate.targetHandle === SEQUENCE_DIRECTION_INPUT_HANDLE,
    );
    const source = edge && nodes.find((node) => node.id === edge.source);
    if (!source) return null;
    const parsed = parseDirectionSequence((source.data as Record<string, unknown>).sequence);
    return parsed.ok ? parsed.sequence : null;
  }, [nodeId, nodes, edges]);
}

function ShotRow({
  shot,
  index,
  resolved,
  clipUrl,
}: {
  shot: DirectionShot;
  index: number;
  resolved: SequenceResolvedShot | undefined;
  clipUrl: string | undefined;
}) {
  const translateUi = useUiTranslations('studio');
  const generated = shot.prompt !== undefined;
  const Icon = generated ? Sparkles : Film;
  const frameAt = (resolved?.inSec ?? shot.inSec ?? 0) + 0.05;
  return (
    <li
      data-testid="sequence-shot"
      data-shot-id={shot.id}
      data-resolved={resolved ? true : undefined}
      className="flex items-center gap-2 py-1"
    >
      <span className="w-4 flex-none text-right text-2xs tabular-nums text-muted-foreground">
        {index + 1}
      </span>
      <span className="relative flex aspect-video w-14 flex-none items-center justify-center overflow-hidden rounded-sm bg-muted">
        {clipUrl ? (
          <video
            data-testid="sequence-shot-thumbnail"
            src={`${clipUrl}#t=${frameAt.toFixed(2)}`}
            preload="metadata"
            muted
            playsInline
            className="absolute inset-0 size-full object-cover"
          />
        ) : (
          <Icon className="size-3.5 text-muted-foreground" aria-hidden />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-xs">
          {shotTitle(shot) ?? translateUi('directionLibraryClip')}
        </span>
        {resolved ? null : (
          <span className="block truncate text-2xs text-muted-foreground">
            {translateUi(generated ? 'sequenceShotGenerated' : 'sequenceShotPending')}
          </span>
        )}
      </span>
      <span
        data-testid="sequence-shot-seconds"
        className="flex-none text-xs font-medium tabular-nums"
      >
        {shotSeconds(resolved?.durationSec ?? shot.durationSec)}
      </span>
    </li>
  );
}

export function SequenceNode({ id, data, selected }: NodeProps<ReactFlowNode<SequenceNodeData>>) {
  const translateUi = useUiTranslations('studio');
  const sequence = useWiredDirection(id);
  const resolvedById = useMemo(
    () => new Map((data.resolvedShots ?? []).map((shot) => [shot.shotId, shot])),
    [data.resolvedShots],
  );
  const output =
    data.generatedVideoUrl ??
    (typeof data.generatedVideo === 'string' ? data.generatedVideo : null);

  return (
    <div className="relative size-full min-h-[200px] min-w-[260px]">
      <CanvasNode
        handles={{ target: false, source: false }}
        selected={selected}
        className="size-full overflow-hidden border-border/60 bg-background"
      >
        <NodeTitleBar icon={SquareSplitHorizontal} label={translateUi('sequenceNodeTitle')}>
          {sequence ? (
            <NodeBadge>
              <DirectionTotal sequence={sequence} />
            </NodeBadge>
          ) : null}
        </NodeTitleBar>
        <NodeContent className="flex min-h-0 flex-1 flex-col p-0">
          {output ? (
            <div className="h-1/2 w-full flex-none bg-black/85">
              <NodeVideoPreview src={output} data-testid="sequence-output" />
            </div>
          ) : null}
          {sequence ? (
            <ol className="nowheel min-h-0 flex-1 divide-y divide-border/60 overflow-y-auto px-2">
              {sequence.map((shot, index) => (
                <ShotRow
                  key={shot.id}
                  shot={shot}
                  index={index}
                  resolved={resolvedById.get(shot.id)}
                  clipUrl={data.resolvedShotUrls?.[shot.id]}
                />
              ))}
            </ol>
          ) : (
            <p
              data-testid="sequence-no-direction"
              className="flex flex-1 items-center justify-center p-3 text-center text-2xs text-muted-foreground"
            >
              {translateUi('sequenceNoDirection')}
            </p>
          )}
        </NodeContent>
      </CanvasNode>
      <PortHandle
        type="target"
        position={Position.Left}
        id={SEQUENCE_DIRECTION_INPUT_HANDLE}
        name="direction"
        maxConnections={1}
        className="!size-3"
        style={{ top: '30%' }}
      />
      <PortHandle
        type="target"
        position={Position.Left}
        id={SEQUENCE_CLIPS_INPUT_HANDLE}
        name="clips"
        className="!size-3"
        style={{ top: '70%' }}
      />
      <PortHandle
        type="source"
        position={Position.Right}
        id={SEQUENCE_VIDEO_OUTPUT_HANDLE}
        name="video"
        className="!size-3"
      />
    </div>
  );
}
