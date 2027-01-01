// Escucha opened from outside Live's header: in place when the header is on screen, otherwise on
// arrival at Live through `?sheet=listening`, which the header reads once and drops.

import { afterEach, describe, expect, it } from 'bun:test';
import { listenForLiveSheets, liveSheetHref, liveSheetParam, requestLiveSheet } from './events';

const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
  window.history.replaceState(null, '', '/');
});

describe('requestLiveSheet', () => {
  it('says nobody answered when no Live header listens', () => {
    expect(requestLiveSheet('listening')).toBe(false);
  });

  it('opens the sheet through a mounted header and says so', () => {
    const opened: string[] = [];
    cleanups.push(listenForLiveSheets((sheet) => opened.push(sheet)));
    expect(requestLiveSheet('listening')).toBe(true);
    expect(opened).toEqual(['listening']);
  });

  it('stops answering once the header unmounts', () => {
    const stop = listenForLiveSheets(() => {});
    stop();
    expect(requestLiveSheet('listening')).toBe(false);
  });
});

describe('arriving with ?sheet=', () => {
  it('opens the asked sheet and drops only that param', () => {
    window.history.replaceState(null, '', '/dashboard?tab=now&sheet=listening#top');
    const opened: string[] = [];
    cleanups.push(listenForLiveSheets((sheet) => opened.push(sheet)));
    expect(opened).toEqual(['listening']);
    expect(`${window.location.pathname}${window.location.search}${window.location.hash}`).toBe(
      '/dashboard?tab=now#top',
    );
  });

  it('ignores a sheet it does not know and leaves the address alone', () => {
    window.history.replaceState(null, '', '/dashboard?sheet=elsewhere');
    const opened: string[] = [];
    cleanups.push(listenForLiveSheets((sheet) => opened.push(sheet)));
    expect(opened).toEqual([]);
    expect(window.location.search).toBe('?sheet=elsewhere');
  });
});

describe('the link and the param', () => {
  it('round-trip', () => {
    expect(liveSheetHref('listening')).toBe('/dashboard?sheet=listening');
    expect(liveSheetParam('listening')).toBe('listening');
    expect(liveSheetParam(null)).toBe(null);
  });
});
