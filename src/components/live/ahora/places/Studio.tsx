'use client';

// «Tu estudio» on Ahora, as the approved S1/S2 draw it: the Library's pieces waiting for review as
// tiles, each marked «Lista», and one link to review them (the module's own review form). The
// Library's review queue carries no picture, so a tile shows the piece's name.

import type { LiveAction, LiveLocale, LiveModule } from '@continuum/contracts';
import type { ReactNode } from 'react';
import { useArchetypeAction } from '../../archetypes/actions';
import { ahoraPlaceCopy } from './copy';
import { PlaceFoot, PlaceHead, PlaceLink, PlaceTile } from './kit';
import type { StudioPiece } from './placeReads';

const SHOWN = 3;

export function AhoraStudio({
  title,
  module,
  studio,
  locale,
  tools,
}: {
  title: string;
  module: LiveModule;
  studio: { pieces: StudioPiece[]; review: LiveAction | null };
  locale: LiveLocale;
  tools?: ReactNode;
}) {
  const copy = ahoraPlaceCopy(locale).studio;
  const run = useArchetypeAction(module);
  const { pieces, review } = studio;
  return (
    <div className="group/place relative min-w-0" data-testid="live-ahora-studio">
      <PlaceHead
        className="items-center"
        sub={copy.ready(pieces.length)}
        title={title}
        tools={tools}
      />
      <div className="mt-2.5 grid grid-cols-3 gap-2">
        {pieces.slice(0, SHOWN).map((piece) => (
          <PlaceTile alt={piece.name} key={piece.key} src={null} video={piece.video}>
            <span className="absolute inset-x-2 top-1/2 line-clamp-3 -translate-y-1/2 text-center font-semibold text-[12px] text-[var(--live-ink)] leading-tight">
              {piece.name}
            </span>
            <span className="absolute bottom-1.5 left-1.5 rounded-[5px] bg-success px-1.5 py-px font-bold text-[10.5px] text-[white]">
              {copy.badge}
            </span>
          </PlaceTile>
        ))}
      </div>
      <PlaceFoot
        action={
          review ? (
            <PlaceLink onClick={() => run(review)}>
              {pieces.length === 1 ? copy.review : copy.reviewAll(pieces.length)}
            </PlaceLink>
          ) : null
        }
      >
        {copy.foot}
      </PlaceFoot>
    </div>
  );
}
