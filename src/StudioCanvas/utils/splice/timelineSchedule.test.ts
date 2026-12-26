import { describe, expect, it } from 'bun:test';
import { computeOutputPlacements } from '../render/transitions';
import { localSecAt, tickSec } from './frameGrid';
import { absolutePlacements, scheduleTimeline, snapshotRun } from './timelineSchedule';

const RATES = [24, 25, 30_000 / 1001, 30, 60];

const place = (...items: [startSec: number, durationSec: number, overlapInSec?: number][]) =>
  absolutePlacements(
    items.map(([startSec, durationSec, overlapInSec = 0], index) => ({
      itemId: `item-${index}`,
      startSec,
      durationSec,
      overlapInSec,
    })),
  );

const ticksOf = (runs: ReturnType<typeof scheduleTimeline>) =>
  runs.flatMap(({ ticks }) =>
    ticks ? Array.from({ length: ticks.to - ticks.from }, (_, i) => ticks.from + i) : [],
  );

const CASES: [name: string, total: number, items: Parameters<typeof place>][] = [
  ['a 4 s still (was 121 frames)', 4, [[0, 4]]],
  ['a 10 s still (was 301 frames)', 10, [[0, 10]]],
  [
    'four off-grid cuts (were 337 frames for 336 ticks)',
    11.188,
    [
      [0, 2.517],
      [2.517, 3.041],
      [5.558, 1.23],
      [6.788, 4.4],
    ],
  ],
  [
    'an off-grid crossfade (had two collisions and a hole)',
    7.65,
    [
      [0, 4],
      [3.65, 4, 0.35],
    ],
  ],
  [
    'a leading gap, a middle gap and a tail',
    9.3,
    [
      [0, 1.21],
      [1.21, 2],
      [3.21, 0.77],
      [3.98, 3],
      [6.98, 2.32],
    ],
  ],
  [
    'six-decimal thirds',
    10,
    [
      [0, 3.333333],
      [3.333333, 3.333334],
      [6.666667, 3.333333],
    ],
  ],
  [
    'seams apart by less than the editor tolerance',
    8,
    [
      [0, 4],
      [4.0009, 3.9991],
    ],
  ],
];

describe('scheduleTimeline', () => {
  for (const [name, total, items] of CASES)
    for (const fps of RATES)
      it(`draws every tick once at ${fps.toFixed(2)} fps: ${name}`, () => {
        const { placements, totalSec } = place(...items);
        expect(totalSec).toBeCloseTo(total, 6);
        const ticks = ticksOf(scheduleTimeline(placements, fps));
        const expected = Math.ceil(total * fps - 1e-3);
        expect(ticks).toEqual(Array.from({ length: expected }, (_, tick) => tick));
      });

  it('gives a clip the source clock of its tick, not of its cut', () => {
    const { placements } = place([0, 2.517], [2.517, 3]);
    const [, second] = scheduleTimeline(placements, 30);
    // 2.517 s is tick 75.51: the clip first shows at tick 76, 16.3 ms into itself.
    expect(second.ticks?.first).toBe(76);
    expect(second.ticks?.localStartSec).toBeCloseTo(76 / 30 - 2.517, 12);
  });

  it('keeps an on-grid clip clock exact, however its start was rounded', () => {
    const { placements } = place([0, 3.333333], [3.333333, 2]);
    expect(scheduleTimeline(placements, 30)[1].ticks).toMatchObject({
      first: 100,
      localStartSec: 0,
    });
  });

  it('runs one clip clock through its overlap and its solo part', () => {
    const { placements } = place([0, 4], [3.5, 4, 0.5]);
    const runs = scheduleTimeline(placements, 30);
    expect(runs.map((run) => [run.kind, run.index])).toEqual([
      ['solo', 0],
      ['overlap', 0],
      ['solo', 1],
    ]);
    const [, overlap, solo] = runs;
    if (!overlap.ticks || !solo.ticks) throw new Error('expected ticks');
    expect(localSecAt(overlap.ticks, overlap.ticks.to - 1)).toBeCloseTo(14 / 30, 12);
    expect(solo.ticks.localStartSec).toBe(0.5);
  });

  it('partitions packed placements too, so callers without start times gain the same grid', () => {
    const { placements, totalSec } = computeOutputPlacements([
      { outputDurationSec: 2.517, crossDissolveInSec: 0 },
      { outputDurationSec: 3.041, crossDissolveInSec: 0.35 },
      { outputDurationSec: 1.23, crossDissolveInSec: 0 },
    ]);
    const ticks = ticksOf(scheduleTimeline(placements, 30));
    expect(ticks).toEqual(Array.from({ length: Math.ceil(totalSec * 30) }, (_, tick) => tick));
  });

  it('leaves ticks out when there is no frame rate', () => {
    const { placements } = place([0, 4], [3.5, 4, 0.5]);
    expect(
      scheduleTimeline(placements).map((run) => [run.startSec, run.endSec, run.ticks]),
    ).toEqual([
      [0, 3.5, undefined],
      [3.5, 4, undefined],
      [4, 7.5, undefined],
    ]);
  });

  it('refuses a frame rate that is not a positive number', () => {
    const { placements } = place([0, 1]);
    for (const fps of [0, -30, Number.NaN, Number.POSITIVE_INFINITY])
      expect(() => scheduleTimeline(placements, fps)).toThrow('frame rate');
  });
});

describe('snapshotRun', () => {
  const { placements, totalSec } = place([0, 2.517], [2.517, 1.5], [3.617, 2, 0.4]);

  it('shows the frame the export shows, on both sides of every boundary', () => {
    for (const fps of RATES) {
      const runs = scheduleTimeline(placements, fps);
      for (const boundary of runs.map((run) => run.startSec))
        for (const sec of [boundary - 0.02, boundary - 1e-4, boundary, boundary + 0.02]) {
          if (sec < 0) continue;
          const snapshot = snapshotRun(runs, sec);
          if (!snapshot?.ticks) throw new Error('expected a snapshot');
          const tick = snapshot.ticks.from;
          expect(snapshot.ticks.to).toBe(tick + 1);
          expect(tickSec(tick, fps)).toBeLessThanOrEqual(sec + 1e-3);
          expect(sec).toBeLessThan(tickSec(tick + 1, fps) + 1e-9);
          const owner = runs.find(
            (run) => run.ticks && tick >= run.ticks.from && tick < run.ticks.to,
          );
          expect([snapshot.kind, snapshot.index]).toEqual([owner?.kind, owner?.index] as never);
          // The clip clock is the export's own arithmetic, not a second derivation of it.
          if (owner?.ticks)
            expect(localSecAt(snapshot.ticks, tick)).toBe(localSecAt(owner.ticks, tick));
        }
    }
  });

  it('holds the last frame up to the very end', () => {
    const runs = scheduleTimeline(placements, 30);
    const last = runs[runs.length - 1].ticks;
    expect(snapshotRun(runs, totalSec - 1e-6)?.ticks?.from).toBe((last?.to ?? 0) - 1);
  });
});

describe('absolutePlacements', () => {
  it('refuses an uncovered gap, an unexplained overlap and a length of zero', () => {
    expect(() => place([0, 2], [2.5, 1])).toThrow('"item-1" starts at 2.5s');
    expect(() => place([0, 2], [1.5, 1])).toThrow('"item-1" starts at 1.5s');
    expect(() => place([0.5, 2])).toThrow('"item-0" starts at 0.5s');
    expect(() => place([0, 0])).toThrow('positive duration');
  });

  it('refuses transitions that need more of a clip than it has', () => {
    expect(() => place([0, 2], [1.4, 1, 0.6], [1.8, 2, 0.6])).toThrow(
      '"item-1" is 1s long, shorter than its transitions (0.6s in, 0.6s out)',
    );
    expect(() => place([0, 2], [1.5, 1, 0.5], [2, 2, 0.5])).not.toThrow();
  });
});
