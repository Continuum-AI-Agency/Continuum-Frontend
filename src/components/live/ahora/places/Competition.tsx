'use client';

// «Lo nuevo de tu competencia» on Ahora, as the approved S2 draws it: the title with the day it was
// seen, the newest ads side by side (the stored picture, else the competitor's name; under it the
// competitor and the ad's headline), what launched, and a foot with why it matters and the alert's
// own button («Ver la pared», which asks the chat). The day only: the stored launch has no hour.

import type { LiveLocale, LiveModule } from '@continuum/contracts';
import type { ReactNode } from 'react';
import { useArchetypeAction } from '../../archetypes/actions';
import { PlaceFoot, PlaceHead, PlaceLink, PlaceTile } from './kit';
import type { CompetitionRead } from './placeReads';

export function AhoraCompetition({
  title,
  module,
  news,
  tools,
}: {
  title: string;
  module: LiveModule;
  news: CompetitionRead;
  locale: LiveLocale;
  tools?: ReactNode;
}) {
  const run = useArchetypeAction(module);
  const action = news.action;
  return (
    <div className="group/place relative min-w-0" data-testid="live-ahora-competition">
      <PlaceHead sub={news.when ?? undefined} title={title} tools={tools} />
      {news.ads.length > 0 ? (
        // Two small tiles at any width: a full-width slot must not blow the ads up to a poster.
        <div className="mt-2.5 grid grid-cols-[repeat(2,minmax(0,240px))] gap-2">
          {news.ads.map((ad) => (
            <figure className="m-0 min-w-0" data-testid="live-ahora-competition-ad" key={ad.id}>
              <PlaceTile
                alt={`${ad.competitor} · ${ad.headline}`}
                className="aspect-[4/3]"
                fallback={
                  <span className="absolute inset-x-2 top-1/2 line-clamp-2 -translate-y-1/2 text-center font-semibold text-[12px] text-[var(--live-ink-muted)] leading-tight">
                    {ad.competitor}
                  </span>
                }
                src={ad.thumbnailUrl}
              />
              <figcaption className="mt-1 truncate text-[11.5px] text-[var(--live-ink-muted)]">
                <b className="font-semibold text-[var(--live-ink)]">{ad.competitor}</b> ·{' '}
                {ad.headline}
              </figcaption>
            </figure>
          ))}
        </div>
      ) : null}
      <p className="mt-2 text-[13.5px] text-[var(--live-ink)] leading-[1.45]">{news.headline}</p>
      {news.body || action ? (
        <PlaceFoot
          action={
            action ? <PlaceLink onClick={() => run(action)}>{action.label}</PlaceLink> : undefined
          }
        >
          {news.body}
        </PlaceFoot>
      ) : null}
    </div>
  );
}
