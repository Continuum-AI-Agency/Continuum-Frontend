import { afterEach, beforeEach, expect, mock, spyOn, test } from 'bun:test';
import { openHorizonSession } from './horizonSession';
import type { HorizonStage, StageOptions } from './horizonStage';

const realMatchMedia = window.matchMedia;
const realIdle = Object.getOwnPropertyDescriptor(window, 'requestIdleCallback');
const realCancelIdle = Object.getOwnPropertyDescriptor(window, 'cancelIdleCallback');
const realGpu = Object.getOwnPropertyDescriptor(navigator, 'gpu');
let reduced = false;
let idle: (() => unknown) | undefined;
let motionListeners = new Set<() => void>();
let warn: ReturnType<typeof spyOn>;

function restore(target: object, key: string, descriptor?: PropertyDescriptor) {
  if (descriptor) Object.defineProperty(target, key, descriptor);
  else Reflect.deleteProperty(target, key);
}
const define = (target: object, key: string, value: unknown) =>
  Object.defineProperty(target, key, { configurable: true, writable: true, value });

beforeEach(() => {
  reduced = false;
  idle = undefined;
  motionListeners = new Set();
  warn = spyOn(console, 'warn').mockImplementation(() => undefined);
  define(navigator, 'gpu', {});
  define(window, 'requestIdleCallback', (run: () => unknown) => {
    idle = run;
    return 1;
  });
  define(window, 'cancelIdleCallback', () => {
    idle = undefined;
  });
  window.matchMedia = (() => ({
    get matches() {
      return reduced;
    },
    addEventListener: (_type: string, listener: () => void) => motionListeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => motionListeners.delete(listener),
  })) as unknown as typeof window.matchMedia;
});

afterEach(() => {
  warn.mockRestore();
  window.matchMedia = realMatchMedia;
  restore(window, 'requestIdleCallback', realIdle);
  restore(window, 'cancelIdleCallback', realCancelIdle);
  restore(navigator, 'gpu', realGpu);
});

function open(start?: () => Promise<HorizonStage>) {
  const stage = {
    setActive: mock((_active: boolean) => undefined),
    dispose: mock(() => undefined),
  };
  let options: StageOptions | undefined;
  const startStage = mock(async (given: StageOptions): Promise<HorizonStage> => {
    options = given;
    return start ? start() : stage;
  });
  const onLiveChange = mock((_live: boolean) => undefined);
  const session = openHorizonSession(
    {
      canvas: document.createElement('canvas'),
      panel: document.createElement('section'),
      quiet: [null, null],
      onLiveChange,
    },
    startStage,
  );
  return { stage, startStage, onLiveChange, session, options: () => options };
}

function setReduced(next: boolean) {
  reduced = next;
  for (const listener of [...motionListeners]) listener();
}

test('it waits for an idle browser, then passes on the work already running', async () => {
  const { session, startStage, stage } = open();
  session.setActive(true);
  expect(startStage).not.toHaveBeenCalled();
  await idle?.();
  expect(startStage).toHaveBeenCalledTimes(1);
  expect(stage.setActive).toHaveBeenLastCalledWith(true);
});

test('without WebGPU it never starts', () => {
  Reflect.deleteProperty(navigator, 'gpu');
  const { session } = open();
  expect(idle).toBeUndefined();
  session.setActive(true);
  session.dispose();
});

test('reduced motion keeps the still, and the setting is followed while the page is open', async () => {
  reduced = true;
  const { startStage, stage, onLiveChange } = open();
  expect(idle).toBeUndefined();
  setReduced(false);
  await idle?.();
  expect(startStage).toHaveBeenCalledTimes(1);
  setReduced(true);
  expect(stage.dispose).toHaveBeenCalledTimes(1);
  expect(onLiveChange).toHaveBeenLastCalledWith(false);
});

test('closing before idle cancels the start and stops following the setting', () => {
  const { session, startStage } = open();
  session.dispose();
  expect(idle).toBeUndefined();
  expect(motionListeners.size).toBe(0);
  expect(startStage).not.toHaveBeenCalled();
});

test('a stage that arrives after closing is disposed and never shown', async () => {
  const late = { setActive: mock(() => undefined), dispose: mock(() => undefined) };
  const arrival = Promise.withResolvers<HorizonStage>();
  const { session, onLiveChange, options } = open(() => arrival.promise);
  const starting = idle?.();
  session.dispose();
  arrival.resolve(late);
  await starting;
  options()?.onLive();
  expect(late.dispose).toHaveBeenCalledTimes(1);
  expect(onLiveChange).not.toHaveBeenCalledWith(true);
});

test('a failure goes back to the still', async () => {
  const { onLiveChange, options } = open();
  await idle?.();
  options()?.onLive();
  expect(onLiveChange).toHaveBeenLastCalledWith(true);
  options()?.onFailure(new Error('device lost'));
  expect(onLiveChange).toHaveBeenLastCalledWith(false);
  expect(warn).toHaveBeenCalledTimes(1);
});

test('a start that throws is reported and leaves the still', async () => {
  const { onLiveChange } = open(async () => {
    throw new Error('no adapter');
  });
  await idle?.();
  expect(onLiveChange).not.toHaveBeenCalledWith(true);
  expect(warn).toHaveBeenCalledTimes(1);
});
