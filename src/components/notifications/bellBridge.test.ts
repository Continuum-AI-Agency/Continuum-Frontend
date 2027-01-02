// The bell's count and open request, shared with a menu that stands in for it on a phone
// (navigation v2: Live's phone bar has no bell; «…» carries «Notificaciones» with the count).

import { afterEach, describe, expect, it } from 'bun:test';
import { act, cleanup, renderHook } from '@testing-library/react';
import { onBellOpenRequest, publishBellCount, requestBellOpen, useBellCount } from './bellBridge';

afterEach(() => {
  cleanup();
  publishBellCount(0);
});

describe('the bell bridge', () => {
  it('hands the bell’s unread count to whoever reads it, and follows it', () => {
    publishBellCount(3);
    const { result } = renderHook(() => useBellCount());
    expect(result.current).toBe(3);
    act(() => publishBellCount(5));
    expect(result.current).toBe(5);
  });

  it('reaches the bell when another control asks it to open, until it stops listening', () => {
    let opened = 0;
    const stop = onBellOpenRequest(() => {
      opened += 1;
    });
    requestBellOpen();
    expect(opened).toBe(1);
    stop();
    requestBellOpen();
    expect(opened).toBe(1);
  });
});
