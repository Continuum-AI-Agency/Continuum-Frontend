'use client';

// «Creada en Live · {proyecto}» in the planner preview of a draft placed from Live (owner, 28 Dec,
// screen p2b): where it came from, «Volver a Live» to the tab, conversation and module, and
// «Abrir en Canvas» to the project's studio room when the origin names one.

import { liveCanvasHref, liveReturnHref, type PlannerLiveOrigin } from '@continuum/contracts';
import { useTranslations } from 'next-intl';
import { Radio, SquareArrowOutUpRight, WandSparkles } from '@/components/icons';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';

const SUB_KEY = {
  creative_card: 'plannerLiveFromCard',
  chat: 'plannerLiveFromChat',
  module: 'plannerLiveFromModule',
} as const;

export function PreviewLiveOrigin({ origin }: { origin: PlannerLiveOrigin }) {
  const uiText = useTranslations('organic');
  const canvasHref = liveCanvasHref(origin);
  return (
    <section
      data-testid="preview-live-origin"
      className="mx-3 mt-3 grid gap-1.5 rounded-lg border border-primary/25 bg-primary/5 px-3 py-2.5"
    >
      <p
        data-testid="preview-live-origin-title"
        className="flex items-center gap-1.5 text-sm font-semibold text-foreground"
      >
        <Radio aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-primary" />
        {origin.projectName
          ? uiText('plannerCreatedInLiveProject', { project: origin.projectName })
          : uiText('plannerCreatedInLive')}
      </p>
      <p data-testid="preview-live-origin-sub" className="text-xs text-muted-foreground">
        {uiText(SUB_KEY[origin.surface])}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Link
          href={liveReturnHref(origin)}
          data-testid="preview-live-origin-back"
          className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'h-7 gap-1.5 text-xs')}
        >
          <Radio aria-hidden="true" className="h-3.5 w-3.5" />
          {uiText('plannerBackToLive')}
        </Link>
        {canvasHref ? (
          <Link
            href={canvasHref}
            data-testid="preview-live-origin-canvas"
            className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), 'h-7 gap-1.5 text-xs')}
          >
            <WandSparkles aria-hidden="true" className="h-3.5 w-3.5" />
            {uiText('plannerOpenInCanvas')}
            <SquareArrowOutUpRight aria-hidden="true" className="h-3 w-3" />
          </Link>
        ) : null}
      </div>
    </section>
  );
}
