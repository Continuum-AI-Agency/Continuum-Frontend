// Runs the horizon in a browser: device, clock, pointer and resize. Loaded only when the page is
// idle, and only where WebGPU exists; without it the baked still stays on screen.
import { arcAt, layoutHorizon, NO_RECT, type Rect } from './horizonModel';
import { createHorizonRenderer, SETTLED } from './horizonRenderer';

export type HorizonStage = {
  /** Slows the storm while someone is filling in the form. */
  setCalm(calm: boolean): void;
  /** Draws the rim inward while a sign-in is pending. */
  setPending(pending: boolean): void;
  dispose(): void;
};

type StageOptions = {
  canvas: HTMLCanvasElement;
  /** Page furniture the storm reads: the panel's edge and the text to stay off. */
  panel: HTMLElement;
  quiet: readonly [HTMLElement | null, HTMLElement | null];
  onLive: () => void;
  onFailure: (error: unknown) => void;
};

const CALM_SPEED = 0.3;
const PHONE_FRAME_MS = 1000 / 30;
const MAX_IN_FLIGHT = 2;
/** A machine whose first frames average more than this keeps the still. */
const SLOW_FRAME_MS = 45;
const TRIAL_FRAMES = 30;
const QUIET_MARGIN = 8;

const approach = (value: number, goal: number, dt: number, tau: number) =>
  value + (goal - value) * (1 - Math.exp(-dt / tau));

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

export async function startHorizon({
  canvas,
  panel,
  quiet,
  onLive,
  onFailure,
}: StageOptions): Promise<HorizonStage> {
  const vgpu = await import('vgpu');
  const gpu = await vgpu.init({ label: 'login.horizon' });
  const surface = vgpu.surface(gpu, canvas, { dpr: [1, 2] });
  const renderer = createHorizonRenderer(vgpu, gpu, surface);

  let layout = layoutHorizon(1, 1, 1);
  const measure = () => {
    const origin = canvas.getBoundingClientRect();
    const box = panel.getBoundingClientRect();
    const beside = box.top - origin.top < origin.height / 4;
    const edge = beside ? box.left - origin.left + 24 : origin.width;
    layout = layoutHorizon(origin.width, origin.height, edge, [
      rectOf(quiet[0], origin),
      rectOf(quiet[1], origin),
    ]);
    renderer.resize(layout);
  };
  measure();

  let disposed = false;
  let handle = 0;
  let last = 0;
  let live = false;
  let inFlight = 0;
  let trialFrames = 0;
  let trialMs = 0;
  let storm = SETTLED.storm;
  let speed = 1;
  let calm = false;
  let pull = 0;
  let pending = false;
  let strike: { arc: number; at: number } | undefined;
  const pointer = { x: 0, y: 0, strength: 0 };
  const aim = { x: 0, y: 0, strength: 0 };

  const tick = (now: number) => {
    handle = requestAnimationFrame(tick);
    if (inFlight >= MAX_IN_FLIGHT) return;
    if (layout.width < 1024 && now - last < PHONE_FRAME_MS - 2) return;
    const dt = last ? Math.min((now - last) / 1000, 0.05) : 0;
    last = now;
    speed = approach(speed, calm ? CALM_SPEED : 1, dt, 0.4);
    pull = approach(pull, pending ? 1 : 0, dt, 0.35);
    storm += dt * (speed + pull);
    pointer.x = approach(pointer.x, aim.x, dt, 0.14);
    pointer.y = approach(pointer.y, aim.y, dt, 0.14);
    pointer.strength = approach(pointer.strength, aim.strength, dt, 0.3);
    try {
      renderer.draw({ storm, pull, pointer, strike });
    } catch (error) {
      fail(error);
      return;
    }
    timeFrame();
    if (!live) {
      live = true;
      onLive();
    }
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

  const reconcile = () => {
    cancelAnimationFrame(handle);
    last = 0;
    if (!disposed && !document.hidden) handle = requestAnimationFrame(tick);
  };
  const at = (event: PointerEvent) => {
    const origin = canvas.getBoundingClientRect();
    return { x: event.clientX - origin.left, y: event.clientY - origin.top };
  };
  const onMove = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse') return;
    Object.assign(aim, at(event), { strength: event.target === canvas ? 1 : 0 });
    if (pointer.strength < 0.02) Object.assign(pointer, { x: aim.x, y: aim.y });
  };
  const onLeave = () => {
    aim.strength = 0;
  };
  const onPress = (event: PointerEvent) => {
    const { x, y } = at(event);
    strike = { arc: arcAt(layout, x, y), at: storm };
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(handle);
    document.removeEventListener('visibilitychange', reconcile);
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
  surface.onResize(measure);
  void document.fonts?.ready.then(() => {
    if (!disposed) measure();
  });
  document.addEventListener('visibilitychange', reconcile);
  document.documentElement.addEventListener('pointerleave', onLeave);
  window.addEventListener('pointermove', onMove, { passive: true });
  canvas.addEventListener('pointerdown', onPress);
  reconcile();

  return {
    setCalm(next) {
      calm = next;
    },
    setPending(next) {
      pending = next;
    },
    dispose,
  };
}
