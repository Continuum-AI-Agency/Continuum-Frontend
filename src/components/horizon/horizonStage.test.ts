import { afterEach, beforeEach, expect, mock, test } from 'bun:test';
import { SETTLE_AFTER_MS } from './horizonMotion';
import { startHorizon } from './horizonStage';

// The browser clock, the resize observer and the GPU are stand-ins; the picture itself is tested on
// a real adapter in horizon.test.ts.
const real = {
  raf: globalThis.requestAnimationFrame,
  caf: globalThis.cancelAnimationFrame,
  observer: globalThis.ResizeObserver,
};
let frames = new Map<number, FrameRequestCallback>();
let nextHandle = 1;
let now = 0;
let hidden = false;
let resized: () => void = () => undefined;
const disconnect = mock(() => undefined);
let stop: () => void = () => undefined;

function advance(ms: number) {
  for (const end = now + ms; now < end; ) {
    now += 16;
    const due = [...frames.values()];
    frames.clear();
    for (const frame of due) frame(now);
  }
}
/** Lets the GPU stand-in report its frames finished. */
async function play(ms: number) {
  for (let spent = 0; spent < ms; spent += 16) {
    advance(16);
    await Promise.resolve();
    await Promise.resolve();
  }
}

beforeEach(() => {
  frames = new Map();
  now = 0;
  hidden = false;
  disconnect.mockClear();
  globalThis.requestAnimationFrame = (frame) => {
    frames.set(nextHandle, frame);
    return nextHandle++;
  };
  globalThis.cancelAnimationFrame = (handle) => void frames.delete(handle);
  globalThis.ResizeObserver = class {
    constructor(callback: ResizeObserverCallback) {
      resized = () => callback([], this as unknown as ResizeObserver);
    }
    observe() {}
    unobserve() {}
    disconnect = disconnect;
  } as unknown as typeof ResizeObserver;
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
});

afterEach(() => {
  stop();
  stop = () => undefined;
  document.body.replaceChildren();
  Reflect.deleteProperty(document, 'hidden');
  globalThis.requestAnimationFrame = real.raf;
  globalThis.cancelAnimationFrame = real.caf;
  globalThis.ResizeObserver = real.observer;
});

/** happy-dom has no PointerEvent in this setup. */
const pointer = (type: string) =>
  Object.assign(new MouseEvent(type, { bubbles: true }), { pointerType: 'mouse' });

function place(element: HTMLElement, left: number, width: number, height = 900) {
  element.getBoundingClientRect = () => new DOMRect(left, 0, width, height);
}

async function open() {
  const canvas = document.createElement('canvas');
  const panel = document.createElement('section');
  const field = document.createElement('textarea');
  panel.append(field);
  document.body.append(canvas, panel);
  place(canvas, 0, 1440);
  place(panel, 900, 540);

  const storms: number[] = [];
  const disposeGpu = mock(() => undefined);
  const target = mock(() => ({}));
  let reportError: (error: unknown) => void = () => undefined;
  const vgpu = {
    init: async () => ({
      gpu: {
        lost: new Promise(() => undefined),
        queue: { onSubmittedWorkDone: () => Promise.resolve() },
      },
      onError: (listener: typeof reportError) => {
        reportError = listener;
      },
      dispose: disposeGpu,
    }),
    surface: () => ({}),
    effect: (_gpu: unknown, _code: string, { label }: { label: string }) => ({
      set({ scene }: { scene?: { view: number[] } }) {
        if (scene && label === 'horizon.light') storms.push(scene.view[3] ?? 0);
      },
    }),
    target,
    frame: () => undefined,
  };
  const onLive = mock(() => undefined);
  const onFailure = mock((_error: unknown) => undefined);
  const stage = await startHorizon(
    { canvas, panel, quiet: [null, null], onLive, onFailure },
    async () => vgpu as unknown as typeof import('vgpu'),
  );
  stop = stage.dispose;
  return {
    canvas,
    panel,
    field,
    storms,
    disposeGpu,
    target,
    onLive,
    onFailure,
    stage,
    breakGpu: (error: Error) => reportError(error),
  };
}

test('it reports live on the first drawn frame, once', async () => {
  const { onLive } = await open();
  expect(onLive).not.toHaveBeenCalled();
  await play(100);
  expect(onLive).toHaveBeenCalledTimes(1);
});

test('an idle page stops asking for frames, and a pointer or real work starts them again', async () => {
  const { canvas, stage } = await open();
  await play(SETTLE_AFTER_MS + 4000);
  expect(frames.size).toBe(0);

  canvas.dispatchEvent(pointer('pointermove'));
  expect(frames.size).toBe(1);
  await play(SETTLE_AFTER_MS + 4000);
  expect(frames.size).toBe(0);

  stage.setActive(true);
  await play(SETTLE_AFTER_MS + 4000);
  expect(frames.size).toBe(1);
  stage.setActive(false);
  await play(SETTLE_AFTER_MS + 4000);
  expect(frames.size).toBe(0);
});

test('a hidden page draws nothing until it is shown', async () => {
  const { storms } = await open();
  await play(100);
  hidden = true;
  document.dispatchEvent(new Event('visibilitychange'));
  expect(frames.size).toBe(0);
  const drawn = storms.length;
  await play(500);
  expect(storms.length).toBe(drawn);
  hidden = false;
  document.dispatchEvent(new Event('visibilitychange'));
  await play(100);
  expect(storms.length).toBeGreaterThan(drawn);
});

test('a focused field slows the storm, and removing that field releases it', async () => {
  const { storms, field } = await open();
  const speed = async () => {
    // Three rounds stay inside the idle limit, so only the field changes the speed.
    await play(1600);
    const from = storms.at(-1) ?? 0;
    await play(800);
    return (storms.at(-1) ?? 0) - from;
  };
  const free = await speed();
  field.focus();
  expect(await speed()).toBeLessThan(free / 2);
  field.remove();
  expect(await speed()).toBeGreaterThan(free * 0.9);
});

test('a wider panel redraws without a new texture; a panel that only grew taller does not wake it', async () => {
  const { panel, target } = await open();
  await play(SETTLE_AFTER_MS + 4000);
  place(panel, 900, 540, 2000);
  resized();
  expect(frames.size).toBe(0);
  place(panel, 700, 740);
  resized();
  expect(frames.size).toBe(1);
  expect(target).toHaveBeenCalledTimes(1);
});

test('dispose stops the clock, the observer, the listeners and the device', async () => {
  const { canvas, stage, disposeGpu, onFailure } = await open();
  await play(100);
  stage.dispose();
  stage.dispose();
  expect(disposeGpu).toHaveBeenCalledTimes(1);
  expect(disconnect).toHaveBeenCalledTimes(1);
  canvas.dispatchEvent(pointer('pointermove'));
  canvas.dispatchEvent(pointer('pointerdown'));
  document.dispatchEvent(new Event('visibilitychange'));
  stage.setActive(true);
  resized();
  expect(frames.size).toBe(0);
  expect(onFailure).not.toHaveBeenCalled();
});

test('a GPU error disposes the stage and is reported once', async () => {
  const { breakGpu, disposeGpu, onFailure } = await open();
  await play(100);
  breakGpu(new Error('lost'));
  breakGpu(new Error('again'));
  expect(onFailure).toHaveBeenCalledTimes(1);
  expect(disposeGpu).toHaveBeenCalledTimes(1);
  expect(frames.size).toBe(0);
});

test('a canvas that cannot be opened releases the device', async () => {
  const dispose = mock(() => undefined);
  const canvas = document.createElement('canvas');
  const start = startHorizon(
    {
      canvas,
      panel: document.createElement('section'),
      quiet: [null, null],
      onLive: () => undefined,
      onFailure: () => undefined,
    },
    async () =>
      ({
        init: async () => ({ dispose }),
        surface: () => {
          throw new Error('no context');
        },
      }) as unknown as typeof import('vgpu'),
  );
  await expect(start).rejects.toThrow('no context');
  expect(dispose).toHaveBeenCalledTimes(1);
});
