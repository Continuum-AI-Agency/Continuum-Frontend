'use client';

// The real constellations of "Estrellas" (owner pick 2B with 2C's figures, 2026-12-28), drawn
// inside the canvas grid so they scroll with it, behind everything on it. The grid measures where
// its modules, section titles and lede are (once the page is idle, and again when they move or
// resize) and `placeConstellations` puts each figure in a free band; a figure with no room is
// left out. The stars around them are the backdrop's tiles (shell/frame.ts), and every module has a
// halo of the canvas colour (LIVE_SKY_HALO), so nothing on the sky ever covers a number.
//
// Only a grid inside a canvas host whose backdrop is "Estrellas" draws a sky (LiveSkyHost): the
// shell provides it around the canvas; a nested grid (Now's personal layer) is told there is none,
// so one canvas has one sky. One bright star per figure twinkles slowly (SMIL, 4 s), and none does
// under reduced motion.

import { useReducedMotion } from 'motion/react';
import {
  createContext,
  type ReactNode,
  type RefObject,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { type LiveBackdrop, useLiveBackdrop } from './liveBackdrop';
import {
  figureSize,
  placeConstellations,
  SKY_FIGURES,
  SKY_STAR_PAD,
  type SkyPlacement,
  type SkyRect,
} from './sky';

const LiveSkyHostContext = createContext<LiveBackdrop | null>(null);

/** The backdrop of the canvas host around this content (null: no host, or a nested grid). */
export function LiveSkyHost({
  backdrop,
  children,
}: {
  backdrop: LiveBackdrop | null;
  children: ReactNode;
}) {
  return <LiveSkyHostContext.Provider value={backdrop}>{children}</LiveSkyHostContext.Provider>;
}

/** The canvas host's sky: follows the backdrop chosen in "…" › Fondo. */
export function LiveCanvasSky({ children }: { children: ReactNode }) {
  return <LiveSkyHost backdrop={useLiveBackdrop()}>{children}</LiveSkyHost>;
}

/** Whether the grid here draws the constellations. */
export function useLiveSky(): boolean {
  return useContext(LiveSkyHostContext) === 'stars';
}

/** What a figure must keep clear of: the modules, the titles, the lede, the personal layer's head. */
export const SKY_AVOID =
  '[data-testid="live-cell"], [data-live-sky-avoid], [data-testid="live-origin-tally"], [data-testid="live-now-personal-label"]';
const SECTION = '[data-testid="live-canvas-section"]';
/** Measured once things settle: a module gliding to its place, a burst of reads landing. */
const SETTLE_MS = 240;
/** The sky covers what a person scrolls through; past this a long canvas has no more figures. */
const MAX_HEIGHT = 8000;

/** An element's box in the grid's own coordinates (its scrolled content), transforms ignored. */
function boxIn(element: HTMLElement, root: HTMLElement): SkyRect {
  let x = 0;
  let y = 0;
  let node: HTMLElement | null = element;
  while (node && node !== root) {
    x += node.offsetLeft;
    y += node.offsetTop;
    const parent = node.offsetParent as HTMLElement | null;
    if (parent && parent !== root && !root.contains(parent)) {
      // The chain left the grid without passing it: read the box from the screen instead.
      const own = element.getBoundingClientRect();
      const frame = root.getBoundingClientRect();
      return {
        x: own.left - frame.left + root.scrollLeft,
        y: own.top - frame.top + root.scrollTop,
        width: own.width,
        height: own.height,
      };
    }
    node = parent;
  }
  return { x, y, width: element.offsetWidth, height: element.offsetHeight };
}

/** A section the browser skips until it nears the viewport (content-visibility: auto). */
function skipped(section: Element): boolean {
  const first = section.firstElementChild as (Element & { checkVisibility?: unknown }) | null;
  if (!first || typeof first.checkVisibility !== 'function') return false;
  return !(first as Element & { checkVisibility: (o: object) => boolean }).checkVisibility({
    contentVisibilityAuto: true,
  });
}

/** Everything a figure keeps clear of. A skipped section stands whole for what it holds, so
 *  nothing inside it is laid out just to be measured. */
export function skyObstacles(root: HTMLElement): SkyRect[] {
  const hidden = [...root.querySelectorAll<HTMLElement>(SECTION)].filter(skipped);
  const obstacles = hidden.map((section) => boxIn(section, root));
  for (const element of root.querySelectorAll<HTMLElement>(SKY_AVOID)) {
    if (hidden.some((section) => section.contains(element))) continue;
    const box = boxIn(element, root);
    if (box.width > 0 && box.height > 0) obstacles.push(box);
  }
  return obstacles;
}

const samePlaces = (a: readonly SkyPlacement[], b: readonly SkyPlacement[]) =>
  a.length === b.length &&
  a.every(
    (one, i) => one.id === b[i]?.id && one.x === b[i]?.x && one.y === b[i]?.y && one.scale === b[i]?.scale,
  );

function afterIdle(run: () => void): () => void {
  if (typeof window.requestIdleCallback === 'function') {
    const id = window.requestIdleCallback(run, { timeout: 1000 });
    return () => window.cancelIdleCallback(id);
  }
  const id = window.setTimeout(run, 0);
  return () => window.clearTimeout(id);
}

/** Places the figures in `root` and keeps them placed as the canvas changes. */
function useSkyPlacements(root: RefObject<HTMLElement | null>): SkyPlacement[] {
  const [placements, setPlacements] = useState<SkyPlacement[]>([]);
  const held = useRef<SkyPlacement[]>([]);
  useEffect(() => {
    const grid = root.current;
    if (!grid) return;
    let timer = 0;
    let cancelIdle: (() => void) | null = null;
    const resize = new ResizeObserver(() => schedule());
    const measure = () => {
      cancelIdle = null;
      const next = placeConstellations({
        width: grid.clientWidth,
        height: Math.min(grid.scrollHeight, MAX_HEIGHT),
        obstacles: skyObstacles(grid),
        previous: held.current,
      });
      held.current = next;
      setPlacements((current) => (samePlaces(current, next) ? current : next));
      // Sections come and go with the canvas: watch the ones there are now.
      resize.disconnect();
      resize.observe(grid);
      for (const section of grid.querySelectorAll(SECTION)) resize.observe(section);
    };
    const schedule = () => {
      window.clearTimeout(timer);
      cancelIdle?.();
      timer = window.setTimeout(() => {
        cancelIdle = afterIdle(measure);
      }, SETTLE_MS);
    };
    // A module added, removed or moved changes the grid; what happens inside a module does not.
    const mutations = new MutationObserver((records) => {
      if (
        records.some(
          (record) =>
            !(record.target as Element).closest?.('[data-testid="live-cell"], [data-live-sky]'),
        )
      )
        schedule();
    });
    mutations.observe(grid, { childList: true, subtree: true });
    // A skipped section drawn at last can free room beside its title.
    grid.addEventListener('contentvisibilityautostatechange', schedule, true);
    schedule();
    return () => {
      window.clearTimeout(timer);
      cancelIdle?.();
      resize.disconnect();
      mutations.disconnect();
      grid.removeEventListener('contentvisibilityautostatechange', schedule, true);
    };
  }, [root]);
  return placements;
}

const TWINKLE_STEP_S = 1.3;

function Figure({
  placement,
  index,
  still,
}: {
  placement: SkyPlacement;
  index: number;
  still: boolean;
}) {
  const figure = SKY_FIGURES.find((one) => one.id === placement.id);
  if (!figure) return null;
  const { width, height } = figureSize(figure, placement.scale);
  const minX = Math.min(...figure.stars.map((star) => star.x));
  const minY = Math.min(...figure.stars.map((star) => star.y));
  const at = figure.stars.map((star) => ({
    x: SKY_STAR_PAD + (star.x - minX) * placement.scale,
    y: SKY_STAR_PAD + (star.y - minY) * placement.scale,
    bright: star.bright ?? false,
  }));
  const path = figure.lines
    .map(([from, to]) => {
      const a = at[from];
      const b = at[to];
      return a && b ? `M${a.x.toFixed(1)} ${a.y.toFixed(1)}L${b.x.toFixed(1)} ${b.y.toFixed(1)}` : '';
    })
    .join('');
  const twinkler = at.findIndex((star) => star.bright);
  return (
    <svg
      aria-hidden="true"
      className="absolute overflow-visible"
      data-sky-figure={figure.id}
      height={height}
      style={{ left: placement.x, top: placement.y }}
      viewBox={`0 0 ${width} ${height}`}
      width={width}
    >
      <path d={path} fill="none" stroke="currentColor" strokeLinecap="round" strokeOpacity={0.42} />
      {at.map((star, i) => (
        <g key={`${star.x}-${star.y}`}>
          {star.bright ? (
            <circle cx={star.x} cy={star.y} fill="currentColor" opacity={0.16} r={7} />
          ) : null}
          <circle
            cx={star.x}
            cy={star.y}
            fill="currentColor"
            opacity={star.bright ? 1 : 0.85}
            r={star.bright ? 2.6 : 1.9}
          >
            {!still && i === twinkler ? (
              <animate
                attributeName="opacity"
                begin={`${(index * TWINKLE_STEP_S).toFixed(1)}s`}
                dur="4s"
                repeatCount="indefinite"
                values="1;0.3;1"
              />
            ) : null}
          </circle>
        </g>
      ))}
    </svg>
  );
}

/** The constellations of the grid `root`, behind its content. */
export function LiveSky({ root }: { root: RefObject<HTMLElement | null> }) {
  const placements = useSkyPlacements(root);
  const still = useReducedMotion() ?? false;
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 -z-10 text-[var(--live-primary)] dark:text-[color-mix(in_oklab,var(--live-primary)_35%,var(--live-ink))]"
      data-live-sky=""
      data-testid="live-sky"
    >
      {placements.map((placement, index) => (
        <Figure index={index} key={placement.id} placement={placement} still={still} />
      ))}
    </div>
  );
}
