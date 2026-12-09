// How each archetype's marks become the selection's elements. Pure functions of the module's own
// data (never of what was measured on screen), so a renderer's hook-in is one call and the Backend
// reads the same keys back off the same data: a comparison subject is keyed by its subject key, a
// ranked row by its item key, a point by its series and instant.

import type {
  BreakdownData,
  ComparisonData,
  FunnelData,
  LiveFigure,
  LiveMediaItem,
  LiveModule,
  LiveRankedItem,
  LiveSelectionElement,
  LiveTimeseriesPoint,
  TableData,
  TimeseriesData,
} from '@continuum/contracts';

/** The figure as drawn: its number and the unit a person reads it in (currency code over "currency"). */
function drawn(figure: LiveFigure | undefined): Pick<LiveSelectionElement, 'value' | 'unit'> {
  if (!figure || figure.value === null) return {};
  return { value: figure.value, unit: figure.currency ?? figure.unit };
}

/** A subject's column in a comparison ("Meta", "TikTok @brand"): the bar the person points at. */
export function comparisonSubjectElement(
  subject: ComparisonData['subjects'][number],
): LiveSelectionElement {
  return { kind: 'bar', label: subject.label, key: subject.key, ...drawn(subject.figures[0]) };
}

/** One figure of one subject: "Meta · Spend". The subject stays the key so its platform carries. */
export function comparisonFigureElement(
  subject: ComparisonData['subjects'][number],
  figure: LiveFigure,
): LiveSelectionElement {
  return {
    kind: 'cell',
    label: `${subject.label} · ${figure.label}`,
    key: subject.key,
    ...drawn(figure),
  };
}

/** A point of a series, the day or hour it stands for as its range. */
export function timeseriesPointElement(
  data: Pick<TimeseriesData, 'unit' | 'currency'>,
  series: { key: string; label: string },
  point: LiveTimeseriesPoint,
): LiveSelectionElement {
  return {
    kind: 'point',
    label: point.t,
    key: point.t,
    series: series.key,
    ...(point.value === null ? {} : { value: point.value, unit: data.currency ?? data.unit }),
    from: point.t,
  };
}

/** Every series that measured something at `t`: pointing at an instant points at all of them. */
export function timeseriesInstantElements(data: TimeseriesData, t: string): LiveSelectionElement[] {
  return data.series.flatMap((series) => {
    const point = series.points.find((candidate) => candidate.t === t && candidate.value !== null);
    return point ? [timeseriesPointElement(data, series, point)] : [];
  });
}

export function rankedItemElement(item: LiveRankedItem): LiveSelectionElement {
  return { kind: 'row', label: item.label, key: item.key, ...drawn(item.figure) };
}

/** A table row is named by its entity or first text cell, valued by its first figure. */
export function tableRowElement(
  row: TableData['rows'][number],
  columns: TableData['columns'],
): LiveSelectionElement {
  const cells = columns.map((column) => row.cells[column.key]);
  const named =
    cells.find((cell) => cell?.entity)?.entity?.name ??
    cells.find((cell) => cell?.text)?.text ??
    row.key;
  const figure = cells.find((cell) => cell?.figure)?.figure;
  return { kind: 'row', label: named, key: row.key, ...drawn(figure) };
}

export function mediaItemElement(item: LiveMediaItem): LiveSelectionElement {
  const label = item.caption?.trim().slice(0, 80) || item.entity?.name || item.id;
  return { kind: 'card', label, key: item.id, ...drawn(item.figures?.[0]) };
}

export function breakdownSliceElement(
  slice: BreakdownData['slices'][number],
): LiveSelectionElement {
  return { kind: 'segment', label: slice.label, key: slice.key, ...drawn(slice.figure) };
}

export function funnelStageElement(stage: FunnelData['stages'][number]): LiveSelectionElement {
  return { kind: 'stage', label: stage.label, key: stage.key, ...drawn(stage.figure) };
}

/** The whole module, for a question that is not about one part of it. */
export function moduleElement(module: Pick<LiveModule, 'title'>): LiveSelectionElement {
  return { kind: 'module', label: module.title };
}
