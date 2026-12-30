// Decides when the live horizon may run: once the browser is idle, only with WebGPU, and never under
// reduced motion, including when that setting changes while the page is open.
import type { HorizonElements, HorizonStage, StageOptions } from './horizonStage';

export type HorizonSession = Pick<HorizonStage, 'setActive' | 'dispose'>;

type SessionOptions = HorizonElements & { onLiveChange: (live: boolean) => void };
type StartStage = (options: StageOptions) => Promise<HorizonStage>;

const startLazily: StartStage = async (options) =>
  (await import('./horizonStage')).startHorizon(options);

function whenIdle(run: () => void): () => void {
  if ('requestIdleCallback' in window) {
    const handle = window.requestIdleCallback(run, { timeout: 2000 });
    return () => window.cancelIdleCallback(handle);
  }
  const handle = setTimeout(run, 200);
  return () => clearTimeout(handle);
}

export function openHorizonSession(
  { onLiveChange, ...elements }: SessionOptions,
  startStage: StartStage = startLazily,
): HorizonSession {
  if (!('gpu' in navigator)) return { setActive: () => undefined, dispose: () => undefined };

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let active = false;
  let stage: HorizonStage | undefined;
  let stop: (() => void) | undefined;

  const start = () => {
    let cancelled = false;
    const cancelIdle = whenIdle(async () => {
      try {
        const started = await startStage({
          ...elements,
          onLive: () => {
            if (!cancelled) onLiveChange(true);
          },
          onFailure: (error) => {
            if (cancelled) return;
            console.warn('[horizon] The live horizon stopped; showing the still', error);
            stage = undefined;
            onLiveChange(false);
          },
        });
        if (cancelled) {
          started.dispose();
          return;
        }
        stage = started;
        stage.setActive(active);
      } catch (error) {
        console.warn('[horizon] The live horizon is unavailable; showing the still', error);
      }
    });
    return () => {
      cancelled = true;
      cancelIdle();
      stage?.dispose();
      stage = undefined;
      onLiveChange(false);
    };
  };
  const followMotionSetting = () => {
    stop?.();
    stop = reducedMotion.matches ? undefined : start();
  };

  reducedMotion.addEventListener('change', followMotionSetting);
  followMotionSetting();

  return {
    setActive(next) {
      active = next;
      stage?.setActive(next);
    },
    dispose() {
      reducedMotion.removeEventListener('change', followMotionSetting);
      stop?.();
      stop = undefined;
    },
  };
}
