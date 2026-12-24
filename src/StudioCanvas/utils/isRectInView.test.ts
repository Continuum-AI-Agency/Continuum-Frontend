import { describe, expect, it } from 'bun:test';
import { isRectInView } from './isRectInView';

const pane = { width: 1000, height: 600 };
const node = { x: 100, y: 100, width: 400, height: 400 };

describe('isRectInView', () => {
  it('sees a node the camera already frames', () => {
    expect(isRectInView(node, { x: 0, y: 0, zoom: 1 }, pane)).toBe(true);
  });

  // The busy-canvas case: the whole-room fit stops at the minimum zoom, so a flow appended below
  // the existing work stays outside the pane.
  it('reports a node below, beside, or only partly inside the pane', () => {
    expect(isRectInView({ ...node, y: 5000 }, { x: 0, y: 0, zoom: 0.5 }, pane)).toBe(false);
    expect(isRectInView(node, { x: -200, y: 0, zoom: 1 }, pane)).toBe(false);
    expect(isRectInView(node, { x: 0, y: 150, zoom: 1 }, pane)).toBe(false);
  });
});
