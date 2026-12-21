// The panel tabs' ordering and overflow rules: the starters (Pagos, Orgánico, Creativos) come right
// after Ahora in their own order and only when the Backend made them; archived boards wait in the
// Archivo; tabs that do not fit go to "N más" while the open one always stays in sight.

import { describe, expect, it } from 'bun:test';
import type { LiveCanvas } from '@continuum/contracts';
import { fitTabs, starterKindOf, tabCanvases } from './LiveTabs';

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

  it('is not a starter when a person made it, whatever its name', () => {
    expect(starterKindOf({ name: 'Pagos', createdBy: 'someone' })).toBeNull();
    expect(starterKindOf({ name: 'Pagos Q4', createdBy: null })).toBeNull();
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

  it('leaves archived boards to the Archivo', () => {
    const list = [board('a', 'Kept'), board('b', 'Gone', { archivedAt: '2026-12-02T00:00:00Z' })];
    expect(tabCanvases(list).map((canvas) => canvas.id)).toEqual(['a']);
    expect(tabCanvases(undefined)).toEqual([]);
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
});
