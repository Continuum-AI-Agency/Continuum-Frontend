import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { enterDelay, LIVE_DURATION, LIVE_EASE, LIVE_STAGGER } from './tokens';

const css = readFileSync(join(import.meta.dir, '..', 'tokens.generated.css'), 'utf8');
const root = css.slice(css.indexOf(':root'), css.indexOf('}'));
const read = (name: string) => new RegExp(`--live-${name}:\\s*([^;]+);`).exec(root)?.[1]?.trim();

describe('motion tokens', () => {
  it('mirror the generated --live-motion-* durations', () => {
    for (const [key, seconds] of Object.entries(LIVE_DURATION)) {
      expect(read(`motion-${key}`)).toBe(`${Math.round(seconds * 1000)}ms`);
    }
  });

  it('mirror the generated --live-ease-* curves', () => {
    for (const [key, points] of Object.entries(LIVE_EASE)) {
      expect(read(`ease-${key}`)).toBe(`cubic-bezier(${points.join(', ')})`);
    }
  });

  it('stagger in reading order, capped', () => {
    expect(enterDelay(0)).toBe(0);
    expect(enterDelay(2)).toBeCloseTo(2 * LIVE_STAGGER.step);
    expect(enterDelay(500)).toBeCloseTo(LIVE_STAGGER.maxSteps * LIVE_STAGGER.step);
    expect(enterDelay(-3)).toBe(0);
  });
});
