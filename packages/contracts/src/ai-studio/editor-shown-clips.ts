import type { EditorClip, EditorProjectV2 } from './editor-project-v2';
import { nestedChildTimeSec, resolveNestedSequence } from './motion-nested';

// Which clips are on screen at an instant. The compositor draws by this rule and the Backend picks
// a frame request's sources by it, so a source left out is one the frame does not need.

/** Slack, in ticks, for times the Backend stores with six decimals (10/3 s as 3.333333). */
export const EDITOR_TICK_TOLERANCE = 1e-3;

/** The output tick on screen at `sec`. */
export const editorTickAt = (sec: number, fps: number): number =>
  Math.floor(sec * fps + EDITOR_TICK_TOLERANCE);

/** How early a tick may read a start time and still count as on it. */
export const editorTickGraceSec = (fps: number): number => EDITOR_TICK_TOLERANCE / fps;

/** Whether a layer that starts at `startSec` and lasts `durationSec` shows at `sec`. */
export function editorSpanShowsAt(
  startSec: number,
  durationSec: number,
  sec: number,
  graceSec: number,
): boolean {
  const intoSec = sec + graceSec - startSec;
  return intoSec >= 0 && intoSec < durationSec;
}

/**
 * The clips the export's frame at `timeSec` shows, nested ones included: both sides of an overlap
 * transition, every layer above, no sound. The frame is the one tick on screen then, so the clips
 * are read at that tick, not at `timeSec`.
 */
export function editorClipIdsShownAt(project: EditorProjectV2, timeSec: number): Set<string> {
  const { numerator, denominator } = project.exportSettings.frameRate;
  const fps = numerator / denominator;
  // A time after the last tick still shows the last frame.
  const lastTick = Math.ceil(project.durationSec * fps - EDITOR_TICK_TOLERANCE) - 1;
  const frameSec = Math.min(editorTickAt(timeSec, fps), lastTick) / fps;
  const frameGraceSec = editorTickGraceSec(fps);

  const shown = new Set<string>();
  const shownClips = (tracks: EditorProjectV2['tracks'], sec: number, graceSec: number) =>
    tracks
      .filter((track) => track.enabled && track.kind !== 'audio')
      .flatMap((track): EditorClip[] => track.clips)
      .filter(
        (clip) =>
          clip.enabled && editorSpanShowsAt(clip.timelineStartSec, clip.durationSec, sec, graceSec),
      );
  for (const clip of shownClips(project.tracks, frameSec, frameGraceSec)) {
    shown.add(clip.id);
    if (clip.kind !== 'nested_sequence') continue;
    const nested = resolveNestedSequence(project, clip);
    if (!nested) continue;
    const childSec = nestedChildTimeSec(
      clip,
      nested.durationSec,
      Math.max(frameSec, clip.timelineStartSec),
    );
    const childGraceSec = frameGraceSec * clip.playbackRate;
    for (const child of shownClips(nested.tracks, childSec, childGraceSec)) shown.add(child.id);
  }
  return shown;
}
