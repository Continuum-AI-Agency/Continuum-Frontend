// The panel tabs' ordering and overflow rules. Navigation v2 (owner, 2027-01-01): the top bar holds
// Ahora and the tabs people made (by hand, from a Claude chat, from the MCP); the starters
// (Canales Pagos, Orgánico, Creativos) and Ejecutar moved to the left menu. Archived boards wait in
// the Archivo; tabs that do not fit go to "N más" while Ahora and the open one stay in sight; on a
// phone the strip scrolls and "+N" counts the tabs out of view.

import { describe, expect, it } from 'bun:test';
import type { LiveCanvas } from '@continuum/contracts';
import { customTabCanvases, starterBoardsOf } from '../canvases/starters';
import { fitTabs, starterKindOf, tabCanvases } from './LiveTabs';
import { tabsOutOfView } from './tabStrip';

const board = (id: string, name: string, extra: Partial<LiveCanvas> = {}): LiveCanvas => ({
  id,
  brandId: '00000000-0000-4000-8000-000000000001',
  name,
  kind: 'saved',
  locked: false,
  moduleIds: [],
  turn: 0,
  createdBy: '00000000-0000-4000-8000-000000000002',
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  ...extra,
});

describe('starterKindOf', () => {
  it('names the Backend-made starters in either language, accents or not', () => {
    expect(starterKindOf({ name: 'Pagos', createdBy: null })).toBe('paid');
    expect(starterKindOf({ name: 'Canales pagos', createdBy: null })).toBe('paid');
    expect(starterKindOf({ name: 'Paid', createdBy: null })).toBe('paid');
    expect(starterKindOf({ name: 'Orgánico', createdBy: null })).toBe('organic');
    expect(starterKindOf({ name: 'organico', createdBy: null })).toBe('organic');
    expect(starterKindOf({ name: 'Creative', createdBy: null })).toBe('creative');
  });

  it('knows each starter under the name the Backend gives it today, in both languages', () => {
    // Backend App/live/starters.ts: «Canales pagos» / "Paid channels", «Orgánico» / "Organic",
    // «Creativos» / "Creatives". An English brand's creative tab is "Creatives", plural.
    expect(starterKindOf({ name: 'Paid channels', createdBy: null })).toBe('paid');
    expect(starterKindOf({ name: 'Organic', createdBy: null })).toBe('organic');
    expect(starterKindOf({ name: 'Creativos', createdBy: null })).toBe('creative');
    expect(starterKindOf({ name: 'Creatives', createdBy: null })).toBe('creative');
  });

  it('is not a starter when a person made it, whatever its name', () => {
    expect(starterKindOf({ name: 'Pagos', createdBy: 'someone' })).toBeNull();
    expect(starterKindOf({ name: 'Pagos Q4', createdBy: null })).toBeNull();
  });
});

describe('starterBoardsOf', () => {
  // Navigation v2: the starters are the left menu's section boards, where the section's tools sit.
  it("makes an English brand's Creatives board the Creativos section's «Live», not a top-bar tab", () => {
    const list = [
      board('a', 'January launch'),
      board('c', 'Creatives', { createdBy: null }),
      board('p', 'Paid channels', { createdBy: null }),
    ];
    expect(starterBoardsOf(list)).toEqual({ paid: 'p', creative: 'c' });
    expect(customTabCanvases(list).map((canvas) => canvas.id)).toEqual(['a']);
  });
});

describe('tabCanvases', () => {
  it('puts the starters first, in their order, then the saved boards as listed', () => {
    const list = [
      board('a', 'Octubre'),
      board('b', 'Creativos', { createdBy: null }),
      board('n', 'Now', { kind: 'now' }),
      board('c', 'Pagos', { createdBy: null }),
      board('d', 'Weekly'),
      board('e', 'Orgánico', { createdBy: null }),
    ];
    expect(tabCanvases(list).map((canvas) => canvas.id)).toEqual(['c', 'e', 'b', 'a', 'd']);
  });

  it("puts an English brand's starters first too", () => {
    const list = [
      board('a', 'January launch'),
      board('b', 'Creatives', { createdBy: null }),
      board('c', 'Paid channels', { createdBy: null }),
      board('e', 'Organic', { createdBy: null }),
    ];
    expect(tabCanvases(list).map((canvas) => canvas.id)).toEqual(['c', 'e', 'b', 'a']);
  });

  it('leaves archived boards to the Archivo', () => {
    const list = [board('a', 'Kept'), board('b', 'Gone', { archivedAt: '2026-12-02T00:00:00Z' })];
    expect(tabCanvases(list).map((canvas) => canvas.id)).toEqual(['a']);
    expect(tabCanvases(undefined)).toEqual([]);
  });
});

describe('customTabCanvases', () => {
  it('keeps the boards people made, in their order, and leaves out the starters and Now', () => {
    const list = [
      board('a', 'Octubre'),
      board('b', 'Creativos', { createdBy: null }),
      board('n', 'Now', { kind: 'now' }),
      board('c', 'Pagos', { createdBy: null }),
      board('d', 'Claude · 1 ene · Ventas por ciudad', { createdBy: null }),
      board('e', 'Orgánico', { createdBy: null }),
    ];
    expect(customTabCanvases(list).map((canvas) => canvas.id)).toEqual(['a', 'd']);
  });

  it('leaves archived boards to the Archivo', () => {
    const list = [board('a', 'Kept'), board('b', 'Gone', { archivedAt: '2026-12-02T00:00:00Z' })];
    expect(customTabCanvases(list).map((canvas) => canvas.id)).toEqual(['a']);
    expect(customTabCanvases(undefined)).toEqual([]);
  });
});

describe('fitTabs', () => {
  it('shows everything when it fits', () => {
    expect(fitTabs([80, 80, 80], 300, 70, 0)).toEqual({ visible: [0, 1, 2], hidden: [] });
  });

  it('sends what does not fit to "N más", keeping room for it', () => {
    // 300 of room, 70 for "N más": 230 left, so two 80px tabs fit and two go to the list.
    expect(fitTabs([80, 80, 80, 80], 300, 70, 0)).toEqual({ visible: [0, 1], hidden: [2, 3] });
  });

  it('keeps the open tab in sight, in the last place, when it would fall in the list', () => {
    expect(fitTabs([80, 80, 80, 80], 300, 70, 3)).toEqual({ visible: [0, 3], hidden: [1, 2] });
  });

  it('drops as many as it takes for a wide open tab', () => {
    expect(fitTabs([80, 80, 80, 200], 300, 70, 3)).toEqual({ visible: [3], hidden: [0, 1, 2] });
  });

  // Navigation v2: Ahora is the bar's fixed first tab, so it is pinned and a wide open tab pushes
  // the other tabs out first.
  it('keeps a pinned tab (Ahora) in the row, in its place, and drops the others first', () => {
    // Ahora 79, three saved panels, the open one 226 wide.
    const widths = [79, 130, 98, 226];
    expect(fitTabs(widths, 380, 88, 3)).toEqual({ visible: [3], hidden: [0, 1, 2] });
    expect(fitTabs(widths, 380, 88, 3, [0])).toEqual({ visible: [0, 3], hidden: [1, 2] });
  });

  it('keeps both the open tab and the pinned one', () => {
    expect(fitTabs([80, 80, 80, 80, 80], 300, 70, 4, [2])).toEqual({
      visible: [2, 4],
      hidden: [0, 1, 3],
    });
  });

  it('a pinned index that is not a tab changes nothing', () => {
    expect(fitTabs([80, 80, 80, 80], 300, 70, 0, [-1])).toEqual({
      visible: [0, 1],
      hidden: [2, 3],
    });
  });
});

describe('tabsOutOfView (the phone strip’s "+N")', () => {
  const view = { left: 0, right: 200 };

  it('counts nothing when every tab is wholly in view', () => {
    expect(
      tabsOutOfView(
        [
          { left: 0, right: 90 },
          { left: 92, right: 190 },
        ],
        view,
      ),
    ).toBe(0);
  });

  it('counts the tabs past the right edge, a cut one included', () => {
    const tabs = [
      { left: 0, right: 90 },
      { left: 92, right: 230 },
      { left: 232, right: 320 },
    ];
    expect(tabsOutOfView(tabs, view)).toBe(2);
  });

  it('counts the tabs scrolled away to the left too', () => {
    const tabs = [
      { left: -120, right: -30 },
      { left: -28, right: 60 },
      { left: 62, right: 150 },
      { left: 152, right: 260 },
    ];
    expect(tabsOutOfView(tabs, view)).toBe(3);
  });

  it('forgives a sub-pixel edge', () => {
    expect(tabsOutOfView([{ left: -0.4, right: 200.6 }], view)).toBe(0);
  });

  it('counts every tab before the strip is laid out', () => {
    expect(
      tabsOutOfView(
        [
          { left: 0, right: 0 },
          { left: 0, right: 0 },
        ],
        { left: 0, right: 0 },
      ),
    ).toBe(2);
  });
});
