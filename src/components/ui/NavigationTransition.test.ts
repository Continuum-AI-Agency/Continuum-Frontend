// Live's own updates never start a view transition: while one waits for the browser, React drops
// every event, and Live's Suspense reveals started one right when the chat opened.

import { describe, expect, it } from 'bun:test';
import { pageUpdatesAnimate } from './NavigationTransition';

describe('pageUpdatesAnimate', () => {
  it('is off on Live and the pages under it', () => {
    expect(pageUpdatesAnimate('/dashboard')).toBe(false);
    expect(pageUpdatesAnimate('/dashboard/classic')).toBe(false);
  });

  it('stays on everywhere else, including pages whose name only starts like Live', () => {
    expect(pageUpdatesAnimate('/jaina')).toBe(true);
    expect(pageUpdatesAnimate('/settings/general')).toBe(true);
    expect(pageUpdatesAnimate('/dashboards')).toBe(true);
    expect(pageUpdatesAnimate('/')).toBe(true);
  });
});
