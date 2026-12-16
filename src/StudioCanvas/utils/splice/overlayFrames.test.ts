import { expect, test } from 'bun:test';
import type { WrappedCanvas } from 'mediabunny';
import { createOverlayReader } from './overlayFrames';

function source() {
  const starts: number[] = [];
  let closed = 0;
  async function* frames(start: number) {
    starts.push(start);
    try {
      for (const timestamp of [0.1, 0.3, 0.35, 1, 2]) {
        yield { timestamp, duration: 0.05, canvas: {} as OffscreenCanvas } satisfies WrappedCanvas;
      }
    } finally {
      closed++;
    }
  }
  return { starts, frames, closed: () => closed };
}

test('an overlay holds the last presented frame through gaps and repeated requests', async () => {
  const video = source();
  const reader = createOverlayReader(video.frames);
  expect(await reader.frameAt(0)).toBeNull();
  const first = await reader.frameAt(0.1);
  expect(first?.timestamp).toBe(0.1);
  expect(await reader.frameAt(0.1)).toBe(first);
  expect(await reader.frameAt(0.29)).toBe(first);
  expect((await reader.frameAt(0.7))?.timestamp).toBe(0.35);
  expect((await reader.frameAt(3))?.timestamp).toBe(2);
  expect(video.starts).toEqual([0]);
  await reader.close();
  expect(video.closed()).toBe(1);
});

test('a backward seek reopens at the trim and early cleanup releases the decoder once', async () => {
  const video = source();
  const reader = createOverlayReader(video.frames);
  expect((await reader.frameAt(0.36))?.timestamp).toBe(0.35);
  expect((await reader.frameAt(0.2))?.timestamp).toBe(0.1);
  expect(video.starts).toEqual([0.36, 0.2]);
  expect(video.closed()).toBe(1);
  await reader.close();
  await reader.close();
  expect(video.closed()).toBe(2);
});

test('cancelling during a skip stops decoding and releases the iterator', async () => {
  const controller = new AbortController();
  const video = source();
  const reader = createOverlayReader(async function* (start) {
    for await (const frame of video.frames(start)) {
      controller.abort();
      yield frame;
    }
  }, controller.signal);
  await expect(reader.frameAt(1)).rejects.toThrow('Splice aborted');
  await reader.close();
  expect(video.closed()).toBe(1);
});
