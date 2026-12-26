import type { EditorProjectV2, EditorTrack } from '@continuum/contracts';
import type { EditorCommandDraft } from '@/StudioCanvas/nodes/timeline/editorProjectV2AssemblyModel';

export type Camera = Extract<EditorTrack, { kind: 'video' }>;

export function camerasFor(project: EditorProjectV2): Camera[] {
  return project.tracks
    .filter((t): t is Camera => t.enabled && t.kind === 'video')
    .sort((a, b) => a.order - b.order);
}

export const bucketsPerSecond = 100;

// Normalized cross-correlation of short peak envelopes. A positive lag means
// the same sound is later in the master, so the other angle must start later.
export function waveformOffset(master: number[], angle: number[]): number | null {
  const n = Math.min(master.length, angle.length);
  if (n < 2 * bucketsPerSecond) return null;
  const range = Math.min(Math.floor(n / 3), 10 * bucketsPerSecond);
  const scores: number[] = [];
  let best = -1;
  let lag = 0;
  for (let shift = -range; shift <= range; shift++) {
    const count = n - Math.abs(shift);
    let x = 0,
      y = 0,
      xx = 0,
      yy = 0,
      xy = 0;
    for (let i = Math.max(0, -shift); i < Math.min(n, n - shift); i++) {
      const a = master[i + shift]!;
      const b = angle[i]!;
      x += a;
      y += b;
      xx += a * a;
      yy += b * b;
      xy += a * b;
    }
    const variance = (xx - (x * x) / count) * (yy - (y * y) / count);
    const score = variance > 1e-10 ? (xy - (x * y) / count) / Math.sqrt(variance) : 0;
    if (score > best) {
      best = score;
      lag = shift;
    }
    scores.push(score);
  }
  if (best < 0.6 || scores.some((value, i) => Math.abs(i - range - lag) > 4 && value > best - 0.08))
    return null;
  return lag / bucketsPerSecond;
}

export function positionAngle(
  camera: Camera,
  startSec: number,
  fps: number,
): EditorCommandDraft | null {
  const clip = camera.clips[0];
  if (
    !clip ||
    camera.clips.length !== 1 ||
    camera.locked ||
    clip.locked ||
    clip.reverse ||
    clip.timeRemap?.length ||
    clip.playbackRate !== 1 ||
    !Number.isFinite(startSec)
  )
    return null;
  const start = Math.round(startSec * fps) / fps;
  const trim = Math.max(0, -start);
  if (clip.durationSec - trim < 1 / fps) return null;
  return {
    commandType: 'trim_clip',
    trackId: camera.id,
    clipId: clip.id,
    timelineStartSec: Math.max(0, start),
    sourceInSec: clip.sourceInSec + trim,
    durationSec: clip.durationSec - trim,
  };
}
