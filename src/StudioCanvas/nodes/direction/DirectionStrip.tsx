// The cut at a glance: one block per shot, in direction order, each as wide as its share of the
// running time. Drawn twice: in the node body, and at card scale on the zoomed-out canvas, where
// the type grows with the card title so the shot count and the seconds still read at 30%.

import {
  type DirectionShot,
  type DirectionTransitionType,
  directionTotalSec,
} from '@continuum/contracts';
import { useTranslations as useUiTranslations } from 'next-intl';
import { Film, Sparkles } from '@/components/icons';
import { cn } from '@/lib/utils';
import { shotSeconds, shotTitle } from './directionDraft';

export function DirectionTotal({
  sequence,
  className,
}: {
  sequence: readonly DirectionShot[];
  className?: string;
}) {
  const translateUi = useUiTranslations('studio');
  return (
    <span data-testid="direction-total" className={cn('tabular-nums', className)}>
      {translateUi('directionTotal', {
        count: sequence.length,
        seconds: shotSeconds(directionTotalSec(sequence)),
      })}
    </span>
  );
}

/** A shot's leading edge drawn as what it comes in through: a dissolve, black, or white. */
const TRANSITION_SLIVER: Record<DirectionTransitionType, string> = {
  crossDissolve: 'bg-gradient-to-r from-foreground/60 to-transparent',
  fade: 'bg-black',
  dipWhite: 'bg-white ring-1 ring-inset ring-border',
};

export function DirectionStrip({
  sequence,
  size = 'body',
}: {
  sequence: readonly DirectionShot[];
  size?: 'body' | 'card';
}) {
  const translateUi = useUiTranslations('studio');
  const card = size === 'card';
  return (
    <ol
      data-testid="direction-strip"
      className={cn(
        'flex w-full overflow-hidden rounded-md',
        card ? 'h-full gap-1.5' : 'h-16 gap-0.5',
      )}
    >
      {sequence.map((shot, index) => {
        const generated = shot.prompt !== undefined;
        const title = shotTitle(shot) ?? translateUi('directionLibraryClip');
        const Icon = generated ? Sparkles : Film;
        const transition = shot.transition;
        const transitionLabel =
          transition &&
          translateUi('directionTransition', {
            type: transition.type,
            seconds: shotSeconds(transition.durationSec),
          });
        return (
          <li
            key={shot.id}
            data-testid="direction-shot"
            data-shot-id={shot.id}
            data-source={generated ? 'prompt' : 'library'}
            data-transition={transition?.type}
            title={`${index + 1}. ${title} · ${shotSeconds(shot.durationSec)}`}
            style={{ flexGrow: shot.durationSec, flexBasis: 0 }}
            className={cn(
              'direction-shot relative flex min-w-0 flex-col justify-between overflow-hidden',
              card ? 'rounded-md px-3 py-2' : 'rounded-[3px] px-1.5 py-1',
            )}
          >
            {transition ? (
              <span
                data-testid="direction-transition"
                role="img"
                aria-label={transitionLabel}
                title={transitionLabel}
                className={cn(
                  'absolute inset-y-0 left-0',
                  card ? 'w-2' : 'w-1',
                  TRANSITION_SLIVER[transition.type],
                )}
              />
            ) : null}
            <span
              className={cn(
                'flex min-w-0 items-center gap-1 text-muted-foreground',
                card ? 'text-2xl' : 'text-[10px] leading-tight',
              )}
            >
              <Icon className={cn('flex-none', card ? 'size-6' : 'size-2.5')} aria-hidden />
              <span className="truncate">{title}</span>
            </span>
            <span
              className={cn(
                'truncate font-medium tabular-nums text-foreground',
                card ? 'text-3xl' : 'text-xs',
              )}
            >
              {shotSeconds(shot.durationSec)}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
