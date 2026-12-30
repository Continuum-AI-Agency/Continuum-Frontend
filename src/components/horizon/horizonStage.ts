// Runs the horizon in a browser: device, clock, pointer and layout. Loaded only when the page is
// idle, and only where WebGPU exists; without it the baked still stays on screen.
import { arcAt, layoutHorizon, NO_RECT, type Rect } from './horizonModel';
import { createHorizonMotion } from './horizonMotion';
import { createHorizonRenderer } from './horizonRenderer';

export type HorizonStage = {
  /** Draws the rim inward while real work is running. */
  setActive(active: boolean): void;
  dispose(): void;
};

export type HorizonElements = {
  canvas: HTMLCanvasElement;
  /** The content beside the horizon: the light stops at its left edge. */
  panel: HTMLElement;
  /** Text on the horizon that the storm stays off. */
  quiet: readonly [HTMLElement | null, HTMLElement | null];
};

export type StageOptions = HorizonElements & {
  onLive: () => void;
  onFailure: (error: unknown) => void;
};

type LoadVgpu = () => Promise<
  Pick<typeof import('vgpu'), 'init' | 'surface' | 'effect' | 'frame' | 'target'>
>;

const PHONE_FRAME_MS = 1000 / 30;
const MAX_IN_FLIGHT = 2;
/** A machine whose first frames average more than this keeps the still. */
const SLOW_FRAME_MS = 45;
const TRIAL_FRAMES = 30;
const QUIET_MARGIN = 8;
const FIELD = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';

/** Read from the page, not from focus events: a field removed while focused sends no blur. It
 * looks past the panel because sheets and popovers mount their fields outside it. */
const isEditing = () => document.activeElement?.matches(FIELD) ?? false;

function rectOf(element: HTMLElement | null, origin: DOMRect): Rect {
  const box = element?.getBoundingClientRect();
  if (!box?.width) return NO_RECT;
  return [
    box.left - origin.left - QUIET_MARGIN,
    box.top - origin.top - QUIET_MARGIN,
    box.right - origin.left + QUIET_MARGIN,
    box.bottom - origin.top + QUIET_MARGIN,
  ];
}

function measureLayout({ canvas, panel, quiet }: HorizonElements) {
  const origin = canvas.getBoundingClientRect();
  const box = panel.getBoundingClientRect();
  const beside = box.top - origin.top < origin.height / 4;
  const edge = beside ? box.left - origin.left + 24 : origin.width;
  return layoutHorizon(origin.width, origin.height, edge, [
    rectOf(quiet[0], origin),
    rectOf(quiet[1], origin),
  ]);
}

export async function startHorizon(
  { canvas, panel, quiet, onLive, onFailure }: StageOptions,
  loadVgpu: LoadVgpu = () => import('vgpu'),
): Promise<HorizonStage> {
  const vgpu = await loadVgpu();
  const gpu = await vgpu.init({ label: 'horizon' });
  let renderer: ReturnType<typeof createHorizonRenderer>;
  let layout = measureLayout({ canvas, panel, quiet });
  try {
    renderer = createHorizonRenderer(vgpu, gpu, vgpu.surface(gpu, canvas, { dpr: [1, 2] }));
    renderer.resize(layout);
  } catch (error) {
    gpu.dispose();
    throw error;
  }

  const motion = createHorizonMotion();
  let disposed = false;
  let handle: number | undefined;
  let last = 0;
  let live = false;
  let active = false;
  let inFlight = 0;
  let trialFrames = 0;
  let trialMs = 0;

  const stop = () => {
    if (handle !== undefined) cancelAnimationFrame(handle);
    handle = undefined;
    motion.pause();
  };
  const wake = () => {
    motion.wake();
    if (!disposed && !document.hidden) handle ??= requestAnimationFrame(tick);
  };

  const tick = (now: number) => {
    handle = requestAnimationFrame(tick);
    if (inFlight >= MAX_IN_FLIGHT) return;
    if (layout.width < 1024 && now - last < PHONE_FRAME_MS - 2) return;
    last = now;
    const { frame, atRest } = motion.step(now, { calm: isEditing(), active });
    try {
      renderer.draw(frame);
    } catch (error) {
      fail(error);
      return;
    }
    timeFrame();
    if (!live) {
      live = true;
      onLive();
    }
    if (atRest) stop();
  };

  const timeFrame = () => {
    const sent = performance.now();
    inFlight += 1;
    const done = () => {
      inFlight -= 1;
      if (trialFrames === TRIAL_FRAMES) return;
      trialFrames += 1;
      trialMs += performance.now() - sent;
      if (trialFrames === TRIAL_FRAMES && trialMs / TRIAL_FRAMES > SLOW_FRAME_MS) {
        fail(new Error(`Too slow to animate: ${Math.round(trialMs / TRIAL_FRAMES)} ms a frame`));
      }
    };
    // A rejection means the device is gone, which `lost` already reports.
    gpu.gpu.queue.onSubmittedWorkDone().then(done, () => undefined);
  };

  const measure = () => {
    if (disposed) return;
    const next = measureLayout({ canvas, panel, quiet });
    // The panel also grows as its content arrives; only a change the picture shows redraws it.
    if (JSON.stringify(next) === JSON.stringify(layout)) return;
    layout = next;
    renderer.resize(layout);
    wake();
  };
  const at = (event: PointerEvent) => {
    const origin = canvas.getBoundingClientRect();
    return { x: event.clientX - origin.left, y: event.clientY - origin.top };
  };
  let hovering = false;
  const onLeave = () => {
    if (!hovering) return;
    hovering = false;
    motion.leave();
    wake();
  };
  const onMove = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse') return;
    if (event.target !== canvas) {
      onLeave();
      return;
    }
    hovering = true;
    const { x, y } = at(event);
    motion.point(x, y, 1);
    wake();
  };
  const onPress = (event: PointerEvent) => {
    const { x, y } = at(event);
    motion.strike(arcAt(layout, x, y));
    wake();
  };
  const onVisibility = () => {
    if (document.hidden) stop();
    else wake();
  };

  const observer = new ResizeObserver(measure);
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    stop();
    observer.disconnect();
    document.removeEventListener('visibilitychange', onVisibility);
    document.documentElement.removeEventListener('pointerleave', onLeave);
    window.removeEventListener('pointermove', onMove);
    canvas.removeEventListener('pointerdown', onPress);
    gpu.dispose();
  };
  const fail = (error: unknown) => {
    if (disposed) return;
    dispose();
    onFailure(error);
  };

  gpu.onError(fail);
  void gpu.gpu.lost.then((info) => fail(new Error(`Graphics device lost: ${info.message}`)));
  for (const element of [canvas, panel, ...quiet]) if (element) observer.observe(element);
  void document.fonts?.ready.then(measure);
  document.addEventListener('visibilitychange', onVisibility);
  document.documentElement.addEventListener('pointerleave', onLeave);
  window.addEventListener('pointermove', onMove, { passive: true });
  canvas.addEventListener('pointerdown', onPress);
  wake();

  return {
    setActive(next) {
      if (next === active) return;
      active = next;
      wake();
    },
    dispose,
  };
}
