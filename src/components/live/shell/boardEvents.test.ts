// A section's «Live» row and its parts, opened from the left menu: in place when Live is on screen,
// otherwise on arrival at `/dashboard?canvas=<id>&go=<part>`, whose `go` the shell reads once.

import { afterEach, describe, expect, it } from 'bun:test';
import type { TabIndexTarget } from '../index/model';
import {
  decodePart,
  encodePart,
  type LiveBoardRequest,
  listenForLiveBoards,
  liveBoardHref,
  requestLiveBoard,
} from './boardEvents';

const BOARD = '0b6f2a52-6d5c-4c3e-9a57-9d8e2f1c4b10';
const MODULE = '5f3c1d2e-8a9b-4c7d-a6e5-3b2c1d0e9f8a';

const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
  window.history.replaceState(null, '', '/');
});

describe('parts in the address', () => {
  it('writes and reads the opening, a module and an element', () => {
    const parts: TabIndexTarget[] = [
      { kind: 'opening' },
      { kind: 'module', id: MODULE },
      { kind: 'element', id: 'execute-acciones' },
    ];
    for (const part of parts) expect(decodePart(encodePart(part))).toEqual(part);
  });

  it('refuses what names no part', () => {
    for (const raw of [null, '', 'module:nope', 'element:<script>', 'section:kpis']) {
      expect(decodePart(raw)).toBeNull();
    }
  });

  it('links a starter board by id and Ejecutar by its tab, with the part', () => {
    expect(liveBoardHref({ board: { kind: 'canvas', canvasId: BOARD } })).toBe(
      `/dashboard?canvas=${BOARD}`,
    );
    expect(
      liveBoardHref({
        board: { kind: 'execute' },
        part: { kind: 'element', id: 'execute-plan' },
      }),
    ).toBe('/dashboard?tab=execute&go=element%3Aexecute-plan');
  });
});

describe('requestLiveBoard', () => {
  it('says nobody answered when Live is not on screen', () => {
    expect(requestLiveBoard({ board: { kind: 'execute' } })).toBe(false);
  });

  it('opens the board and its part through a mounted shell', () => {
    const opened: LiveBoardRequest[] = [];
    cleanups.push(
      listenForLiveBoards({ open: (request) => opened.push(request), arrive: () => {} }),
    );
    const request: LiveBoardRequest = {
      board: { kind: 'canvas', canvasId: BOARD },
      part: { kind: 'module', id: MODULE },
    };
    expect(requestLiveBoard(request)).toBe(true);
    expect(opened).toEqual([request]);
  });

  it('ignores a request that names no board', () => {
    const opened: unknown[] = [];
    cleanups.push(
      listenForLiveBoards({ open: (request) => opened.push(request), arrive: () => {} }),
    );
    const event = new CustomEvent('live:open-board', {
      detail: { board: { kind: 'canvas', canvasId: 'x' } },
      cancelable: true,
    });
    expect(window.dispatchEvent(event)).toBe(true);
    expect(opened).toEqual([]);
  });
});

describe('arrival', () => {
  it('goes to the part the link named, then drops it from the address', () => {
    window.history.replaceState(null, '', `/dashboard?canvas=${BOARD}&go=module%3A${MODULE}`);
    const arrived: TabIndexTarget[] = [];
    cleanups.push(listenForLiveBoards({ open: () => {}, arrive: (part) => arrived.push(part) }));
    expect(arrived).toEqual([{ kind: 'module', id: MODULE }]);
    expect(window.location.search).toBe(`?canvas=${BOARD}`);
  });
});
