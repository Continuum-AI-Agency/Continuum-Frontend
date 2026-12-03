'use client';

// One canvas, drawn: the solver places its modules and every module renders in its frame. Used
// for Now, for an opened saved canvas, and for the modules one session produced.

import type { LiveModule } from '@continuum/contracts';
import { LayoutGrid } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useMemo } from 'react';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { LiveGrid } from '../layout/LiveGrid';
import { solveLiveLayout } from '../layout/solver';
import { LiveModuleFrame } from './LiveModuleFrame';

type LiveCanvasViewProps = {
  modules: readonly LiveModule[];
  /** The canvas order (`canvas.moduleIds`): its first module is the headline. */
  order?: readonly string[];
  canvasTurn?: number;
  canvasLocked?: boolean;
  emptyTitle?: string;
  emptyBody?: string;
};

export function LiveCanvasView({
  modules,
  order,
  canvasTurn,
  canvasLocked = false,
  emptyTitle,
  emptyBody,
}: LiveCanvasViewProps) {
  const t = useTranslations('dashboard');
  const layout = useMemo(
    () => solveLiveLayout(modules, { canvasTurn, canvasLocked, order }),
    [modules, canvasTurn, canvasLocked, order],
  );

  const placed =
    (layout.headline ? 1 : 0) + layout.focus.length + layout.rail.length + layout.shelf.length;
  if (placed === 0) {
    return (
      <Empty
        className="rounded-xl border border-dashed border-border/80 py-16"
        data-testid="live-empty"
      >
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <LayoutGrid className="size-5" />
          </EmptyMedia>
          <EmptyTitle>{emptyTitle ?? t('live_now_empty_title')}</EmptyTitle>
          <EmptyDescription>{emptyBody ?? t('live_now_empty_body')}</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  return (
    <LiveGrid
      layout={layout}
      modules={modules}
      renderModule={(module, placement) => (
        <LiveModuleFrame
          module={module}
          state={placement.state}
          variant={placement.zone === 'shelf' ? 'shelf' : 'full'}
        />
      )}
    />
  );
}
