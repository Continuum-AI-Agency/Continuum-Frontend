// What moves and when: an entrance plays once per chart, a refresh of the same chart snaps, and a
// change animates only when the person caused it.

import { afterEach, describe, expect, it } from 'bun:test';
import { cleanup, render } from '@testing-library/react';
import {
  ChartMotionKey,
  changeIsIntended,
  Grow,
  markIntent,
  resetChartMotion,
  staggerOf,
  useEntrance,
} from './motion';

afterEach(() => {
  cleanup();
  resetChartMotion();
});

function Probe() {
  return <span data-enter={String(useEntrance())} data-testid="probe" />;
}

describe('useEntrance', () => {
  it('plays the first time a chart key draws and never again (a refresh redraws it)', () => {
    const first = render(
      <ChartMotionKey value="module-1:bars">
        <Probe />
      </ChartMotionKey>,
    );
    expect(first.getByTestId('probe').getAttribute('data-enter')).toBe('true');
    first.unmount();
    const again = render(
      <ChartMotionKey value="module-1:bars">
        <Probe />
      </ChartMotionKey>,
    );
    expect(again.getByTestId('probe').getAttribute('data-enter')).toBe('false');
  });

  it('a bar wears the grow move on load only', () => {
    const { container, unmount } = render(
      <ChartMotionKey value="module-2:bars">
        <svg>
          <title>bars</title>
          <Grow from="bottom">
            <rect height={10} width={10} />
          </Grow>
        </svg>
      </ChartMotionKey>,
    );
    expect(container.querySelector('[data-form-motion="grow"]')).not.toBeNull();
    unmount();
    const redraw = render(
      <ChartMotionKey value="module-2:bars">
        <svg>
          <title>bars</title>
          <Grow from="bottom">
            <rect height={10} width={10} />
          </Grow>
        </svg>
      </ChartMotionKey>,
    );
    expect(redraw.container.querySelector('[data-form-motion="grow"]')).toBeNull();
  });
});

describe('intent', () => {
  it('a change counts as the person’s for a moment after they act, then as a refresh', () => {
    expect(changeIsIntended(1000)).toBe(false);
    markIntent(1000);
    expect(changeIsIntended(1500)).toBe(true);
    expect(changeIsIntended(4000)).toBe(false);
  });

  it('staggers bars but caps a long list', () => {
    expect(staggerOf(0)).toBe(0);
    expect(staggerOf(2)).toBeGreaterThan(staggerOf(1));
    expect(staggerOf(500)).toBe(staggerOf(1000));
  });
});
