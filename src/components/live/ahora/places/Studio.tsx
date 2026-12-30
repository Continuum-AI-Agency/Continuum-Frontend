'use client';

// «Tu estudio» on Ahora, as the approved S1/S2 draw it: the Library's pieces waiting for review as
// tiles with their pictures, each marked «Lista», a dashed card for each piece still being made,
// and one link to review them (the module's own review form). A piece with no picture, or one whose
// stored picture no longer loads, shows its name.

import type { LiveLocale, LiveModule } from '@continuum/contracts';
import type { ReactNode } from 'react';
import { Spinner } from '@/components/icons';
import { useArchetypeAction } from '../../archetypes/actions';
import { ahoraPlaceCopy } from './copy';
import { PlaceFoot, PlaceHead, PlaceLink, PlaceTile } from './kit';
import type { StudioRead } from './placeReads';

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
  studio: StudioRead;
  locale: LiveLocale;
  tools?: ReactNode;
}) {
  const copy = ahoraPlaceCopy(locale).studio;
  const run = useArchetypeAction(module);
  const { pieces, review } = studio;
  const making = studio.making.slice(0, Math.max(0, SHOWN - Math.min(pieces.length, SHOWN)));
  return (
    <div className="group/place relative min-w-0" data-testid="live-ahora-studio">
      <PlaceHead
        className="items-center"
        sub={pieces.length > 0 ? copy.ready(pieces.length) : undefined}
        title={title}
        tools={tools}
      />
      <div className="mt-2.5 grid grid-cols-3 gap-2">
        {pieces.slice(0, SHOWN).map((piece) => (
          <PlaceTile
            alt={piece.name}
            fallback={
              <span className="absolute inset-x-2 top-1/2 line-clamp-3 -translate-y-1/2 text-center font-semibold text-[12px] text-[var(--live-ink)] leading-tight">
                {piece.name}
              </span>
            }
            key={piece.key}
            src={piece.thumbnailUrl}
            video={piece.video}
          >
            <span className="absolute bottom-1.5 left-1.5 z-[3] rounded-[5px] bg-success px-1.5 py-px font-bold text-[10.5px] text-[white]">
              {copy.badge}
            </span>
          </PlaceTile>
        ))}
        {making.map((piece) => (
          <div
            className="flex aspect-[4/5] min-w-0 flex-col items-center justify-center gap-1.5 rounded-[10px] border border-[var(--live-line)] border-dashed px-2 text-center"
            data-testid="live-ahora-studio-making"
            key={piece.key}
          >
            <Spinner
              aria-hidden="true"
              className="size-3.5 animate-spin text-[var(--live-ink-muted)]"
            />
            <span className="line-clamp-3 font-semibold text-[12px] text-[var(--live-ink)] leading-tight">
              {piece.name}
            </span>
            <span className="text-[11px] text-[var(--live-ink-muted)] leading-tight">
              {piece.note}
            </span>
          </div>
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
