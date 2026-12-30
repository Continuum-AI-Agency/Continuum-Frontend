'use client';

// «Lo nuevo de tu competencia» on Ahora, as the approved S2 draws it: the title with the day it was
// seen, what a competitor launched, and a foot with why it matters and the alert's own button («Ver
// la pared», which asks the chat). The approved screen also shows the ads themselves: the Backend's
// alert names the competitor and the count but carries no ad pictures yet.

import type { LiveLocale, LiveModule } from '@continuum/contracts';
import type { ReactNode } from 'react';
import { useArchetypeAction } from '../../archetypes/actions';
import { PlaceFoot, PlaceHead, PlaceLink } from './kit';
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
