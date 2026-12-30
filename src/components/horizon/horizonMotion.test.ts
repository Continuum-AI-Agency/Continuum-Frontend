import { expect, test } from 'bun:test';
import { createHorizonMotion, type MotionInput, SETTLE_AFTER_MS } from './horizonMotion';

const FRAME_MS = 16;
const REST: MotionInput = { calm: false, active: false };

function run(
  motion: ReturnType<typeof createHorizonMotion>,
  from: number,
  ms: number,
  input = REST,
) {
  let now = from;
  let result = motion.step(now, input);
  const first = result.frame.storm;
  while (now < from + ms && !result.atRest) {
    now += FRAME_MS;
    result = motion.step(now, input);
  }
  return { ...result, now, advanced: result.frame.storm - first };
}

test('the storm slows while someone types', () => {
  const free = run(createHorizonMotion(), 0, 4000).advanced;
  const calm = run(createHorizonMotion(), 0, 4000, { calm: true, active: false }).advanced;
  expect(calm).toBeLessThan(free / 2);
  expect(calm).toBeGreaterThan(0);
});

test('an idle storm comes to rest, and waking it starts it again', () => {
  const motion = createHorizonMotion();
  const idle = run(motion, 0, SETTLE_AFTER_MS * 2);
  expect(idle.atRest).toBe(true);
  expect(idle.now).toBeGreaterThan(SETTLE_AFTER_MS);
  expect(idle.now).toBeLessThan(SETTLE_AFTER_MS + 4000);

  motion.pause();
  motion.wake();
  const woken = run(motion, 60_000, 2000);
  expect(woken.atRest).toBe(false);
  expect(woken.advanced).toBeGreaterThan(0.5);
});

test('running work keeps the rim drawn in, and it relaxes to rest afterwards', () => {
  const motion = createHorizonMotion();
  const working = run(motion, 0, SETTLE_AFTER_MS * 3, { calm: false, active: true });
  expect(working.atRest).toBe(false);
  expect(working.frame.pull).toBeCloseTo(1, 2);
  motion.wake();
  const after = run(motion, working.now, SETTLE_AFTER_MS * 2);
  expect(after.atRest).toBe(true);
  expect(after.frame.pull).toBeLessThan(0.01);
});

test('a paused clock does not count the gap', () => {
  const motion = createHorizonMotion();
  const before = motion.step(0, REST).frame.storm;
  motion.pause();
  expect(motion.step(100_000, REST).frame.storm).toBe(before);
});
