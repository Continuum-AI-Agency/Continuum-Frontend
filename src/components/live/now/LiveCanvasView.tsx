'use client';

// One canvas, drawn: the stream solver places its modules (the headline, then one section per
// turn, newest first) and every module renders in its frame. Used for Now and an opened saved
// canvas (the grid scrolls inside the stage), and for the modules one session produced (the page
// scrolls).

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
import { contentSizeOf } from '../forms/size';
import { LiveGrid } from '../layout/LiveGrid';
import { solveLiveStream, streamCount, streamOrder } from '../layout/solver';
import { CanvasLede } from './CanvasLede';
import { LiveModuleFrame } from './LiveModuleFrame';

type LiveCanvasViewProps = {
  modules: readonly LiveModule[];
  /** The canvas order (`canvas.moduleIds`): its first module is the headline. */
  order?: readonly string[];
  emptyTitle?: string;
  emptyBody?: string;
  /** The canvas fills a stage and scrolls inside it (Now); otherwise the page scrolls. */
  scroll?: boolean;
  /** A whole canvas (Now, an opened one): its filter line and Jaina's suggestions under the brief. */
  lede?: boolean;
};

export function LiveCanvasView({
  modules,
  order,
  emptyTitle,
  emptyBody,
  scroll = false,
  lede = false,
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
  // A paired original keeps the width its pair needs: its content alone would size it smaller.
  const stream = useMemo(
    () =>
      solveLiveStream(laidOut, order, (module) =>
        pairing.pairOf(module.id) ? null : contentSizeOf(module),
      ),
    [laidOut, order, pairing],
  );
  // Forms avoid repeats in the order a person reads the canvas: headline, then newest first.
  const readingOrder = useMemo(() => {
    const byId = new Map(laidOut.map((module) => [module.id, module]));
    return streamOrder(stream).flatMap((id) => byId.get(id) ?? []);
  }, [laidOut, stream]);

  const placed = streamCount(stream);
  if (placed === 0) {
    return (
      <Empty
        className={cn(
          'rounded-xl border border-dashed border-border/80 py-16',
          scroll && 'm-4 md:absolute md:inset-0 md:m-6 md:border-transparent',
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
    <FormsProvider modules={readingOrder}>
      <LiveGrid
        stream={stream}
        modules={laidOut}
        scroll={scroll}
        lede={lede ? <CanvasLede /> : undefined}
        renderModule={(module, { headline }) => {
          const pair = pairing.pairOf(module.id);
          return pair ? (
            // A cell has a fixed height: the pair scrolls inside it, as a module body does.
            <div className="h-full min-h-0 overflow-y-auto">
              <ComparePair original={pair.original} copy={pair.copy} link={pair.link} />
            </div>
          ) : (
            <LiveModuleFrame
              module={module}
              state="active"
              variant={headline ? 'headline' : 'full'}
            />
          );
        }}
      />
    </FormsProvider>
  );
}
