'use client';

// Jaina's brief on Ahora, as the approved S1/S2 draw it: the title on one line over the whole page
// (its figures in violet) with «Escuchar» beside it, the brief's figures in one row (the first in
// violet, the currency small after the amount, the change under it), and the brief's sentences as
// one paragraph. Ahora gives the page's width to the brief: its suggested questions live in the
// chat (the brief's prompts column is not drawn here).
//
// Ahora's presentation only: other tabs and the shared view keep BriefHeadline as it is.

import type { LiveFigure, NarrativeData } from '@continuum/contracts';
import { cn } from '@/lib/utils';
import { useArchetypeCopy, useArchetypeLocale } from '../../archetypes/copy';
import { formatFigureValue } from '../../archetypes/format';
import { DeltaChip } from '../../archetypes/primitives';
import {
  citesFigures,
  withCitedValues,
  withoutCitationMarkers,
} from '../../archetypes/renderers/Narrative';
import { detailOf, TitleLine } from '../../now/BriefHeadline';
import { BriefListenButton } from '../../voice/BriefListenButton';
import { splitCode } from './Pacing';

const SHOWN = 3;

function Figure({ figure, lead }: { figure: LiveFigure; lead: boolean }) {
  const locale = useArchetypeLocale();
  const [amount, code] = splitCode(formatFigureValue(figure, locale));
  return (
    <li
      className="min-w-0 flex-1 border-[var(--live-line)] border-l px-[18px] first:border-l-0 first:pl-0"
      data-testid="live-brief-key"
    >
      <span className="block truncate text-[12px] text-[var(--live-ink-muted)]">
        {figure.label}
      </span>
      <span
        className={cn(
          'mt-1 block whitespace-nowrap font-bold text-[27px] tabular-nums leading-[1.15] tracking-[-0.02em]',
          lead ? 'text-[var(--live-primary)]' : 'text-[var(--live-ink)]',
        )}
      >
        {amount}
        {code ? (
          <small className="ml-1 font-semibold text-[13px] text-[var(--live-ink-muted)] tracking-normal">
            {code}
          </small>
        ) : null}
      </span>
      {figure.delta ? (
        <DeltaChip className="mt-1 flex-wrap" delta={figure.delta} figure={figure} />
      ) : null}
    </li>
  );
}

export function AhoraBrief({ data, brandId }: { data: NarrativeData; brandId?: string }) {
  const copy = useArchetypeCopy();
  const locale = useArchetypeLocale();
  const figures = data.figures ?? [];
  const cited = citesFigures(data.paragraphs, figures.length);
  // A cited figure reads as its value, without the reference mark: the figures stand above it.
  const plain = (text: string) =>
    cited ? withoutCitationMarkers(withCitedValues(text, figures, locale)) : text;
  const title = plain(data.headline ?? data.paragraphs[0] ?? '');
  const sentence = detailOf({ ...data, paragraphs: data.paragraphs.map(plain) }, title).join(' ');
  return (
    <div
      className="flex min-w-0 flex-col pb-1"
      data-archetype="narrative"
      data-testid="live-brief-headline"
    >
      <div className="flex min-w-0 items-start gap-4">
        <p
          className="min-w-0 flex-1 text-balance font-[650] text-[27px] text-[var(--live-ink)] leading-[35px] tracking-[-0.012em] max-sm:text-[22px] max-sm:leading-[30px]"
          data-testid="live-brief-title"
        >
          <TitleLine text={title} />
        </p>
        {brandId ? (
          <BriefListenButton
            brandId={brandId}
            className="-mr-2 mt-1 shrink-0"
            locale={locale}
            short
          />
        ) : null}
      </div>
      {figures.length > 0 ? (
        <ul
          aria-label={copy.citedFigures}
          className="mt-[18px] flex min-w-0 max-sm:flex-col max-sm:gap-3"
        >
          {figures.slice(0, SHOWN).map((figure, index) => (
            <Figure figure={figure} key={`${figure.label}-${index}`} lead={index === 0} />
          ))}
        </ul>
      ) : null}
      {sentence ? (
        <p className="mt-3.5 text-[13px] text-[var(--live-ink-muted)] leading-[1.55]">{sentence}</p>
      ) : null}
    </div>
  );
}
