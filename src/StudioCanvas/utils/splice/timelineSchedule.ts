import type { OutputPlacement } from '../render/transitions';
import { type TickRun, tickAt, ticksWithin } from './frameGrid';

// Where each main-track item sits on the output, and which output ticks each stretch draws.

/** Clips this close count as touching; the editor's own geometry checks use the same slack. */
const SEAM_TOLERANCE_SEC = 0.001;

export type AbsoluteItem = {
  itemId: string;
  startSec: number;
  durationSec: number;
  /** How much of this item's head plays over the item before it. */
  overlapInSec: number;
};

/**
 * Placements for items that carry their own start time. The items must tile the timeline: a gap
 * is an item too (the background still), so a hole or an unexplained overlap is a caller's bug
 * and fails here rather than moving a clip.
 */
export function absolutePlacements(items: AbsoluteItem[]): {
  placements: OutputPlacement[];
  totalSec: number;
} {
  let endSec = 0;
  for (const [index, item] of items.entries()) {
    if (!(item.durationSec > 0))
      throw new Error(`Timeline item "${item.itemId}" needs a positive duration.`);
    const expectedSec = endSec - (index === 0 ? 0 : item.overlapInSec);
    if (!(Math.abs(item.startSec - expectedSec) <= SEAM_TOLERANCE_SEC))
      throw new Error(
        `Timeline item "${item.itemId}" starts at ${item.startSec}s, but the picture before it ends at ${expectedSec}s.`,
      );
    const overlapOutSec = items[index + 1]?.overlapInSec ?? 0;
    const overlapInSec = index === 0 ? 0 : item.overlapInSec;
    if (overlapInSec + overlapOutSec > item.durationSec + SEAM_TOLERANCE_SEC)
      throw new Error(
        `Timeline item "${item.itemId}" is ${item.durationSec}s long, shorter than its transitions (${overlapInSec}s in, ${overlapOutSec}s out).`,
      );
    endSec = item.startSec + item.durationSec;
  }
  const placements = items.map((item, index): OutputPlacement => {
    const next = items[index + 1];
    const inOverlapSec = index === 0 ? 0 : item.overlapInSec;
    const soloStartSec = index === 0 ? 0 : item.startSec + inOverlapSec;
    return {
      outputStartSec: item.startSec,
      outputDurationSec: item.durationSec,
      inOverlapSec,
      outOverlapSec: next?.overlapInSec ?? 0,
      soloStartSec,
      // The next item's start is the seam, so sub-millisecond slack never opens a hole.
      soloEndSec: Math.max(soloStartSec, next ? next.startSec : endSec),
    };
  });
  return { placements, totalSec: endSec };
}

export type TimelineRun = {
  /** `solo`: the item alone. `overlap`: the item going out under the next one coming in. */
  kind: 'solo' | 'overlap';
  index: number;
  startSec: number;
  endSec: number;
  /** Absent when the render has no frame rate and follows its sources' own cadence. */
  ticks?: TickRun;
};

/** The stretches to draw in time order. With a frame rate their ticks partition the output. */
export function scheduleTimeline(placements: OutputPlacement[], fps?: number): TimelineRun[] {
  const runs: TimelineRun[] = [];
  const push = (
    kind: TimelineRun['kind'],
    index: number,
    startSec: number,
    endSec: number,
    localAtStartSec: number,
  ) => {
    if (fps === undefined) {
      if (endSec > startSec) runs.push({ kind, index, startSec, endSec });
      return;
    }
    const ticks = ticksWithin(startSec, endSec, fps, localAtStartSec);
    // A stretch shorter than a frame can fall between two ticks; it then draws nothing.
    if (ticks.to > ticks.from) runs.push({ kind, index, startSec, endSec, ticks });
  };
  for (const [index, place] of placements.entries()) {
    push('solo', index, place.soloStartSec, place.soloEndSec, place.inOverlapSec);
    const next = placements[index + 1];
    if (next && place.outOverlapSec > 0)
      push('overlap', index, place.soloEndSec, next.soloStartSec, 0);
  }
  return runs;
}

/** The one stretch, cut to the one tick, that the export shows at `sec`. */
export function snapshotRun(runs: TimelineRun[], sec: number): TimelineRun | undefined {
  for (const run of runs) {
    if (!run.ticks) continue;
    // A time after the last tick still shows the last frame.
    const last = runs[runs.length - 1].ticks;
    const tick = Math.min(tickAt(sec, run.ticks.fps), (last?.to ?? 1) - 1);
    if (tick >= run.ticks.from && tick < run.ticks.to)
      return { ...run, ticks: { ...run.ticks, from: tick, to: tick + 1 } };
  }
  return undefined;
}
