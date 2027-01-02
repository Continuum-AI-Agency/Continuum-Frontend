// A board a Claude conversation opened is new until this person opens it (navigation v2, mockups
// 08/12). Invented boards.

import { afterEach, describe, expect, it } from 'bun:test';
import type { LiveCanvas } from '@continuum/contracts';
import { act, cleanup, renderHook } from '@testing-library/react';
import { freshClaudeBoards, useFreshBoards } from './freshBoards';

const NOW = new Date('2027-01-01T18:00:00Z');
const hoursAgo = (hours: number) => new Date(NOW.getTime() - hours * 3_600_000).toISOString();
const board = (id: string, name: string, createdAt: string): LiveCanvas =>
  ({
    id,
    brandId: '00000000-0000-4000-8000-000000000001',
    name,
    kind: 'saved',
    locked: false,
    moduleIds: [],
    turn: 0,
    createdBy: '00000000-0000-4000-8000-0000000000aa',
    createdAt,
    updatedAt: createdAt,
  }) as LiveCanvas;

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe('freshClaudeBoards', () => {
  it('lists Claude’s boards from the last 48 h not opened here, newest first', () => {
    const list = [
      board('a', 'Claude · 31 dic · Costo por venta', hoursAgo(20)),
      board('b', 'Claude · 1 ene · Ventas por ciudad', hoursAgo(1)),
      board('c', 'Lanzamiento de enero', hoursAgo(1)),
      board('d', 'Claude · 28 dic · Alcance', hoursAgo(60)),
    ];
    expect(freshClaudeBoards(list, new Set(), NOW)).toEqual(['b', 'a']);
    expect(freshClaudeBoards(list, new Set(['b']), NOW)).toEqual(['a']);
  });
});

describe('useFreshBoards', () => {
  const brand = '00000000-0000-4000-8000-000000000001';

  it('keeps a new board new until it is opened, and remembers that here', async () => {
    const list = [board('b', 'Claude · 1 ene · Ventas por ciudad', new Date().toISOString())];
    const { result, rerender } = renderHook(
      ({ open }: { open: string | null }) => useFreshBoards(brand, list, open),
      { initialProps: { open: null as string | null } },
    );
    await act(async () => {});
    expect([...result.current.fresh]).toEqual(['b']);
    expect(result.current.toAnnounce).toEqual(['b']);
    rerender({ open: 'b' });
    await act(async () => {});
    expect(result.current.fresh.size).toBe(0);
    cleanup();
    const again = renderHook(() => useFreshBoards(brand, list, null));
    await act(async () => {});
    expect(again.result.current.fresh.size).toBe(0);
  });

  it('announces a board once', async () => {
    const list = [board('b', 'Claude · 1 ene · Ventas por ciudad', new Date().toISOString())];
    const { result } = renderHook(() => useFreshBoards(brand, list, null));
    await act(async () => {});
    act(() => result.current.announced('b'));
    expect(result.current.toAnnounce).toEqual([]);
    expect([...result.current.fresh]).toEqual(['b']);
    cleanup();
    const again = renderHook(() => useFreshBoards(brand, list, null));
    await act(async () => {});
    expect(again.result.current.toAnnounce).toEqual([]);
  });
});
