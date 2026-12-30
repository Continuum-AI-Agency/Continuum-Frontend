'use client';

// «Lo que mejor funcionó» on Ahora, as the approved S1/S2 draw it: the best ads and the best posts
// of the window, three tiles each under a small label (what they are ranked on), each tile with its
// figure on the corner and a play mark on a video. A tile opens the piece where it lives.

import type { LiveLocale, LiveModule } from '@continuum/contracts';
import type { ReactNode } from 'react';
import { useArchetypeAction } from '../../archetypes/actions';
import { ahoraPlaceCopy } from './copy';
import { PlaceHead, PlaceTile } from './kit';
import type { BestRead, BestTile } from './placeReads';

function Tile({ tile, module }: { tile: BestTile; module: LiveModule }) {
  const run = useArchetypeAction(module);
  const face = (
    <PlaceTile alt={tile.caption} badge={tile.badge} src={tile.thumbnailUrl} video={tile.video} />
  );
  if (tile.href)
    return (
      <a
        className="block rounded-[10px] focus-visible:outline-2 focus-visible:outline-ring"
        href={tile.href}
        rel="noreferrer"
        target="_blank"
        title={tile.caption}
      >
        {face}
      </a>
    );
  if (tile.action) {
    const action = tile.action;
    return (
      <button
        className="block w-full rounded-[10px] focus-visible:outline-2 focus-visible:outline-ring"
        onClick={() => run(action)}
        title={tile.caption}
        type="button"
      >
        {face}
      </button>
    );
  }
  return <div title={tile.caption}>{face}</div>;
}

export function AhoraBest({
  title,
  groups,
  locale,
  tools,
}: {
  title: string;
  groups: readonly { module: LiveModule; read: BestRead }[];
  locale: LiveLocale;
  tools?: ReactNode;
}) {
  const copy = ahoraPlaceCopy(locale).best;
  const window = groups.map(({ read }) => read.window).find(Boolean);
  const name = (module: LiveModule, read: BestRead) =>
    module.type === 'organic-top-posts'
      ? copy.posts
      : module.type === 'home-creative'
        ? copy.ads
        : (read.label ?? module.title);
  return (
    <div className="group/place relative min-w-0" data-testid="live-ahora-best">
      <PlaceHead className="items-center" sub={window} title={title} tools={tools} />
      {groups.map(({ module, read }) => (
        <section
          aria-label={name(module, read)}
          className="min-w-0"
          data-module-type={module.type}
          key={module.id}
        >
          <h3 className="mt-3 mb-1.5 flex gap-1.5 font-medium text-[11px] text-[var(--live-ink-muted)] uppercase tracking-[0.06em]">
            {name(module, read)}
            {read.label && name(module, read) !== read.label ? (
              <span className="text-[var(--live-ink-faint)] normal-case tracking-normal">
                · {read.label}
              </span>
            ) : null}
          </h3>
          <div className="grid grid-cols-3 gap-2">
            {read.tiles.map((tile) => (
              <Tile key={tile.id} module={module} tile={tile} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
