// Which modules switch their window and which chip reads as the current one. Generic modules only.

import { describe, expect, it } from 'bun:test';
import type { LiveModule } from '@continuum/contracts';
import { currentWindow, monthsOf, switchesWindow, windowsOf } from './WindowChips';

const module = (
  type: string,
  params: LiveModule['params'] = {},
  spec: Partial<LiveModule['spec']> = {},
): Pick<LiveModule, 'type' | 'params' | 'spec'> => ({
  type,
  params,
  spec: { tool: 't', args: {}, ...spec },
});

describe('window chips', () => {
  it('only a module whose catalog entry takes a range can switch its window', () => {
    expect(switchesWindow(module('paid-top-ads'))).toBe(true);
    expect(switchesWindow(module('paid-portfolio-lanes'))).toBe(false);
    expect(switchesWindow(module('no-such-type'))).toBe(false);
  });

  it('offers 3 days only where the read covers any span of days', () => {
    expect(windowsOf(module('paid-top-ads'))).toEqual(['last_7d', 'last_14d', 'last_30d']);
    expect(windowsOf(module('paid-metric-trend'))).toEqual([
      'last_3d',
      'last_7d',
      'last_14d',
      'last_30d',
    ]);
  });

  it('the current chip is the window the module reads, from its params or its read', () => {
    expect(currentWindow(module('paid-top-ads', { range: 'last_14d' }))).toBe('last_14d');
    expect(currentWindow(module('paid-top-ads', {}, { range: 'last_7d' }))).toBe('last_7d');
    // A custom span or no window at all lights no chip.
    expect(currentWindow(module('paid-top-ads', { range: '2026-11-01..2026-11-30' }))).toBeNull();
    expect(currentWindow(module('paid-top-ads'))).toBeNull();
  });
});

describe('monthsOf', () => {
  it('offers this month and last month on a module that reads calendar days', () => {
    expect(monthsOf({ type: 'paid-top-campaigns' }, '2026-12-11')).toEqual([
      { window: 'this_month', since: '2026-12-01', until: '2026-12-10' },
      { window: 'last_month', since: '2026-11-01', until: '2026-11-30' },
    ]);
  });

  it('leaves this month out on the first day, and offers nothing on a module without dates', () => {
    expect(monthsOf({ type: 'paid-top-campaigns' }, '2026-12-01').map((m) => m.window)).toEqual([
      'last_month',
    ]);
    expect(monthsOf({ type: 'home-brief' }, '2026-12-11')).toEqual([]);
  });
});
