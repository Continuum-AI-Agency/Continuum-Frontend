'use client';

import { type EditorProjectV2, type EditorTrack, editorClipIsRetimed } from '@continuum/contracts';
import { useTranslations as useUiTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useToast } from '@/components/ui/ToastProvider';
import { useUiErrorMessage } from '@/i18n/errors';
import { headFadeFor, tailFadeFor } from '../../utils/render/transitions';
import {
  editorAudioTracks,
  nestedAudioClips,
  nestedAudioSources,
  resolveTimelineAudioEnvelope,
  volumeKeyframesOf,
} from '../../utils/splice/timelineAudioEnvelope';
import type {
  TimelinePreviewAudioEvent,
  TimelinePreviewAudioPlan,
} from './timelineAudioPreviewPlan';
import type { TimelineAudioPreviewController } from './useTimelineAudioPreview';
import type { TimelineLayout } from './useTimelineEditorModel';
import { TimelineWebAudioPreviewEngine } from './webAudioPreviewEngine';

type VideoTrack = Extract<EditorTrack, { kind: 'video' }>;
type AudioTrack = Extract<EditorTrack, { kind: 'audio' }>;

function exactSourceKey(clip: VideoTrack['clips'][number] | AudioTrack['clips'][number]): string {
  const source = clip.source;
  if (source.sourceType === 'library_asset') {
    return `${source.assetId}:${source.renditionId ?? 'unpinned'}`;
  }
  return `${clip.id}:${source.sourceType}`;
}

export function editorProjectV2AudioClipIds(project: EditorProjectV2): string[] {
  const tracks = editorAudioTracks(project);
  const videoIds = tracks
    .filter((track): track is VideoTrack => track.kind === 'video')
    .flatMap((track) =>
      track.clips.filter((clip) => clip.enabled && clip.audioEnabled).map((clip) => clip.id),
    );
  const audioIds = tracks
    .filter((track): track is AudioTrack => track.kind === 'audio')
    .flatMap((track) =>
      track.clips.filter((clip) => clip.enabled && !clip.muted).map((clip) => clip.id),
    );
  return [
    ...new Set([
      ...videoIds,
      ...audioIds,
      ...nestedAudioSources(project).map((item) => item.child.id),
    ]),
  ];
}

/** A clip that can never be heard: zero gain and no volume keys that lift it. */
const silent = (gain: number | undefined, keys: readonly { value: number }[]): boolean =>
  gain === 0 && keys.every((key) => key.value <= 0);

export function buildEditorProjectV2AudioPreviewPlan(input: {
  project: EditorProjectV2;
  layout: TimelineLayout;
  mediaByClipId: ReadonlyMap<string, Blob | string>;
}): TimelinePreviewAudioPlan {
  const events: TimelinePreviewAudioEvent[] = [];
  const tracks = editorAudioTracks(input.project);
  const videoTracks = tracks.filter((track): track is VideoTrack => track.kind === 'video');
  const videoById = new Map(
    videoTracks.flatMap((track) => track.clips.map((clip) => [clip.id, clip])),
  );

  for (let index = 0; index < input.layout.clips.length; index += 1) {
    const placement = input.layout.clips[index];
    const clip = videoById.get(placement.item.id);
    const media = input.mediaByClipId.get(placement.item.id);
    // ponytail: the preview's Web Audio scheduler plays a clip at one constant rate, so a
    // reversed or speed-ramped clip is silent here; the export mixes its varispeed audio.
    if (!clip?.enabled || !clip.audioEnabled || !media || editorClipIsRetimed(clip)) continue;
    const previous = input.layout.clips[index - 1];
    const next = input.layout.clips[index + 1];
    const inOverlapSec = previous
      ? Math.max(0, previous.startSec + previous.durationSec - placement.startSec)
      : 0;
    const outOverlapSec = next
      ? Math.max(0, placement.startSec + placement.durationSec - next.startSec)
      : 0;
    const envelope = resolveTimelineAudioEnvelope({
      gain: clip.volume,
      audioFadeClock: clip.audioFadeClock,
      manualFadeInSec: clip.fadeInSec,
      manualFadeOutSec: clip.fadeOutSec,
      transitionFadeInSec: Math.max(
        inOverlapSec,
        headFadeFor(placement.item.transition, index === 0)?.durationSec ?? 0,
      ),
      transitionFadeOutSec: Math.max(
        outOverlapSec,
        tailFadeFor(next?.item.transition)?.durationSec ?? 0,
      ),
    });
    const volumeKeyframes = volumeKeyframesOf(clip.keyframes);
    if (silent(envelope.gain, volumeKeyframes)) continue;
    events.push({
      id: clip.id,
      sourceKey: exactSourceKey(clip),
      sourceNodeId: clip.id,
      kind: 'base',
      media,
      outputStartSec: placement.startSec,
      outputEndSec: placement.startSec + placement.durationSec,
      sourceStartSec: clip.sourceInSec,
      sourceEndSec: clip.sourceInSec + placement.durationSec * clip.playbackRate,
      playbackRate: clip.playbackRate,
      volumeKeyframes,
      keyframeOffsetSec: clip.keyframeOffsetSec,
      ...envelope,
    });
  }

  const audioTracks = tracks.filter((track): track is AudioTrack => track.kind === 'audio');
  for (const clip of audioTracks.flatMap((track) => track.clips)) {
    const media = input.mediaByClipId.get(clip.id);
    if (!clip.enabled || clip.muted || !media) continue;
    const volumeKeyframes = volumeKeyframesOf(clip.keyframes);
    if (silent(clip.volume, volumeKeyframes)) continue;
    events.push({
      id: clip.id,
      sourceKey: exactSourceKey(clip),
      sourceNodeId: clip.id,
      kind: 'audio',
      media,
      outputStartSec: clip.timelineStartSec,
      outputEndSec: clip.timelineStartSec + clip.durationSec,
      sourceStartSec: clip.sourceInSec,
      sourceEndSec: clip.sourceInSec + clip.durationSec * clip.playbackRate,
      playbackRate: clip.playbackRate,
      ...resolveTimelineAudioEnvelope({
        gain: clip.volume,
        audioFadeClock: clip.audioFadeClock,
        manualFadeInSec: clip.fadeInSec,
        manualFadeOutSec: clip.fadeOutSec,
      }),
      ...(volumeKeyframes.length > 0
        ? { volumeKeyframes, keyframeOffsetSec: clip.keyframeOffsetSec }
        : {}),
    });
  }

  for (const item of nestedAudioClips(input.project)) {
    const media = input.mediaByClipId.get(item.sourceClipId);
    if (!media) continue;
    const clip = item.clock;
    events.push({
      id: item.id,
      sourceKey: exactSourceKey(clip),
      sourceNodeId: item.sourceClipId,
      kind: 'audio',
      media,
      outputStartSec: item.outputStartSec,
      outputEndSec: item.outputStartSec + clip.durationSec,
      sourceStartSec: item.sourceStartSec,
      sourceEndSec: item.sourceEndSec,
      playbackRate: item.playbackRate,
      volumeKeyframes: volumeKeyframesOf(clip.keyframes),
      keyframeOffsetSec: clip.keyframeOffsetSec,
      groupVolumeKeyframes: item.groupVolumeKeyframes,
      groupKeyframeOffsetSec: item.groupKeyframeOffsetSec,
      ...resolveTimelineAudioEnvelope({
        gain: clip.volume,
        audioFadeClock: clip.audioFadeClock,
        manualFadeInSec: clip.fadeInSec,
        manualFadeOutSec: clip.fadeOutSec,
      }),
    });
  }
  return {
    events: events.sort(
      (left, right) =>
        left.outputStartSec - right.outputStartSec || left.id.localeCompare(right.id),
    ),
    totalDurationSec: input.layout.totalSec,
  };
}

export function useEditorProjectV2AudioPreview(input: {
  project: EditorProjectV2;
  layout: TimelineLayout;
  exactUrls: ReadonlyMap<string, string>;
}): TimelineAudioPreviewController {
  const translateUi = useUiTranslations('studio');

  const uiErrorText = useUiErrorMessage();

  const { project, layout, exactUrls } = input;
  const { show } = useToast();
  const engineRef = useRef<TimelineWebAudioPreviewEngine | null>(null);
  const requestRef = useRef(0);
  const [status, setStatus] = useState<TimelineAudioPreviewController['status']>('idle');
  const [error, setError] = useState<string>();
  const clipIds = useMemo(() => editorProjectV2AudioClipIds(project), [project]);

  const ensureEngine = useCallback(() => {
    if (!engineRef.current) engineRef.current = new TimelineWebAudioPreviewEngine();
    return engineRef.current;
  }, []);

  const play = useCallback(
    async (fromTimelineSec: number): Promise<boolean> => {
      const request = ++requestRef.current;
      const engine = ensureEngine();
      if (!engine.isSupported()) return false;
      const failed = (cause: unknown) => {
        if (request !== requestRef.current) return;
        const message = uiErrorText(cause);
        setStatus('failed');
        setError(message);
        show({
          title: translateUi('audio_preview_unavailable_50b16803'),
          description: translateUi('value0_video_playback_will_continue_3323155e', {
            value0: String(message),
          }),
          variant: 'warning',
        });
      };
      setStatus('loading');
      setError(undefined);
      try {
        // URLs, not bytes: the engine reads each clip's audio by HTTP range and keeps what it
        // decoded per URL and source range, so an edit never downloads the clips again.
        const plan = buildEditorProjectV2AudioPreviewPlan({
          project,
          layout,
          mediaByClipId: exactUrls,
        });
        if (plan.events.length === 0) {
          setStatus('idle');
          return false;
        }
        const started = await engine.play(plan, fromTimelineSec, failed);
        if (request !== requestRef.current) return false;
        setStatus(started ? 'playing' : 'idle');
        return started;
      } catch (cause) {
        failed(cause);
        return false;
      }
    },
    [ensureEngine, exactUrls, layout, project, show, uiErrorText, translateUi],
  );
  const pause = useCallback(() => {
    requestRef.current += 1;
    const time = engineRef.current?.pause() ?? null;
    setStatus('idle');
    return time;
  }, []);
  const stop = useCallback(() => {
    requestRef.current += 1;
    engineRef.current?.stop();
    setStatus('idle');
  }, []);
  const currentTimelineTime = useCallback(
    () => engineRef.current?.currentTimelineTime() ?? null,
    [],
  );

  useEffect(
    () => () => {
      requestRef.current += 1;
      const engine = engineRef.current;
      engineRef.current = null;
      if (engine) void engine.dispose();
    },
    [],
  );

  const enabled =
    clipIds.some((clipId) => exactUrls.has(clipId)) &&
    (typeof globalThis.AudioContext !== 'undefined' || engineRef.current?.isSupported() === true);
  return useMemo(
    () => ({
      enabled,
      active: status === 'playing',
      status,
      ...(error ? { error } : {}),
      play,
      pause,
      stop,
      currentTimelineTime,
    }),
    [currentTimelineTime, enabled, error, pause, play, status, stop],
  );
}
