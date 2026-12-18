import { expect, test } from 'bun:test';
import { appendOverlapTransition } from './crossDissolve';

function transition(firstFrameSec = 0) {
  const batches: number[][] = [];
  const singles: number[] = [];
  const encoded: number[] = [];
  let closed = 0;
  class CanvasSink {
    async getCanvas(time: number) {
      singles.push(time);
      return null;
    }
    async *canvasesAtTimestamps(times: Iterable<number>) {
      const batch = [...times];
      batches.push(batch);
      try {
        for (const _ of batch) yield null;
      } finally {
        closed++;
      }
    }
  }
  type Params = Parameters<typeof appendOverlapTransition>[0];
  const clip = {
    kind: 'video' as const,
    input: {
      getPrimaryVideoTrack: async () => ({
        getFirstTimestamp: async () => firstFrameSec,
        getCodedWidth: () => 16,
        getCodedHeight: () => 16,
      }),
    } as unknown as import('mediabunny').Input,
    range: { startSec: 2, endSec: 6, durationSec: 4 },
    speed: 2,
    outputDurationSec: 2,
    muteAudio: true,
  };
  const params: Params = {
    mb: { CanvasSink } as unknown as Params['mb'],
    ctx: { fillRect() {} } as unknown as Params['ctx'],
    videoSource: { add: async (t: number) => encoded.push(t) } as unknown as Params['videoSource'],
    targetWidth: 16,
    targetHeight: 16,
    type: 'crossDissolve',
    incoming: { ...clip, speed: 0.5, outputDurationSec: 8 },
    outgoing: clip,
    overlapOutputSec: 0.1,
    outputStart: 1,
  };
  return { params, batches, singles, encoded, closed: () => closed };
}

test('an overlap batches each trimmed clip at its own speed and preserves empty frames', async () => {
  const t = transition();
  await appendOverlapTransition(t.params);
  expect(t.encoded).toEqual([1, 1 + 1 / 30, 1 + 2 / 30]);
  expect(t.singles).toEqual([]);
  expect(t.batches).toEqual([
    [5.8, 5.866666666666666, 5.933333333333334],
    [2, 2 + 1 / 60, 2 + 2 / 60],
  ]);
  expect(t.closed()).toBe(2);
});

test('overlap batches honor a reverse clock and repeat the first frame through a lead-in', async () => {
  const t = transition(2.02);
  const { outgoing } = t.params;
  if (outgoing.kind !== 'video') throw new Error('expected a video fixture');
  outgoing.clock = { durationSec: 2, sourceInSec: 2, playbackRate: 2, reverse: true };
  await appendOverlapTransition(t.params);
  expect(t.batches[0][0]).toBeCloseTo(2 + 2 / 30, 8);
  expect(t.batches[0][2]).toBeCloseTo(2.2, 8);
  expect(t.batches[1]).toEqual([2.02, 2 + 2 / 60]);
  expect(t.encoded).toHaveLength(3);
});

test('a snapshot reads only the requested instant without encoding', async () => {
  const t = transition();
  await appendOverlapTransition({ ...t.params, frameTimeSec: 1.05 });
  expect(t.singles).toEqual([5.9, 2.025]);
  expect(t.batches).toEqual([]);
  expect(t.encoded).toEqual([]);
});

test('a failed encode closes both transition readers', async () => {
  const t = transition();
  t.params.videoSource.add = async () => {
    throw new Error('encode failed');
  };
  await expect(appendOverlapTransition(t.params)).rejects.toThrow('encode failed');
  expect(t.closed()).toBe(2);
});
