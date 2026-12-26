// The cut, made: reads the Direction wired into `direction-in` and lists its shots in direction
// order, each with the clip the last run resolved for it (thumbnail from the clip itself, at the
// shot's in-point) and the length the cut holds. Once run, the spliced MP4 plays above the list.
// An audio node wired into `audio-in` is the music bed under the cut; the sound row sets its level
// and whether the shots keep their own sound.

import {
  type DirectionShot,
  parseDirectionSequence,
  SEQUENCE_AUDIO_INPUT_HANDLE,
  SEQUENCE_CLIPS_INPUT_HANDLE,
  SEQUENCE_DIRECTION_INPUT_HANDLE,
  SEQUENCE_VIDEO_OUTPUT_HANDLE,
  type SequenceResolvedShot,
  type SequenceSoundSettings,
  sequenceSoundSettingsSchema,
} from '@continuum/contracts';
import { type NodeProps, Position, type Node as ReactFlowNode } from '@xyflow/react';
import { useTranslations as useUiTranslations } from 'next-intl';
import { useMemo } from 'react';
import { Node as CanvasNode, NodeContent } from '@/components/ai-elements/node';
import {
  Film,
  Music,
  Sparkles,
  SquareSplitHorizontal,
  Volume2,
  VolumeOff,
} from '@/components/icons';
import { NodeVideoPreview } from '../../components/NodeVideoPreview';
import { useNodeNeighborhood } from '../../stores/studioSelectors';
import { useStudioStore } from '../../stores/useStudioStore';
import type { SequenceNodeData } from '../../types';
import { NodeBadge, NodeTitleBar } from '../NodeChrome';
import { PortHandle } from '../PortHandle';
import { DirectionTotal } from './DirectionStrip';
import { shotSeconds, shotTitle } from './directionDraft';

const SOUND_DEFAULTS = sequenceSoundSettingsSchema.parse({});

/**
 * What is wired in: the sequence of the Direction on `direction-in` (null when none is validly
 * wired), and whether a music bed sits on `audio-in`.
 */
function useWiredInputs(nodeId: string): { sequence: DirectionShot[] | null; musicWired: boolean } {
  const { nodes, edges } = useNodeNeighborhood(nodeId);
  return useMemo(() => {
    const into = (handle: string) =>
      edges.find((candidate) => candidate.target === nodeId && candidate.targetHandle === handle);
    const edge = into(SEQUENCE_DIRECTION_INPUT_HANDLE);
    const source = edge && nodes.find((node) => node.id === edge.source);
    const parsed = source
      ? parseDirectionSequence((source.data as Record<string, unknown>).sequence)
      : null;
    return {
      sequence: parsed?.ok ? parsed.sequence : null,
      musicWired: into(SEQUENCE_AUDIO_INPUT_HANDLE) !== undefined,
    };
  }, [nodeId, nodes, edges]);
}

/** The bed's level shows only with a bed wired; muting the shots' own sound is useful either way. */
function SoundRow({
  id,
  data,
  musicWired,
}: {
  id: string;
  data: SequenceNodeData;
  musicWired: boolean;
}) {
  const translateUi = useUiTranslations('studio');
  const updateNodeData = useStudioStore((state) => state.updateNodeData);
  const triggerSave = useStudioStore((state) => state.triggerSave);
  const write = (change: Partial<SequenceSoundSettings>) => {
    updateNodeData(id, change);
    triggerSave();
  };
  const gainDb = data.musicGainDb ?? SOUND_DEFAULTS.musicGainDb;
  const muted = (data.clipAudio ?? SOUND_DEFAULTS.clipAudio) === 'mute';
  const ClipAudioIcon = muted ? VolumeOff : Volume2;
  return (
    <div
      data-testid="sequence-music"
      className="flex flex-none items-center gap-2 border-t border-border/60 px-2 py-1.5 text-2xs"
    >
      {musicWired ? (
        <>
          <Music className="size-3.5 flex-none text-muted-foreground" aria-hidden />
          <input
            type="range"
            data-testid="sequence-music-gain"
            aria-label={translateUi('sequenceMusicGain')}
            min={-40}
            max={6}
            step={1}
            value={gainDb}
            onChange={(event) => write({ musicGainDb: Number(event.target.value) })}
            className="nodrag nowheel min-w-0 flex-1 accent-primary"
          />
          <span className="w-10 flex-none text-right tabular-nums">
            {translateUi('sequenceMusicGainDb', { db: gainDb })}
          </span>
        </>
      ) : null}
      <button
        type="button"
        data-testid="sequence-clip-audio"
        aria-pressed={muted}
        onClick={() => write({ clipAudio: muted ? 'keep' : 'mute' })}
        className="nodrag nowheel ml-auto flex flex-none items-center gap-1 rounded-sm px-1.5 py-0.5 text-muted-foreground hover:bg-muted aria-pressed:bg-muted aria-pressed:text-foreground"
      >
        <ClipAudioIcon className="size-3.5" aria-hidden />
        {translateUi('sequenceMuteClipAudio')}
      </button>
    </div>
  );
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
        {shot.transition ? (
          <span
            data-testid="sequence-shot-transition"
            className="block truncate text-2xs text-muted-foreground"
          >
            {translateUi('sequenceShotTransition', {
              type: shot.transition.type,
              seconds: shotSeconds(shot.transition.durationSec),
            })}
          </span>
        ) : null}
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
  const { sequence, musicWired } = useWiredInputs(id);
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
          <SoundRow id={id} data={data} musicWired={musicWired} />
        </NodeContent>
      </CanvasNode>
      <PortHandle
        type="target"
        position={Position.Left}
        id={SEQUENCE_DIRECTION_INPUT_HANDLE}
        name="direction"
        maxConnections={1}
        className="!size-3"
        style={{ top: '25%' }}
      />
      <PortHandle
        type="target"
        position={Position.Left}
        id={SEQUENCE_CLIPS_INPUT_HANDLE}
        name="clips"
        className="!size-3"
        style={{ top: '50%' }}
      />
      <PortHandle
        type="target"
        position={Position.Left}
        id={SEQUENCE_AUDIO_INPUT_HANDLE}
        name="music"
        maxConnections={1}
        className="!size-3"
        style={{ top: '75%' }}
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
