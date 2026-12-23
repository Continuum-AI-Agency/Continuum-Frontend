'use client';

import type { EditorProjectV2 } from '@continuum/contracts';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { getWaveform } from '@/StudioCanvas/nodes/timeline/mediaThumbs';
import {
  type PlayheadStore,
  useSettledPlayhead,
} from '@/StudioCanvas/nodes/timeline/workspace/playheadStore';
import type { EditBuild } from '@/StudioCanvas/nodes/timeline/workspace/timelineEdits';
import { bucketsPerSecond, type Camera, camerasFor, positionAngle, waveformOffset } from './sync';

function AnglePreview({ url, time }: { url: string; time: number }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    const seek = () => {
      video.currentTime = Math.max(0, time);
    };
    if (video.readyState >= 1) seek();
    else video.addEventListener('loadedmetadata', seek);
    return () => video.removeEventListener('loadedmetadata', seek);
  }, [url, time]);
  return (
    <video
      ref={ref}
      muted
      playsInline
      preload="metadata"
      className="aspect-video w-full bg-black object-contain"
      src={url}
    />
  );
}

export function MulticamPanel({
  project,
  urls,
  store,
  onEdit,
}: {
  project: EditorProjectV2;
  urls: ReadonlyMap<string, string>;
  store: PlayheadStore;
  onEdit: (build: EditBuild) => void;
}) {
  const t = useTranslations('studio');
  const time = useSettledPlayhead(store);
  const cameras = camerasFor(project);
  const fps = project.frameRate.numerator / project.frameRate.denominator;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const current = useRef(0);
  useEffect(() => {
    setBusy(false);
    setError(false);
    return () => {
      current.current++;
    };
  }, [project.fingerprint]);

  if (cameras.length < 2 || cameras.length > 4)
    return <p className="p-3 text-sm">{t('cameraSetup')}</p>;
  const master = cameras[0]!;
  const single = cameras.every(
    (c) =>
      c.clips.length === 1 &&
      !!urls.get(c.clips[0]!.id) &&
      !c.clips[0]!.reverse &&
      !c.clips[0]!.timeRemap?.length &&
      c.clips[0]!.playbackRate === 1,
  );
  function shift(camera: Camera, start: number) {
    const command = positionAngle(camera, start, fps);
    if (command)
      onEdit((p) =>
        p.fingerprint === project.fingerprint
          ? { label: t('cameraAlign'), forward: [command] }
          : null,
      );
  }

  async function sync(camera: Camera) {
    const generation = ++current.current;
    setBusy(true);
    setError(false);
    try {
      const first = master.clips[0]!;
      const seconds = Math.floor(Math.min(30, first.durationSec, camera.clips[0]!.durationSec));
      if (seconds < 2) return setError(true);
      const [a, b] = await Promise.all(
        [master, camera].map((track) => {
          const clip = track.clips[0]!;
          return getWaveform(
            urls.get(clip.id)!,
            seconds * bucketsPerSecond,
            clip.sourceInSec,
            clip.sourceInSec + seconds,
          );
        }),
      );
      if (generation !== current.current) return;
      const offset = waveformOffset(a!, b!);
      if (offset === null) setError(true);
      else shift(camera, first.timelineStartSec + offset);
    } catch {
      if (generation === current.current) setError(true);
    } finally {
      if (generation === current.current) setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-3 overflow-y-auto p-3 text-xs">
      <p>{t('cameraHint', { name: master.name })}</p>
      {error && <p role="alert">{t('cameraNoSync')}</p>}
      {cameras.map((camera, i) => {
        const clip = camera.clips.find(
          (c) => c.timelineStartSec <= time && time < c.timelineStartSec + c.durationSec,
        );
        const url = clip && urls.get(clip.id);
        const first = camera.clips[0];
        return (
          <div key={camera.id} className="space-y-1">
            <button
              type="button"
              className="w-full rounded-md border p-1 text-left hover:bg-accent disabled:opacity-60"
              disabled={busy || !clip || !url}
              onClick={() => {
                const timeSec = store.getSec();
                store.pause();
                onEdit((p) =>
                  p.fingerprint === project.fingerprint
                    ? {
                        label: t('cameraTake', { name: camera.name }),
                        forward: [{ commandType: 'switch_camera', trackId: camera.id, timeSec }],
                      }
                    : null,
                );
              }}
            >
              {clip && url && (
                <AnglePreview
                  url={url}
                  time={clip.sourceInSec + (time - clip.timelineStartSec) * clip.playbackRate}
                />
              )}
              <span className="block truncate p-1">
                {i + 1} · {t('cameraTake', { name: camera.name })}
              </span>
            </button>
            {i > 0 && single && first && !camera.locked && !first.locked && (
              <div className="flex flex-wrap gap-1">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void sync(camera)}
                >
                  {t('cameraAlign')}
                </Button>
                {[-1, 1].map((d) => (
                  <Button
                    key={d}
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => shift(camera, first.timelineStartSec + d / fps)}
                  >
                    {d > 0 ? '+1' : '−1'} f
                  </Button>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
