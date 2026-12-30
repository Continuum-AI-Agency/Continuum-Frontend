'use client';

// «Semana orgánica» on Ahora, as the approved S1/S2 draw it: up to four figures in a row with
// hairlines between them, each with its label, its value (Geist, tabular) and, under it, its change
// (a comparison they all share is said once, on the first) or what it is measured against.

import type { LiveFigure, LiveLocale } from '@continuum/contracts';
import type { ReactNode } from 'react';
import { formatFigureValue } from '../../archetypes/format';
import { DeltaChip } from '../../archetypes/primitives';
import { PlaceHead } from './kit';
import { splitCode } from './Pacing';

function Figure({ figure, locale }: { figure: LiveFigure; locale: LiveLocale }) {
  const [amount, code] = splitCode(formatFigureValue(figure, locale));
  return (
    <li
      className="min-w-0 flex-1 border-[var(--live-line)] border-l px-4 first:border-l-0 first:pl-0"
      data-testid="live-ahora-organic-figure"
    >
      <span className="block truncate text-[12px] text-[var(--live-ink-muted)]">
        {figure.label}
      </span>
      <span className="mt-0.5 block whitespace-nowrap font-bold text-[21px] text-[var(--live-ink)] tabular-nums leading-[1.2] tracking-[-0.02em]">
        {amount}
        {code ? (
          <small className="ml-1 font-semibold text-[12px] text-[var(--live-ink-muted)] tracking-normal">
            {code}
          </small>
        ) : null}
      </span>
      {figure.delta ? (
        <DeltaChip className="flex-wrap text-[11.5px]" delta={figure.delta} figure={figure} />
      ) : figure.note ? (
        <span className="block truncate text-[11.5px] text-[var(--live-ink-muted)]">
          {figure.note}
        </span>
      ) : null}
    </li>
  );
}

export function AhoraOrganicWeek({
  title,
  figures,
  locale,
  tools,
}: {
  title: string;
  figures: readonly { figure: LiveFigure }[];
  locale: LiveLocale;
  tools?: ReactNode;
}) {
  return (
    <div className="group/place relative min-w-0" data-testid="live-ahora-organic-week">
      <PlaceHead title={title} tools={tools} />
      <ul className="mt-2.5 flex min-w-0 max-sm:flex-wrap max-sm:gap-y-3">
        {figures.map(({ figure }, index) => (
          <Figure figure={figure} key={`${figure.label}-${index}`} locale={locale} />
        ))}
      </ul>
    </div>
  );
}
