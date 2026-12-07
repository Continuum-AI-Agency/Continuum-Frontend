'use client';

// narrative — Jaina's prose with the figures it cites listed beside it, so every number in the
// sentences can be checked against the read that produced it. Paragraphs are a small Markdown
// subset (bold, italic, code, links); anything else reads as plain text. A citation marker ("[2]")
// that points at a listed figure draws as a superscript matching that figure's number. A small
// module shows the first paragraph and lets the reader open the rest.

import { Quote } from 'lucide-react';
import { Fragment, type ReactNode, useState } from 'react';
import { useArchetypeCopy } from '../copy';
import { ArchetypeRoot, Caption, DeltaChip, FigureValue } from '../primitives';
import type { ArchetypeViewProps } from '../types';

const INLINE =
  /(\*\*[^*]+\*\*|\*[^*\s][^*]*\*|`[^`]+`|\[[^\]]+\]\((?:https?:\/\/|\/)[^)\s]+\)|\[\d{1,2}\](?!\())/g;
const CITATION = /^\[(\d{1,2})\]$/;

/** The citation markers in these paragraphs, when every one names a listed figure. */
export function citesFigures(paragraphs: readonly string[], figureCount: number): boolean {
  const markers = paragraphs.flatMap((paragraph) => paragraph.match(/\[\d{1,2}\](?!\()/g) ?? []);
  return (
    markers.length > 0 &&
    markers.every((marker) => {
      const n = Number(marker.slice(1, -1));
      return n >= 1 && n <= figureCount;
    })
  );
}

/** A paragraph's inline Markdown as React nodes; unknown syntax stays text. */
export function renderInline(text: string, citations = false): ReactNode[] {
  return text.split(INLINE).map((part, index) => {
    const key = `${index}:${part.slice(0, 12)}`;
    const citation = CITATION.exec(part);
    if (citation)
      return citations ? (
        <sup
          className="ml-px font-medium text-[0.7em] text-muted-foreground tabular-nums"
          key={key}
        >
          {citation[1]}
        </sup>
      ) : (
        <Fragment key={key}>{part}</Fragment>
      );
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4)
      return <strong key={key}>{part.slice(2, -2)}</strong>;
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code className="rounded bg-muted px-1 text-[0.9em]" key={key}>
          {part.slice(1, -1)}
        </code>
      );
    }
    const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(part);
    if (link) {
      const [, label, href] = link;
      const external = href?.startsWith('http');
      return (
        <a
          className="text-primary underline-offset-4 hover:underline"
          href={href}
          key={key}
          {...(external ? { rel: 'noreferrer', target: '_blank' } : {})}
        >
          {label}
        </a>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2)
      return <em key={key}>{part.slice(1, -1)}</em>;
    return <Fragment key={key}>{part}</Fragment>;
  });
}

export function NarrativeView({ data, size }: ArchetypeViewProps<'narrative'>) {
  const copy = useArchetypeCopy();
  const [open, setOpen] = useState(false);
  const clamp = size === 'S' || (size === 'M' && data.paragraphs.length > 2);
  const paragraphs = clamp && !open ? data.paragraphs.slice(0, 1) : data.paragraphs;
  const figures = data.figures ?? [];
  const cited = citesFigures(data.paragraphs, figures.length);
  return (
    <ArchetypeRoot archetype="narrative" size={size}>
      {data.headline ? (
        <p className="font-semibold leading-snug @md/archetype:text-base">{data.headline}</p>
      ) : null}
      <div className="flex min-w-0 flex-col gap-2 leading-relaxed @2xl/archetype:max-w-prose">
        {paragraphs.map((paragraph, index) => (
          <p key={`${index}:${paragraph.slice(0, 24)}`}>{renderInline(paragraph, cited)}</p>
        ))}
      </div>
      {clamp && data.paragraphs.length > 1 ? (
        <button
          aria-expanded={open}
          className="self-start text-primary text-xs underline-offset-4 hover:underline"
          onClick={() => setOpen((value) => !value)}
          type="button"
        >
          {open ? copy.readLess : copy.readMore}
        </button>
      ) : null}
      {figures.length > 0 ? (
        <section
          aria-label={copy.citedFigures}
          className="flex min-w-0 flex-col gap-1.5 border-t pt-2"
        >
          <p className="text-muted-foreground text-xs">{copy.citedFigures}</p>
          <ul className="flex flex-wrap gap-1.5">
            {figures.map((figure, index) => (
              <li
                className="inline-flex min-w-0 items-baseline gap-1.5 rounded-md border px-2 py-1 text-xs"
                key={`${figure.label}-${index}`}
              >
                {cited ? (
                  <span className="font-medium text-[0.85em] text-muted-foreground tabular-nums">
                    {index + 1}
                  </span>
                ) : null}
                <span className="text-muted-foreground">{figure.label}</span>
                <FigureValue figure={figure} />
                {figure.delta ? <DeltaChip delta={figure.delta} figure={figure} /> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {data.attribution ? (
        <Caption className="inline-flex items-center gap-1">
          <Quote aria-hidden="true" className="size-3" />
          {data.attribution}
        </Caption>
      ) : null}
    </ArchetypeRoot>
  );
}
