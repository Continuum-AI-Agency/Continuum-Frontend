import { describe, expect, it, mock } from 'bun:test';

mock.module('@/components/organic/CreativeWorkspaceContext', () => ({
  CreativeWorkspaceProvider: ({ children }: { children: unknown }) => children,
  useCreativeWorkspace: () => null,
}));

const { paneSplit, defaultPaneSizes, expandedPaneLayout, narrowMainPane } = await import(
  './OrganicStudioShell'
);
const { holdsCanvasElsewhere, organicCanvasWindowHref } = await import('./OrganicCanvasSurface');

describe('defaultPaneSizes', () => {
  it('splits by weight and always sums to 100', () => {
    const sizes = defaultPaneSizes(['chat', 'canvas', 'planner']);
    expect(sizes.chat).toBeLessThan(sizes.canvas);
    expect(Math.round(sizes.chat + sizes.canvas + sizes.planner)).toBe(100);
    expect(defaultPaneSizes(['planner'])).toEqual({ planner: 100 } as never);
  });
});

describe('expandedPaneLayout', () => {
  it('collapses the other panes and restores the dragged sizes afterwards', () => {
    const saved = { current: null };
    const dragged = { chat: 20, canvas: 50, planner: 30 };
    expect(expandedPaneLayout(['chat', 'canvas', 'planner'], 'canvas', saved, dragged)).toEqual({
      chat: 0,
      canvas: 100,
      planner: 0,
    });
    expect(saved.current).toEqual(dragged);

    const restored = expandedPaneLayout(['chat', 'canvas', 'planner'], null, saved, {
      chat: 0,
      canvas: 100,
      planner: 0,
    });
    expect(restored).toEqual(dragged);
    expect(saved.current).toBeNull();
  });

  it('gives a pane opened while expanded its default share on restore', () => {
    const saved = { current: { chat: 40, canvas: 60 } };
    const restored = expandedPaneLayout(['chat', 'canvas', 'planner'], null, saved, {});
    expect(restored?.planner).toBeGreaterThan(0);
    const total = Object.values(restored ?? {}).reduce((sum, size) => sum + size, 0);
    expect(Math.round(total)).toBe(100);
  });

  it('does nothing when nothing was expanded', () => {
    expect(expandedPaneLayout(['chat'], null, { current: null }, { chat: 100 })).toBeNull();
  });
});

describe('narrowMainPane', () => {
  it('fills the screen with the preferred canvas or planner, never the chat', () => {
    const layout = {
      panes: ['chat' as const, 'canvas' as const, 'planner' as const],
      expanded: null,
    };
    expect(narrowMainPane(layout, 'planner')).toBe('planner');
    expect(narrowMainPane(layout, 'chat')).toBe('canvas');
    expect(narrowMainPane({ ...layout, expanded: 'planner' }, null)).toBe('planner');
    expect(narrowMainPane({ panes: ['chat'], expanded: null }, null)).toBeNull();
  });
});

describe('organicCanvasWindowHref', () => {
  it('keeps the locale prefix and carries the room', () => {
    expect(organicCanvasWindowHref('/es/organic', { roomId: 'r1', detached: true })).toBe(
      '/es/organic/canvas?roomId=r1&detached=1',
    );
    expect(organicCanvasWindowHref('/organic/canvas', {})).toBe('/organic/canvas');
  });
});

describe('holdsCanvasElsewhere', () => {
  it('routes saves to another holder only when this window is not writing or handing over', () => {
    expect(holdsCanvasElsewhere('yielded', 'popup')).toBe(true);
    expect(holdsCanvasElsewhere('denied', 'popup')).toBe(true);
    expect(holdsCanvasElsewhere('idle', 'popup')).toBe(true);
    expect(holdsCanvasElsewhere('yielding', 'me')).toBe(false);
    expect(holdsCanvasElsewhere('writer', 'me')).toBe(false);
    expect(holdsCanvasElsewhere('claiming', 'popup')).toBe(false);
    expect(holdsCanvasElsewhere('yielded', null)).toBe(false);
  });
});

it('keeps the chat split when switching stage and rejects collapsed or corrupt sizes', () => {
  expect(paneSplit(['chat', 'canvas'], '[32,68]')).toEqual({ chat: 32, canvas: 68 });
  expect(paneSplit(['chat', 'planner'], '[32,68]')).toEqual({ chat: 32, planner: 68 });
  expect(paneSplit(['chat', 'canvas', 'planner'], '[25,40,35]')).toEqual({
    chat: 25,
    canvas: 40,
    planner: 35,
  });
  for (const raw of [null, 'bad', '[0,100]', '[-5,105]', '[30,40]', '[40,30,30]', '["30",70]']) {
    expect(paneSplit(['chat', 'canvas'], raw)).toBeNull();
  }
});
