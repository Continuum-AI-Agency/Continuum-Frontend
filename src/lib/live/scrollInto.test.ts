import { afterEach, describe, expect, it } from 'bun:test';
import { scrollIntoScroller, scrollParentOf } from './scrollInto';

// happy-dom draws no layout, so each box states its own sizes and position.
function box(
  el: HTMLElement,
  rect: { top: number; height: number },
  scroll?: { client: number; total: number },
) {
  el.getBoundingClientRect = () =>
    ({
      top: rect.top,
      height: rect.height,
      bottom: rect.top + rect.height,
      left: 0,
      right: 0,
      width: 0,
      x: 0,
      y: rect.top,
      toJSON: () => ({}),
    }) as DOMRect;
  if (scroll) {
    Object.defineProperty(el, 'clientHeight', { value: scroll.client, configurable: true });
    Object.defineProperty(el, 'scrollHeight', { value: scroll.total, configurable: true });
  }
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('scrollIntoScroller', () => {
  it('scrolls only the canvas, never the clipped frame around it', () => {
    const frame = document.createElement('section');
    frame.style.overflowY = 'hidden';
    const canvas = document.createElement('main');
    canvas.style.overflowY = 'auto';
    const module = document.createElement('div');
    canvas.append(module);
    frame.append(canvas);
    document.body.append(frame);
    box(frame, { top: 0, height: 600 }, { client: 600, total: 900 });
    box(canvas, { top: 100, height: 500 }, { client: 500, total: 2000 });
    box(module, { top: 1100, height: 200 });
    const calls: { el: string; top: number }[] = [];
    frame.scrollTo = ((o: ScrollToOptions) =>
      calls.push({ el: 'frame', top: o.top ?? 0 })) as never;
    canvas.scrollTo = ((o: ScrollToOptions) =>
      calls.push({ el: 'canvas', top: o.top ?? 0 })) as never;

    expect(scrollParentOf(module)).toBe(canvas);
    scrollIntoScroller(module, { block: 'center', smooth: false });
    // 1100 - 100 = 1000 below the canvas top; centred in 500px: 1000 - (500 - 200) / 2 = 850.
    expect(calls).toEqual([{ el: 'canvas', top: 850 }]);
  });

  it('scrolls the window when no box scrolls (a phone)', () => {
    const module = document.createElement('div');
    document.body.append(module);
    box(module, { top: 300, height: 100 });
    const calls: number[] = [];
    const original = window.scrollTo;
    window.scrollTo = ((o: ScrollToOptions) => calls.push(o.top ?? 0)) as never;
    try {
      scrollIntoScroller(module, { block: 'start', smooth: false });
    } finally {
      window.scrollTo = original;
    }
    expect(calls).toEqual([300 + window.scrollY]);
  });
});
