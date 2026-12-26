// The `continuum-live-canvas` hint (canvasHint.ts): brand ids only, newest first, at most eight,
// gone on a refusal and on sign-out. happy-dom's document.cookie stands in for the browser.

import { afterEach, describe, expect, it } from 'bun:test';
import {
  brandsInHint,
  forgetAllLiveBrands,
  forgetLiveBrand,
  hintNamesBrand,
  LIVE_CANVAS_HINT_COOKIE,
  rememberLiveBrand,
} from './canvasHint';

const brand = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const hint = () =>
  document.cookie
    .split('; ')
    .find((cookie) => cookie.startsWith(`${LIVE_CANVAS_HINT_COOKIE}=`))
    ?.slice(LIVE_CANVAS_HINT_COOKIE.length + 1) ?? '';

afterEach(() => forgetAllLiveBrands());

describe('brandsInHint / hintNamesBrand', () => {
  it('reads dot-separated uuids and ignores anything else', () => {
    expect(brandsInHint(`${brand(1)}.nope.${brand(2)}`)).toEqual([brand(1), brand(2)]);
    expect(brandsInHint(undefined)).toEqual([]);
    expect(hintNamesBrand(`${brand(1)}.${brand(2)}`, brand(2))).toBe(true);
    expect(hintNamesBrand(`${brand(1)}`, brand(2))).toBe(false);
    expect(hintNamesBrand('', brand(1))).toBe(false);
  });
});

describe('rememberLiveBrand / forgetLiveBrand', () => {
  it('keeps the newest first, once each, at most eight', () => {
    for (let n = 1; n <= 10; n += 1) rememberLiveBrand(brand(n));
    rememberLiveBrand(brand(5));
    const held = brandsInHint(hint());
    expect(held[0]).toBe(brand(5));
    expect(held).toHaveLength(8);
    expect(new Set(held).size).toBe(8);
    expect(held).not.toContain(brand(1));
  });

  it('forgets one brand, and every brand on sign-out', () => {
    rememberLiveBrand(brand(1));
    rememberLiveBrand(brand(2));
    forgetLiveBrand(brand(1));
    expect(brandsInHint(hint())).toEqual([brand(2)]);
    forgetAllLiveBrands();
    expect(hint()).toBe('');
  });
});
