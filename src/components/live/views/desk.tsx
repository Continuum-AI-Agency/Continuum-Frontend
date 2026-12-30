'use client';

// What every piece of a composed view reads besides its own block: the figures table, the notes by
// the series they sit on, the size and the language; and, where the surface can send a message, how
// a choice is asked.

import type { LiveComposedFigure } from '@continuum/contracts';
import { createContext, useContext } from 'react';
import { cn } from '@/lib/utils';
import type { ArchetypeLocale } from '../archetypes/copy';
import { formatFigureValue, NOT_MEASURED_GLYPH } from '../archetypes/format';
import type { ArchetypeSize } from '../archetypes/types';
import { type AnnotationBlock, type FiguresById, windowLabel } from './build';

export type ViewDesk = {
  figures: FiguresById;
  notes: ReadonlyMap<string, AnnotationBlock[]>;
  size: ArchetypeSize;
  locale: ArchetypeLocale;
};

const DeskContext = createContext<ViewDesk | null>(null);
export const ViewDeskProvider = DeskContext.Provider;

export function useViewDesk(): ViewDesk {
  const desk = useContext(DeskContext);
  if (!desk) throw new Error('A composed-view piece was drawn outside <ComposedView/>');
  return desk;
}

/** Sends `text` as the person's message. Null where nothing listens: choices then read as text. */
export type AskFromView = (text: string) => void;
const AskContext = createContext<AskFromView | null>(null);
export const ViewAskProvider = AskContext.Provider;
export const useViewAsk = (): AskFromView | null => useContext(AskContext);

export function figureTitle(figure: LiveComposedFigure, locale: ArchetypeLocale): string {
  const window = windowLabel(figure, locale);
  return [figure.label, figure.entity, window].filter(Boolean).join(' · ');
}

/** One figure in its unit; the metric it is rides as its tooltip and accessible name. */
export function Figure({
  figure,
  className,
}: {
  figure: LiveComposedFigure | undefined;
  className?: string;
}) {
  const { locale } = useViewDesk();
  if (!figure) return <span className={className}>{NOT_MEASURED_GLYPH}</span>;
  const title = figureTitle(figure, locale);
  return (
    <span
      className={cn('font-mono tabular-nums', className)}
      data-figure-ref={figure.id}
      title={title}
    >
      {formatFigureValue(figure, locale)}
      <span className="sr-only"> ({title})</span>
    </span>
  );
}

export function BlockTitle({ children }: { children: string | undefined }) {
  return children ? <p className="font-medium text-[var(--live-ink)] text-sm">{children}</p> : null;
}
