// The canvas entrance under the speed budget: the stagger is capped and modules past it are drawn at
// rest, a later arrival enters on its own (glowing when it is the latest answer), reduced motion
// keeps everything still, and a cell plays its entrance once — on mount, never on a re-render with
// new data, and skipped to rest when its first intersection report says it is off screen.

import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { cleanup, render } from '@testing-library/react';
import { useRef } from 'react';
import {
  entersOnFirstPaint,
  entranceFor,
  type LiveEntrance,
  useCellEntrance,
} from './canvasMotion';
import { enterDelay, LIVE_STAGGER } from './tokens';

describe('entranceFor', () => {
  const firstPaint = { reduce: false, onFirstPaint: true };

  it('staggers the modules on screen at first paint in reading order, up to the cap', () => {
    expect(entranceFor(firstPaint, 0, false)).toEqual({ enter: true, delay: 0, glow: false });
    expect(entranceFor(firstPaint, 3, false)).toEqual({
      enter: true,
      delay: enterDelay(3),
      glow: false,
    });
    expect(entranceFor(firstPaint, LIVE_STAGGER.maxSteps, false).enter).toBe(true);
  });

  it('draws a module past the stagger cap at rest, so 50 entries never animate at once', () => {
    expect(entersOnFirstPaint(LIVE_STAGGER.maxSteps + 1)).toBe(false);
    const entering = Array.from({ length: 50 }, (_, index) =>
      entranceFor(firstPaint, index, false),
    ).filter((entrance) => entrance.enter).length;
    expect(entering).toBe(LIVE_STAGGER.maxSteps + 1);
  });

  it('lets a module that arrives later enter on its own, glowing when it is the latest answer', () => {
    const later = { reduce: false, onFirstPaint: false };
    expect(entranceFor(later, 30, true)).toEqual({ enter: true, delay: 0, glow: true });
    expect(entranceFor(later, 30, false)).toEqual({ enter: true, delay: 0, glow: false });
  });

  it('keeps everything still under reduced motion', () => {
    expect(entranceFor({ reduce: true, onFirstPaint: true }, 0, false).enter).toBe(false);
    expect(entranceFor({ reduce: true, onFirstPaint: false }, 0, true)).toEqual({
      enter: false,
      delay: 0,
      glow: false,
    });
  });
});

type Played = { keyframes: Keyframe[]; options: KeyframeAnimationOptions; finished: boolean };

describe('useCellEntrance', () => {
  const played: Played[] = [];
  let report: ((entries: Array<{ isIntersecting: boolean }>) => void) | null = null;
  const originalAnimate = HTMLElement.prototype.animate;
  const originalObserver = globalThis.IntersectionObserver;

  beforeEach(() => {
    played.length = 0;
    report = null;
    HTMLElement.prototype.animate = function animate(keyframes, options) {
      const entry: Played = {
        keyframes: keyframes as Keyframe[],
        options: options as KeyframeAnimationOptions,
        finished: false,
      };
      played.push(entry);
      return {
        finish: () => {
          entry.finished = true;
        },
      } as unknown as Animation;
    };
    globalThis.IntersectionObserver = class {
      constructor(callback: (entries: Array<{ isIntersecting: boolean }>) => void) {
        report = callback;
      }
      observe() {}
      disconnect() {}
    } as unknown as typeof IntersectionObserver;
  });

  afterEach(() => {
    cleanup();
    HTMLElement.prototype.animate = originalAnimate;
    globalThis.IntersectionObserver = originalObserver;
  });

  function Cell({ entrance, data }: { entrance: LiveEntrance; data: number }) {
    const cell = useRef<HTMLDivElement>(null);
    useCellEntrance(cell, entrance);
    return <div ref={cell}>{data}</div>;
  }

  const ENTER: LiveEntrance = { enter: true, delay: 0.09, glow: false };

  it('fades and rises a cell in once, from its stagger delay, off the main thread', () => {
    render(<Cell data={1} entrance={ENTER} />);
    expect(played).toHaveLength(1);
    const [entry] = played;
    expect(entry?.keyframes.map((frame) => frame.opacity)).toEqual([0, 1]);
    expect(entry?.keyframes[0]?.translate).toBe('0 12px');
    expect(entry?.options.delay).toBeCloseTo(90);
    expect(entry?.options.fill).toBe('backwards');
  });

  it('does not enter again when the module only gets new data (a background refresh snaps)', () => {
    const view = render(<Cell data={1} entrance={ENTER} />);
    view.rerender(<Cell data={2} entrance={{ ...ENTER, delay: 0 }} />);
    expect(played).toHaveLength(1);
  });

  it('draws a still cell at rest', () => {
    render(<Cell data={1} entrance={{ enter: false, delay: 0, glow: false }} />);
    expect(played).toHaveLength(0);
  });

  it('skips to rest when the cell turns out to be off screen', () => {
    render(<Cell data={1} entrance={ENTER} />);
    report?.([{ isIntersecting: false }]);
    expect(played[0]?.finished).toBe(true);
  });

  it('keeps playing when the cell is on screen', () => {
    render(<Cell data={1} entrance={ENTER} />);
    report?.([{ isIntersecting: true }]);
    expect(played[0]?.finished).toBe(false);
  });
});
