// The storm's clock. It slows while someone types, pulls the rim inward while real work runs, and
// comes to rest when nothing has happened for a while, so an idle page draws no frames.

import { type Strike, strikeAge } from './horizonModel';
import type { HorizonFrame } from './horizonRenderer';
import { SETTLED } from './horizonRenderer';

const CALM_SPEED = 0.3;
const AT_REST = 0.01;
/** Quiet time before the storm winds down. */
export const SETTLE_AFTER_MS = 8000;

export type MotionInput = { calm: boolean; active: boolean };

const approach = (value: number, goal: number, dt: number, tau: number) =>
  value + (goal - value) * (1 - Math.exp(-dt / tau));

export function createHorizonMotion() {
  let storm = SETTLED.storm;
  let speed = 1;
  let pull = 0;
  let strike: Strike | undefined;
  let last: number | undefined;
  let quietSince: number | undefined;
  const pointer = { x: 0, y: 0, strength: 0 };
  const aim = { x: 0, y: 0, strength: 0 };

  return {
    /** Something happened: animate again for a while. */
    wake() {
      quietSince = undefined;
    },
    /** The clock stopped, so the next frame must not count the gap. */
    pause() {
      last = undefined;
    },
    point(x: number, y: number, strength: number) {
      Object.assign(aim, { x, y, strength });
      if (pointer.strength < 0.02) Object.assign(pointer, { x, y });
    },
    leave() {
      aim.strength = 0;
    },
    strike(arc: number) {
      strike = { arc, at: storm };
    },
    step(now: number, { calm, active }: MotionInput): { frame: HorizonFrame; atRest: boolean } {
      const dt = last === undefined ? 0 : Math.min((now - last) / 1000, 0.05);
      last = now;
      quietSince ??= now;
      const settling =
        !active && now - quietSince >= SETTLE_AFTER_MS && strikeAge(storm, strike) === -1;
      speed = approach(speed, settling ? 0 : calm ? CALM_SPEED : 1, dt, 0.4);
      pull = approach(pull, active ? 1 : 0, dt, 0.35);
      storm += dt * (speed + pull);
      pointer.x = approach(pointer.x, aim.x, dt, 0.14);
      pointer.y = approach(pointer.y, aim.y, dt, 0.14);
      pointer.strength = approach(pointer.strength, aim.strength, dt, 0.3);
      return {
        frame: { storm, pull, pointer, strike },
        atRest: settling && speed < AT_REST && pull < AT_REST,
      };
    },
  };
}
