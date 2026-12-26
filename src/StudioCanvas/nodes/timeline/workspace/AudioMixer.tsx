'use client';

import type { EditorAudioClip, EditorProjectV2, EditorVideoClip } from '@continuum/contracts';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { SliderField } from '@/components/ui/slider-field';
import { volumeKeyframesOf } from '../../../utils/splice/timelineAudioEnvelope';
import { trackIsMuted } from './EditTimeline';
import { type PlayheadStore, useSettledPlayhead } from './playheadStore';
import { type EditBuild, findClip, mainVideoTrack, trackStateEdit } from './timelineEdits';

function Gain({
  clip,
  onEdit,
  disabled,
}: {
  clip: EditorVideoClip | EditorAudioClip;
  onEdit: (edit: EditBuild) => void;
  disabled: boolean;
}) {
  const t = useTranslations('studio');
  const [draft, setDraft] = useState<number>();
  const label = clip.name ?? clip.id;
  if (volumeKeyframesOf(clip.keyframes).length)
    return (
      <p className="truncate">
        {label} · {t('mixAutomation')}
      </p>
    );
  return (
    <SliderField
      label={label + ' %'}
      disabled={disabled || clip.locked}
      min={0}
      max={400}
      step={1}
      value={draft ?? Math.round((clip.volume ?? 1) * 100)}
      onChange={setDraft}
      onCommit={(value) => {
        setDraft(undefined);
        onEdit((current) => {
          const ref = findClip(current, clip.id);
          if (
            !ref ||
            ref.clip.locked ||
            ref.track.locked ||
            (ref.clip.kind !== 'video' && ref.clip.kind !== 'audio') ||
            volumeKeyframesOf(ref.clip.keyframes).length
          )
            return null;
          return {
            label: t('gain_4e125a3e'),
            forward: [
              {
                commandType: 'upsert_clip',
                trackId: ref.track.id,
                clip: { ...ref.clip, volume: value / 100 },
              },
            ],
          };
        });
      }}
    />
  );
}

export function AudioMixer({
  project,
  store,
  onEdit,
}: {
  project: EditorProjectV2;
  store: PlayheadStore;
  onEdit: (build: EditBuild) => void;
}) {
  const t = useTranslations('studio');
  const time = useSettledPlayhead(store);
  const primary = mainVideoTrack(project);
  const tracks = project.tracks.filter(
    (track) =>
      track.enabled &&
      (track === primary || track.kind === 'audio' || track.kind === 'nested_sequence'),
  );
  return (
    <div className="space-y-3 p-3 text-xs">
      <p>{t('mixHint')}</p>
      {tracks.map((track) => {
        const muted = trackIsMuted(track);
        const clips: Array<EditorVideoClip | EditorAudioClip> =
          track.kind === 'video' || track.kind === 'audio' ? track.clips : [];
        return (
          <section key={track.id} className="space-y-2 border-t pt-2" aria-label={track.name}>
            <div className="flex items-center gap-1">
              <strong className="mr-auto truncate">{track.name}</strong>
              <Button
                size="sm"
                variant="outline"
                aria-pressed={muted}
                disabled={track.locked}
                onClick={() =>
                  onEdit((current) => trackStateEdit(current, track.id, { muted: !muted }))
                }
              >
                {t('mute_8dd6857b')}
              </Button>
              <Button
                size="sm"
                variant="outline"
                aria-pressed={track.solo}
                disabled={track.locked || (muted && !track.solo)}
                onClick={() =>
                  onEdit({
                    label: t('mixSolo'),
                    forward: [
                      { commandType: 'set_track_state', trackId: track.id, solo: !track.solo },
                    ],
                  })
                }
              >
                {t('mixSolo')}
              </Button>
            </div>
            {clips
              .filter(
                (c) =>
                  c.enabled &&
                  time >= c.timelineStartSec &&
                  time < c.timelineStartSec + c.durationSec,
              )
              .map((c) => (
                <Gain
                  key={c.id}
                  clip={c}
                  disabled={
                    track.locked || muted || (c.kind === 'audio' ? c.muted : !c.audioEnabled)
                  }
                  onEdit={onEdit}
                />
              ))}
          </section>
        );
      })}
    </div>
  );
}
