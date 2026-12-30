'use client';

// «Anuncios que se cansan» on Ahora, as the approved S1 draws it: the tiring ad's picture and name,
// the figures of its case (frequency, cost per result, days running; an older alert's spend and its
// reason in a sentence) and the module's own buttons (swap the creative, ask Jaina). The approved
// «Hacer 3 variaciones» waits for a credit-spending variation action behind an approval. Both are paid: while the brand waits to pay they say «En pausa». With no
// ad tiring there is no place: the slot draws as before (the plan folds it).

import type { LiveLocale, LiveModule } from '@continuum/contracts';
import type { ReactNode } from 'react';
import { MessageCircle, Sparkles } from '@/components/icons';
import { cn } from '@/lib/utils';
import { useArchetypeAction } from '../../archetypes/actions';
import { formatFigureValue } from '../../archetypes/format';
import { useLivePaused } from '../paused';
import { ahoraPlaceCopy } from './copy';
import { PlaceButton, PlaceHead, PlacePausedButton, PlaceTile } from './kit';
import type { FadingRead } from './placeReads';

const WINDOW = /·\s*(\d+\s*(?:d[ií]as|days))\s*$/i;

export function AhoraFading({
  title,
  module,
  fading,
  locale,
  tools,
}: {
  title: string;
  module: LiveModule;
  fading: FadingRead;
  locale: LiveLocale;
  tools?: ReactNode;
}) {
  const copy = ahoraPlaceCopy(locale);
  const paused = useLivePaused();
  const run = useArchetypeAction(module);
  return (
    <div className="group/place relative min-w-0" data-testid="live-ahora-fading">
      <PlaceHead
        className="items-center"
        sub={fading.readOn ?? fading.window ?? undefined}
        title={title}
        tools={tools}
      />
      <div
        className={cn(
          'mt-2.5 grid min-w-0 gap-4',
          fading.thumbnailUrl ? 'grid-cols-[112px_minmax(0,1fr)]' : 'grid-cols-1',
        )}
      >
        {fading.thumbnailUrl ? (
          <PlaceTile alt={fading.name} src={fading.thumbnailUrl} video />
        ) : null}
        <div className="min-w-0">
          <p className="font-semibold text-[14px] text-[var(--live-ink)]">«{fading.name}»</p>
          {fading.figures.length > 0 ? (
            <dl className="mt-2 grid grid-cols-3 gap-2.5">
              {fading.figures.map((figure) => (
                <div className="min-w-0" data-testid="live-ahora-fading-figure" key={figure.label}>
                  <dt className="truncate text-[12px] text-[var(--live-ink-muted)]">
                    {figure.label.replace(WINDOW, '').trim()}
                  </dt>
                  <dd className="mt-0.5 whitespace-nowrap font-bold font-mono text-[20px] text-[var(--live-ink)] tracking-[-0.02em]">
                    {formatFigureValue(figure, locale)}
                  </dd>
                  {figure.note ? (
                    <dd className="truncate text-[11.5px] text-[var(--live-ink-muted)]">
                      {figure.note}
                    </dd>
                  ) : null}
                </div>
              ))}
            </dl>
          ) : null}
          {fading.body ? (
            <p className="mt-3 text-[13.5px] text-[var(--live-ink)] leading-[1.45]">
              {fading.body}
            </p>
          ) : null}
          {fading.actions.length > 0 ? (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {fading.actions.map((action, index) =>
                paused ? (
                  <PlacePausedButton
                    key={action.label}
                    label={action.label}
                    tag={copy.fading.paused}
                  />
                ) : (
                  <PlaceButton
                    key={action.label}
                    look={index === 0 ? 'apply' : 'plain'}
                    onClick={() => run(action)}
                  >
                    {action.kind === 'ask' ? (
                      <MessageCircle aria-hidden="true" />
                    ) : (
                      <Sparkles aria-hidden="true" />
                    )}
                    {action.label}
                  </PlaceButton>
                ),
              )}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
