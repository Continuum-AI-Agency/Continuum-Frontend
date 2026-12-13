'use client';

// Jaina's brief as the canvas's title (owner decision 2026-12-11): one sentence over the whole page
// ("Purchases +22% vs. the same days last period"), the brief's key figures under it, large and in
// Continuum's violet, and the brief's own sentences, small, for whoever wants the detail. The
// title line and the goal's change are written by the Backend (homeTiles.ts briefHeadline); the
// key figures are the first figure each sentence cites, so each one answers its sentence.
//
// Stage 4 (open canvas): the title is the page's title step; the key figures stand open, without
// boxes, separated by a hairline — the lead figure in violet (the main figure), the others in ink.
//
// Only a ready brief draws here; a pending, missing or failed one keeps the archetype body, which
// already says why.

import type { LiveFigure, LiveModule, NarrativeData } from '@continuum/contracts';
import { Fragment, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { useArchetypeCopy } from '../archetypes/copy';
import { DeltaChip, FigureValue } from '../archetypes/primitives';
import { citesFigures, renderInline } from '../archetypes/renderers/Narrative';
import { LIVE_TYPE } from '../layout/typeScale';

export const LIVE_BRIEF_TYPE = 'home-brief';

const MAX_KEY_FIGURES = 3;
const MARKER = /\[(\d{1,2})\](?!\()/;
/** A signed number, a percent or an amount inside the title line: drawn in violet. */
const FIGURE_IN_TEXT = /((?<![\p{L}\p{N}])[+−-]?\d(?:[\d.,]*\d)?%?(?![\p{L}\p{N}]))/gu;

/** The brief's data when the module is a ready brief; null otherwise. */
export function briefDataOf(module: LiveModule): NarrativeData | null {
  if (module.type !== LIVE_BRIEF_TYPE || module.envelope.status !== 'ready') return null;
  const data = (module.envelope as { data?: unknown }).data as NarrativeData | undefined;
  return data && Array.isArray(data.paragraphs) && data.paragraphs.length > 0 ? data : null;
}

/** The first figure each sentence cites, in reading order, at most three. */
export function keyFiguresOf(data: NarrativeData): LiveFigure[] {
  const figures = data.figures ?? [];
  const picked: number[] = [];
  for (const paragraph of data.paragraphs) {
    const n = Number(MARKER.exec(paragraph)?.[1]);
    if (Number.isInteger(n) && n >= 1 && n <= figures.length && !picked.includes(n - 1)) {
      picked.push(n - 1);
    }
  }
  return picked
    .slice(0, MAX_KEY_FIGURES)
    .map((index) => figures[index])
    .filter((figure): figure is LiveFigure => Boolean(figure));
}

const withoutMarkers = (text: string) => text.replace(/\[\d{1,2}\]/g, '').trim();

/** The sentences under the title, minus one that only repeats it. */
export function detailOf(data: NarrativeData, title: string): string[] {
  return data.paragraphs.filter((paragraph) => withoutMarkers(paragraph) !== title);
}

function TitleLine({ text }: { text: string }): ReactNode {
  return text.split(FIGURE_IN_TEXT).map((part, index) =>
    index % 2 === 1 ? (
      <span className="text-primary" key={`${index}:${part}`}>
        {part}
      </span>
    ) : (
      <Fragment key={`${index}:${part.slice(0, 8)}`}>{part}</Fragment>
    ),
  );
}

export function BriefHeadline({ data }: { data: NarrativeData }) {
  const copy = useArchetypeCopy();
  const keys = keyFiguresOf(data);
  const cited = citesFigures(data.paragraphs, data.figures?.length ?? 0);
  const title = data.headline ?? data.paragraphs[0] ?? '';
  const plainTitle = cited ? withoutMarkers(title) : title;
  return (
    <div
      className="flex min-w-0 flex-col gap-5 pt-1 pb-2"
      data-archetype="narrative"
      data-testid="live-brief-headline"
    >
      <p className={cn('max-w-4xl', LIVE_TYPE.page)} data-testid="live-brief-title">
        <TitleLine text={plainTitle} />
      </p>
      {keys.length > 0 ? (
        <ul
          aria-label={copy.citedFigures}
          className={cn(
            'grid min-w-0 gap-x-8 gap-y-4',
            keys.length === 1 ? 'grid-cols-1 @md:max-w-sm' : 'grid-cols-1 @md:grid-cols-3',
          )}
        >
          {keys.map((figure, index) => {
            const lead = index === 0;
            return (
              <li
                className={cn(
                  'flex min-w-0 flex-col gap-1.5',
                  index > 0 && '@md:border-l @md:border-[var(--live-line)] @md:pl-8',
                )}
                data-testid="live-brief-key"
                key={`${figure.label}-${index}`}
              >
                <span className={cn('line-clamp-2', LIVE_TYPE.note)}>{figure.label}</span>
                <FigureValue
                  className={cn(
                    LIVE_TYPE.figure,
                    lead ? 'text-[var(--live-primary)]' : 'text-[var(--live-ink)]',
                  )}
                  figure={figure}
                />
                {figure.delta ? (
                  <DeltaChip className="flex-wrap" delta={figure.delta} figure={figure} />
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
      <div className="flex min-w-0 max-w-3xl flex-col gap-1 text-[var(--live-ink-muted)] text-sm leading-relaxed">
        {detailOf(data, plainTitle).map((paragraph, index) => (
          <p key={`${index}:${paragraph.slice(0, 24)}`}>{renderInline(paragraph, cited)}</p>
        ))}
      </div>
    </div>
  );
}
