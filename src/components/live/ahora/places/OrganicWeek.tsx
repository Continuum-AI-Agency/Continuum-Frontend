'use client';

// «Semana orgánica» on Ahora, as the approved S1/S2 draw it: up to four of the week's figures in a
// row with hairlines between them, each with its label, its value («48,200», «9 de 15», «+212»)
// and, under it, its change (a shared comparison said once), its note («6 no salieron») or the day
// it was read. A figure the networks have not measured yet says so in words («Sin medir
// todavía»), never «—».

import type { ReactNode } from 'react';
import { DeltaChip } from '../../archetypes/primitives';
import { PlaceHead } from './kit';
import type { OrganicFigure } from './placeReads';

function Figure({ figure, value, measured, note }: OrganicFigure) {
  return (
    <li
      className="min-w-0 flex-1 border-[var(--live-line)] border-l px-4 first:border-l-0 first:pl-0"
      data-testid="live-ahora-organic-figure"
    >
      <span className="block truncate text-[12px] text-[var(--live-ink-muted)]">
        {figure.label}
      </span>
      {measured ? (
        <span className="mt-0.5 block whitespace-nowrap font-bold text-[21px] text-[var(--live-ink)] tabular-nums leading-[1.2] tracking-[-0.02em]">
          {value}
        </span>
      ) : (
        <span
          className="mt-0.5 block truncate text-[13px] text-[var(--live-ink-muted)] leading-[1.95]"
          data-unmeasured=""
        >
          {value}
        </span>
      )}
      {figure.delta ? (
        <DeltaChip className="flex-wrap text-[11.5px]" delta={figure.delta} figure={figure} />
      ) : note ? (
        <span className="block truncate text-[11.5px] text-[var(--live-ink-muted)]">{note}</span>
      ) : null}
    </li>
  );
}

export function AhoraOrganicWeek({
  title,
  figures,
  tools,
}: {
  title: string;
  figures: readonly OrganicFigure[];
  tools?: ReactNode;
}) {
  return (
    <div className="group/place relative min-w-0" data-testid="live-ahora-organic-week">
      <PlaceHead title={title} tools={tools} />
      <ul className="mt-2.5 flex min-w-0 max-sm:flex-wrap max-sm:gap-y-3">
        {figures.map((figure) => (
          <Figure key={figure.figure.label} {...figure} />
        ))}
      </ul>
    </div>
  );
}
