import type { EditorTrack } from '@continuum/contracts';
import { Eye, EyeOff, Lock, Unlock, Volume2, VolumeX } from 'lucide-react';

export function TrackControls({
  track,
  onTrackState,
  labels,
}: {
  track: EditorTrack;
  onTrackState: (
    track: EditorTrack,
    state: { muted?: boolean; locked?: boolean; enabled?: boolean },
  ) => void;
  labels: { visibility: string; mute: string; lock: string };
}) {
  const muted = track.muted;
  const controls = [
    {
      label: labels.visibility,
      pressed: !track.enabled,
      icon: track.enabled ? Eye : EyeOff,
      action: () => onTrackState(track, { enabled: !track.enabled }),
    },
    {
      label: labels.mute,
      pressed: muted,
      icon: muted ? VolumeX : Volume2,
      action: () => onTrackState(track, { muted: !muted }),
    },
    {
      label: labels.lock,
      pressed: track.locked,
      icon: track.locked ? Lock : Unlock,
      action: () => onTrackState(track, { locked: !track.locked }),
    },
  ];
  return (
    <div className="flex shrink-0">
      {controls.map(({ label, pressed, icon: Icon, action }) => (
        <button
          key={label}
          type="button"
          aria-label={label}
          aria-pressed={pressed}
          title={label}
          className="flex size-7 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
          onClick={action}
        >
          <Icon className="size-3.5" aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}
