// What a pointed mark says, as words: the name of the thing it stands for and its figures, read
// from the shape the form drew (never from the screen). One map per shape, keyed the way the form
// tags its marks (`data-form-item`), so the readout beside a hovered bar, the accessible name of
// that bar and the context Jaina receives all speak of the same item. Pure: no React.

import type { LiveFigure } from '@continuum/contracts';
import type { ArchetypeLocale } from '../archetypes/copy';
import { formatDelta, formatFigureValue } from '../archetypes/format';
import type { VisualShape } from './shape';
import { say } from './types';

export type PointRead = { title: string; lines: string[] };

/** The most figures one readout lists (a subject with many figures shows its first ones). */
const MAX_LINES = 4;

function figureLine(figure: LiveFigure, locale: ArchetypeLocale, named = true): string {
  const value =
    figure.value === null ? say(locale, 'sin dato', 'no data') : formatFigureValue(figure, locale);
  const delta = figure.delta ? ` (${formatDelta(figure.delta, figure, locale)})` : '';
  return named ? `${figure.label} ${value}${delta}` : `${value}${delta}`;
}

/** Every pointable key of a shape and what its readout says. */
export function pointReads(shape: VisualShape, locale: ArchetypeLocale): Map<string, PointRead> {
  const out = new Map<string, PointRead>();
  switch (shape.kind) {
    case 'items': {
      for (const item of shape.items) {
        const extra = item.extra
          .slice(0, MAX_LINES - 1)
          .map((figure) => figureLine(figure, locale));
        out.set(item.key, {
          title: item.label,
          lines: [`${shape.metric.label} ${figureLine(item.figure, locale, false)}`, ...extra],
        });
      }
      break;
    }
    case 'subjects': {
      for (const subject of shape.subjects) {
        const lines = subject.figures
          .slice(0, MAX_LINES)
          .map((figure) => figureLine(figure, locale));
        out.set(subject.key, { title: subject.label, lines });
        // A mark for one figure of one subject (`subject:figure`) reads that figure first.
        for (const figure of subject.figures)
          out.set(`${subject.key}:${figure.label}`, {
            title: subject.label,
            lines: [figureLine(figure, locale)],
          });
      }
      // A figure read across the subjects (a dumbbell's row), unless a subject has that key.
      const keys = new Set(shape.subjects.map((subject) => subject.key));
      for (const label of new Set(shape.subjects.flatMap((s) => s.figures.map((f) => f.label)))) {
        if (keys.has(label)) continue;
        const lines = shape.subjects.slice(0, MAX_LINES).flatMap((subject) => {
          const figure = subject.figures.find((candidate) => candidate.label === label);
          return figure ? [`${subject.label} ${figureLine(figure, locale, false)}`] : [];
        });
        out.set(label, { title: label, lines });
      }
      break;
    }
    case 'stages': {
      for (const stage of shape.stages) {
        const lines = [figureLine(stage.figure, locale)];
        if (stage.fromPrevious != null)
          lines.push(
            `${Math.round(stage.fromPrevious * 1000) / 10}% ${say(locale, 'del paso anterior', 'of the previous step')}`,
          );
        out.set(stage.key, { title: stage.label, lines });
      }
      break;
    }
    case 'figure': {
      const lines = [figureLine(shape.figure, locale, false)];
      if (shape.target)
        lines.push(`${say(locale, 'meta', 'target')} ${figureLine(shape.target, locale, false)}`);
      out.set(shape.figure.label, { title: shape.figure.label, lines });
      break;
    }
    case 'figures': {
      for (const figure of shape.figures)
        out.set(figure.label, {
          title: figure.label,
          lines: [figureLine(figure, locale, false)],
        });
      break;
    }
    case 'series': {
      for (const [index, point] of (shape.series[0]?.points ?? []).entries()) {
        const lines = shape.series.slice(0, MAX_LINES).map((line) => {
          const value = line.points[index]?.value ?? null;
          const figure = { label: line.label, value, unit: shape.metric.unit };
          return figureLine(
            shape.metric.currency ? { ...figure, currency: shape.metric.currency } : figure,
            locale,
            shape.series.length > 1,
          );
        });
        out.set(point.t, { title: point.t, lines });
      }
      break;
    }
    // Flows and bubbles draw their own readout beside the mark (flow.tsx, map.tsx).
    case 'flows':
    case 'bubbles':
      break;
  }
  return out;
}

/** A pointable mark's accessible name: its title, then what its readout lists. */
export function pointName(read: PointRead): string {
  return read.lines.length > 0 ? `${read.title}: ${read.lines.join(', ')}` : read.title;
}
