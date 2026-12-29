// Where the horizon sits, and how long a press shows on it. Pure numbers: the shaders only draw them.

export type Rect = readonly [left: number, top: number, right: number, bottom: number];

export type HorizonLayout = {
  width: number;
  height: number;
  /** CSS px between neighbouring halftone dots. */
  pitch: number;
  /** Scale of the storm's features: 1 on a 948 px stage. */
  unit: number;
  /** Centre of the hole, below the visible stage. */
  centerX: number;
  centerY: number;
  /** Radius of the bright inner rim. */
  rim: number;
  /** Width the colour runs across, cyan to violet. */
  stage: number;
  /** Nothing is drawn right of this. */
  edge: number;
  /** Text the storm stays off. */
  quiet: readonly [Rect, Rect];
};

export const NO_RECT: Rect = [-9999, -9999, -9998, -9998];
/** Shader arc length for one unit: the angle-like coordinate the storm is tuned in. */
const ARC = 984;

export function layoutHorizon(
  width: number,
  height: number,
  edge: number,
  quiet: readonly [Rect, Rect] = [NO_RECT, NO_RECT],
): HorizonLayout {
  const stage = Math.min(edge, width);
  const compact = width < 1024;
  const rim = Math.max(stage, 640) * 1.04;
  const rimTop = height * (compact ? 0.52 : 0.33);
  return {
    width,
    height,
    pitch: compact ? 4.5 : 5.5,
    unit: Math.min(1.25, Math.max(0.5, stage / 948)),
    centerX: stage * 0.4,
    centerY: rimTop + rim,
    rim,
    stage,
    edge,
    quiet,
  };
}

/** The storm coordinate of the point on the rim nearest to a press. */
export function arcAt(layout: HorizonLayout, x: number, y: number): number {
  const angle = Math.atan2(x - layout.centerX, layout.centerY - y);
  return (angle * layout.rim) / (layout.unit * ARC);
}

/** Where and when, on the storm's clock, the visitor pressed. */
export type Strike = { arc: number; at: number };

export const STRIKE_LIFE = 2.2;

/** How far through its life a press's hot spot is, 0 to 1, or -1 when there is none to draw. */
export function strikeAge(time: number, strike?: Strike): number {
  if (!strike) return -1;
  const age = (time - strike.at) / STRIKE_LIFE;
  return age >= 0 && age < 1 ? age : -1;
}
