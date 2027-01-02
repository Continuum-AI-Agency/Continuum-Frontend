'use client';

// What Live tells the left menu (navigation v2, owner 2027-01-01 night), for a brand with Live: its
// starter boards, so each section's «Live» row opens the right one, and Ejecutar's open items for
// the Ejecutar entry. A chunk of its own, mounted only for a brand with Live: the canvases list
// (one small read, shared with Live's own page) and the count, once the page is idle. The count
// reads only what is stored; the approval queue's sync stays with Live's pages.

import { useEffect, useMemo } from 'react';
import { starterBoardsOf } from '@/components/live/canvases/starters';
import { useExecuteTabCount } from '@/components/live/execute/count';
import { useLiveCanvases } from '@/lib/live/api';
import { useAfterIdle } from '@/lib/live/useAfterIdle';
import type { MenuLive } from './menuModel';

export type LiveMenuFacts = Pick<MenuLive, 'boards' | 'executeCount'>;

export function LiveMenuBridge({
  brandId,
  onFacts,
}: {
  brandId: string;
  onFacts: (facts: LiveMenuFacts) => void;
}) {
  const canvases = useLiveCanvases(brandId);
  const idle = useAfterIdle();
  const executeCount = useExecuteTabCount(brandId, idle, { sync: false });
  const boards = useMemo(() => starterBoardsOf(canvases.data), [canvases.data]);
  useEffect(() => {
    onFacts({ boards, executeCount });
  }, [boards, executeCount, onFacts]);
  return null;
}
