import { afterEach, describe, expect, it } from 'bun:test';
import { cleanup, render } from '@testing-library/react';
import { memo, useState } from 'react';
import { PresenceProvider, usePresence } from './PresenceContext';

const onlineUsers: never[] = [];
const remoteCursors = {};
const updateCursor = () => {};
const updatePresence = () => {};

describe('PresenceProvider', () => {
  afterEach(cleanup);

  it('keeps one context value while its inputs are unchanged, so consumers do not re-render', () => {
    let consumerRenders = 0;
    const Consumer = memo(function Consumer() {
      usePresence();
      consumerRenders += 1;
      return null;
    });
    let bump: () => void = () => {};
    function Shell() {
      const [tick, setTick] = useState(0);
      bump = () => setTick((value) => value + 1);
      return (
        <PresenceProvider
          onlineUsers={onlineUsers}
          currentUserId="user-1"
          remoteCursors={remoteCursors}
          updateCursor={updateCursor}
          updatePresence={updatePresence}
          status="SUBSCRIBED"
          isLoading={false}
        >
          <span data-tick={tick} />
          <Consumer />
        </PresenceProvider>
      );
    }

    const { rerender } = render(<Shell />);
    expect(consumerRenders).toBe(1);
    rerender(<Shell />);
    bump();
    rerender(<Shell />);
    expect(consumerRenders).toBe(1);
  });

  it('answers a stable empty presence outside a provider', () => {
    const seen: unknown[] = [];
    function Probe() {
      seen.push(usePresence());
      return null;
    }
    const { rerender } = render(<Probe />);
    rerender(<Probe />);
    expect(seen[0]).toBe(seen[1]);
  });
});
