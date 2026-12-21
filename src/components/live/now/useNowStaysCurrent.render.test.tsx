// An open Now asks for its board again on a clock while the page is visible (useNowStaysCurrent),
// never while hidden, once when shown after a gap, and never for a saved board.

import { afterEach, describe, expect, it } from 'bun:test';
import { cleanup, render } from '@testing-library/react';
import { NOW_REFETCH_MS, useNowStaysCurrent } from './useNowStaysCurrent';

const EVERY_MS = 25;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function setVisibility(state: 'visible' | 'hidden') {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
  document.dispatchEvent(new Event('visibilitychange'));
}

function Probe({ onAsk, enabled }: { onAsk: () => void; enabled: boolean }) {
  useNowStaysCurrent(onAsk, enabled, EVERY_MS);
  return null;
}

afterEach(() => {
  cleanup();
  setVisibility('visible');
});

describe('useNowStaysCurrent', () => {
  it('asks again on its clock while the page is visible', async () => {
    setVisibility('visible');
    let asks = 0;
    render(<Probe enabled onAsk={() => (asks += 1)} />);
    expect(asks).toBe(0);
    await wait(EVERY_MS * 4 + 10);
    expect(asks).toBeGreaterThanOrEqual(2);
  });

  it('asks nothing while hidden, and once when shown after a gap', async () => {
    let asks = 0;
    render(<Probe enabled onAsk={() => (asks += 1)} />);
    setVisibility('hidden');
    await wait(EVERY_MS * 4);
    expect(asks).toBe(0);
    setVisibility('visible');
    expect(asks).toBe(1);
  });

  it('asks nothing for a saved board, and stops when unmounted', async () => {
    let asks = 0;
    const { unmount } = render(<Probe enabled={false} onAsk={() => (asks += 1)} />);
    await wait(EVERY_MS * 3);
    expect(asks).toBe(0);
    unmount();
    let after = 0;
    const second = render(<Probe enabled onAsk={() => (after += 1)} />);
    second.unmount();
    await wait(EVERY_MS * 3);
    expect(after).toBe(0);
  });

  it('runs every five minutes by default', () => {
    expect(NOW_REFETCH_MS).toBe(5 * 60_000);
  });
});
