import { describe, expect, it } from 'bun:test';
import { creativeCanvasPath as contractsPath } from '@continuum/contracts';
import { creativeCanvasPath } from './events';

// events.ts spells the Canvas room path itself so contracts' creative-workspace module stays out
// of Live's first load; it must stay the path contracts builds.
describe('creativeCanvasPath', () => {
  it('is the path contracts builds, with and without a session', () => {
    for (const [room, session] of [
      ['00000000-0000-4000-8000-00000000c0a1', 'thread-1'],
      ['00000000-0000-4000-8000-00000000c0a1', null],
      ['00000000-0000-4000-8000-00000000c0a1', undefined],
      ['room with spaces & marks', 'sesión/1'],
    ] as const) {
      expect(creativeCanvasPath(room, session)).toBe(contractsPath(room, session));
    }
    expect(creativeCanvasPath('r1', 's1')).toBe(
      '/organic?roomId=r1&panes=chat%2Ccanvas&sessionId=s1',
    );
  });
});
