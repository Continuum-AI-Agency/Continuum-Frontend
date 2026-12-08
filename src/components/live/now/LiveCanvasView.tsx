'use client';

// One canvas, drawn: the solver places its modules and every module renders in its frame. Used
// for Now and an opened saved canvas (fitted to the stage, V3.1), and for the modules one session
// produced (a scrolling flow).

import type { LiveModule } from '@continuum/contracts';
import { LayoutGrid } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useMemo } from 'react';
import {
  ComparePair,
  useClientViewModules,
  useComparePairing,
  useExplainLevels,
  useShareCopy,
} from '@/components/live/share';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { cn } from '@/lib/utils';
import { FormsProvider } from '../forms/FormsProvider';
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
  /** Fit the canvas to its container's height (the Now stage); otherwise it flows and scrolls. */
  fit?: boolean;
};

export function LiveCanvasView({
  modules,
  order,
  canvasTurn,
  canvasLocked = false,
  emptyTitle,
  emptyBody,
  fit = false,
}: LiveCanvasViewProps) {
  const t = useTranslations('dashboard');
  // The client view (F40) keeps only client-marked, client-safe modules; a compared copy (F10)
  // is drawn with its original as one pair.
  const visible = useClientViewModules(modules);
  const { clientView } = useExplainLevels();
  const shareCopy = useShareCopy();
  // The client view hid every module: say why, not that the canvas is empty.
  const hiddenByClientView = clientView && visible.length === 0 && modules.length > 0;
  const pairing = useComparePairing(visible);
  // A pair draws two sides in its original's slot, so that slot is at least L wide.
  const laidOut = useMemo(
    () =>
      pairing.modules.map((module) =>
        pairing.pairOf(module.id) && (module.size === 'S' || module.size === 'M')
          ? { ...module, size: 'L' as const }
          : module,
      ),
    [pairing],
  );
  const options = useMemo(
    () => ({ canvasTurn, canvasLocked, order }),
    [canvasTurn, canvasLocked, order],
  );
  const layout = useMemo(() => solveLiveLayout(laidOut, options), [laidOut, options]);

  const placed =
    (layout.headline ? 1 : 0) + layout.focus.length + layout.rail.length + layout.shelf.length;
  if (placed === 0) {
    return (
      <Empty
        className={cn(
          'rounded-xl border border-dashed border-border/80 py-16',
          fit && 'm-4 md:absolute md:inset-0 md:m-6 md:border-transparent',
        )}
        data-testid="live-empty"
      >
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <LayoutGrid className="size-5" />
          </EmptyMedia>
          <EmptyTitle>
            {hiddenByClientView
              ? shareCopy.clientViewEmptyTitle
              : (emptyTitle ?? t('live_now_empty_title'))}
          </EmptyTitle>
          <EmptyDescription>
            {hiddenByClientView
              ? shareCopy.clientViewEmptyBody
              : (emptyBody ?? t('live_now_empty_body'))}
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  return (
    // Each module on the canvas draws with its own visual form (forms/choose).
    <FormsProvider modules={laidOut}>
      <LiveGrid
        layout={layout}
        modules={laidOut}
        fit={fit}
        options={options}
        renderModule={(module, placement) => {
          const pair = placement.zone === 'shelf' ? undefined : pairing.pairOf(module.id);
          return pair ? (
            // A fitted cell has a fixed height: the pair scrolls inside it, as a module body does.
            <div className="h-full min-h-0 overflow-y-auto">
              <ComparePair original={pair.original} copy={pair.copy} link={pair.link} />
            </div>
          ) : (
            <LiveModuleFrame
              module={module}
              state={placement.state}
              variant={
                placement.zone === 'shelf'
                  ? 'shelf'
                  : placement.zone === 'headline'
                    ? 'headline'
                    : 'full'
              }
            />
          );
        }}
      />
    </FormsProvider>
  );
}
