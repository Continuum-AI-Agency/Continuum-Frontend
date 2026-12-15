'use client';

// Point-and-ask (F05) on a form. Every form tags the marks it draws for an item, subject or stage
// with `data-form-item="<key>"`; this hook makes those marks pointable exactly like the data
// view's rows: click or Enter/Space points at the element, shift/ctrl/cmd extends the selection,
// and the pointed-at mark says so. Inert outside a LiveSelectionProvider (a gallery, a shared page).
//
// Every other form (bars, slices, subjects, stages, figures) is read here too: hover, touch or
// focus on a mark shows a readout of its figures (pointRead.ts) and lights it while the rest dim;
// the arrows walk the chart's marks as one tab stop; click or Enter attaches it to the question.
// Forms with their own slots (`data-form-slot`: trends, flows, the bubble map) read themselves.

import type {
  LiveArchetype,
  LiveFigure,
  LiveModule,
  LiveSelectionElement,
  TimeseriesData,
} from '@continuum/contracts';
import { type RefObject, useEffect, useMemo, useRef, useState } from 'react';
import type { ArchetypeLocale } from '../archetypes/copy';
import { useLiveSelectionContext } from '../ask/context';
import { timeseriesInstantElements } from '../ask/elements';
import { dayOfInstant, onSharedDay, type SharedDay, shareReadDay } from './DayReader';
import { type PointRead, pointName, pointReads } from './pointRead';
import type { VisualShape } from './shape';

const KIND_BY_ARCHETYPE: Partial<Record<LiveArchetype, LiveSelectionElement['kind']>> = {
  ranked_list: 'row',
  table: 'row',
  breakdown: 'segment',
  media_grid: 'card',
  comparison: 'bar',
  funnel: 'stage',
  sankey: 'segment',
  bubble_map: 'point',
  metric_hero: 'card',
  gauge: 'card',
  kpi_strip: 'cell',
};

function drawn(
  figure: LiveFigure | undefined,
): Pick<LiveSelectionElement, 'metric' | 'value' | 'unit'> {
  if (!figure || figure.value === null) return {};
  return { metric: figure.label, value: figure.value, unit: figure.currency ?? figure.unit };
}

function cellOf(subject: { key: string; label: string }, figure: LiveFigure): LiveSelectionElement {
  return {
    kind: 'cell',
    label: `${subject.label} · ${figure.label}`,
    key: subject.key,
    ...drawn(figure),
  };
}

/** A figure across every subject (a dumbbell's row): one cell per subject, keyed by the label. */
function figureRows(shape: VisualShape): Map<string, LiveSelectionElement[]> {
  const out = new Map<string, LiveSelectionElement[]>();
  if (shape.kind !== 'subjects') return out;
  const keys = new Set(shape.subjects.map((subject) => subject.key));
  for (const subject of shape.subjects)
    for (const figure of subject.figures) {
      if (keys.has(figure.label) || figure.value === null) continue;
      out.set(figure.label, [...(out.get(figure.label) ?? []), cellOf(subject, figure)]);
    }
  return out;
}

/** The element each tagged key stands for, keyed the way the data view keys it. */
export function pointableElements(
  archetype: LiveArchetype,
  shape: VisualShape,
): Map<string, LiveSelectionElement> {
  const out = new Map<string, LiveSelectionElement>();
  const kind = KIND_BY_ARCHETYPE[archetype];
  if (!kind) return out;
  if (shape.kind === 'items') {
    // A zero or unmeasured item draws no mark a person can point at (a 0% slice has no area).
    for (const item of shape.items)
      if (item.value != null && item.value !== 0)
        out.set(item.key, { kind, label: item.label, key: item.key, ...drawn(item.figure) });
  } else if (shape.kind === 'subjects') {
    for (const subject of shape.subjects) {
      out.set(subject.key, {
        kind,
        label: subject.label,
        key: subject.key,
        ...drawn(subject.figures[0]),
      });
      // One figure of one subject (a grouped column): the cell, as the data view names it.
      for (const figure of subject.figures)
        out.set(`${subject.key}:${figure.label}`, cellOf(subject, figure));
    }
  } else if (shape.kind === 'stages') {
    for (const stage of shape.stages)
      out.set(stage.key, { kind, label: stage.label, key: stage.key, ...drawn(stage.figure) });
  } else if (shape.kind === 'flows') {
    const names = new Map(shape.nodes.map((node) => [node.key, node.label]));
    for (const link of shape.links) {
      const flow = shape.flows.find((candidate) => candidate.key === link.key);
      out.set(link.key, {
        kind,
        label: `${names.get(link.from) ?? link.from} → ${names.get(link.to) ?? link.to}`,
        key: link.key,
        ...drawn(flow?.amount),
      });
    }
  } else if (shape.kind === 'figure') {
    // A one-figure form is one mark: the figure itself (its label is its key, as the strip's are).
    const { figure } = shape;
    out.set(figure.label, { kind, label: figure.label, key: figure.label, ...drawn(figure) });
  } else if (shape.kind === 'figures') {
    for (const figure of shape.figures)
      if (figure.value !== null)
        out.set(figure.label, { kind, label: figure.label, key: figure.label, ...drawn(figure) });
  } else if (shape.kind === 'bubbles') {
    for (const { bubble } of shape.placed)
      out.set(bubble.key, {
        kind,
        label: bubble.label,
        key: bubble.key,
        ...drawn(bubble.size),
      });
  }
  return out;
}

/** Everything a trend shows at an instant (one element per line), by the instant. */
function instantElements(
  module: LiveModule,
  shape: VisualShape,
): Map<string, LiveSelectionElement[]> {
  const out = new Map<string, LiveSelectionElement[]>();
  if (shape.kind !== 'series' || module.archetype !== 'timeseries') return out;
  const data = module.envelope.data as TimeseriesData;
  for (const point of shape.series[0]?.points ?? []) {
    const elements = timeseriesInstantElements(data, point.t);
    if (elements.length > 0) out.set(point.t, elements);
  }
  return out;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

const SELECTED_STYLE = 'drop-shadow(0 0 0.35rem var(--primary))';

/** A tag may be a composite (`subject:figure`); its first part names the element. */
function elementsOf(map: Map<string, LiveSelectionElement[]>, tag: string | null) {
  if (!tag) return undefined;
  return map.get(tag) ?? map.get(tag.split(':')[0] ?? '');
}

/** The marks this hook reads aloud itself: a slot (`data-form-slot`) belongs to a form that draws
 *  its own readout and walks its own keys (a trend's DayReader, the flow and the bubble map). */
const OWN_MARKS = '[data-form-item]:not([data-form-slot])';

/** A mark being read: what it says and where it sits inside the chart (px from the chart's top
 *  left: the mark's left and right edges, its top, and the chart's own width). */
export type PointReading = PointRead & {
  key: string;
  left: number;
  right: number;
  top: number;
  width: number;
};

function markOf(node: HTMLElement, target: EventTarget | null): Element | null {
  const mark = target instanceof Element ? target.closest('[data-form-item]') : null;
  return mark && node.contains(mark) && !mark.hasAttribute('data-form-slot') ? mark : null;
}

const ARROW_STEP: Readonly<Record<string, number>> = {
  ArrowRight: 1,
  ArrowDown: 1,
  ArrowLeft: -1,
  ArrowUp: -1,
};

export function useFormPointing(
  root: RefObject<HTMLElement | null>,
  module: LiveModule,
  shape: VisualShape,
  active: boolean,
  /** The language of the readout; absent where the drawing reads itself (a data view's trend). */
  locale?: ArchetypeLocale,
): PointReading | null {
  const context = useLiveSelectionContext();
  const elements = useMemo(() => {
    const out = instantElements(module, shape);
    for (const [key, cells] of figureRows(shape)) out.set(key, cells);
    for (const [key, element] of pointableElements(module.archetype, shape))
      out.set(key, [element]);
    return out;
  }, [module, shape]);
  const reads = useMemo(
    () => (locale ? pointReads(shape, locale) : new Map<string, PointRead>()),
    [shape, locale],
  );
  const [reading, setReading] = useState<PointReading | null>(null);

  // Mark every tagged node the way a selectable row is marked, and paint the selected ones.
  useEffect(() => {
    const node = root.current;
    if (!node || !context || !active || elements.size === 0) return;
    let first = true;
    for (const mark of node.querySelectorAll<HTMLElement | SVGElement>('[data-form-item]')) {
      const tag = mark.getAttribute('data-form-item');
      const element = elementsOf(elements, tag)?.[0];
      if (!element) continue;
      const selected = context.isSelected(module.id, element);
      mark.setAttribute('data-live-select', element.kind);
      mark.setAttribute('role', 'button');
      // An `img` presents its children as one picture and may not hold a control: the drawing
      // that now holds one becomes a labelled group (its aria-label stays its name).
      mark.parentElement?.closest('[role="img"]')?.setAttribute('role', 'group');
      // A chart is one tab stop: Tab reaches its first mark, the arrows walk the rest.
      const slot = mark.getAttribute('data-form-slot');
      const stop = slot === null ? first : slot === '0';
      if (slot === null) first = false;
      mark.setAttribute('tabindex', stop ? '0' : '-1');
      mark.setAttribute('aria-pressed', String(selected));
      const read = tag ? (reads.get(tag) ?? reads.get(tag.split(':')[0] ?? '')) : undefined;
      // A slot names itself (its day, its flow); any other mark says its figures too.
      mark.setAttribute('aria-label', slot === null && read ? pointName(read) : element.label);
      mark.style.cursor = 'pointer';
      // A drawn mark (a label and its bar, a ring segment) answers anywhere in its box, not only on
      // its ink: the gap between a label and its bar, or a donut's hole, is still that item.
      if (mark.namespaceURI === SVG_NS) mark.style.pointerEvents = 'bounding-box';
      mark.style.filter = selected ? SELECTED_STYLE : '';
      if (selected) mark.setAttribute('data-live-selected', '');
      else mark.removeAttribute('data-live-selected');
    }
  });

  // Reading: the mouse, a finger or keyboard focus on a mark shows what it says beside it and
  // lights it (the others dim, HOVER_DIM_CLASS). Works without a selection provider too.
  useEffect(() => {
    const node = root.current;
    if (!node || !active || reads.size === 0) return;
    const show = (mark: Element | null) => {
      for (const lit of node.querySelectorAll('[data-form-reading]'))
        if (lit !== mark) lit.removeAttribute('data-form-reading');
      const tag = mark?.getAttribute('data-form-item');
      const read = tag ? (reads.get(tag) ?? reads.get(tag.split(':')[0] ?? '')) : undefined;
      if (!mark || !tag || !read) {
        setReading(null);
        return;
      }
      mark.setAttribute('data-form-reading', '');
      const box = node.getBoundingClientRect();
      const at = mark.getBoundingClientRect();
      setReading({
        ...read,
        key: tag,
        left: at.left - box.left,
        right: at.right - box.left,
        top: at.top - box.top,
        width: box.width,
      });
    };
    const onOver = (event: Event) => {
      const mark = markOf(node, event.target);
      if (mark) show(mark);
    };
    // A finger lifting fires a leave: the reading stays until the next tap lands elsewhere.
    const onLeave = (event: PointerEvent) => {
      if (event.pointerType === 'touch' || event.pointerType === 'pen') return;
      if (!node.contains(document.activeElement)) show(null);
    };
    const onFocusOut = (event: FocusEvent) => {
      if (!markOf(node, event.relatedTarget)) show(null);
    };
    const onTapElsewhere = (event: PointerEvent) => {
      if (!(event.target instanceof Node) || !node.contains(event.target)) show(null);
    };
    node.addEventListener('pointerover', onOver);
    node.addEventListener('pointerdown', onOver);
    node.addEventListener('focusin', onOver);
    node.addEventListener('pointerleave', onLeave);
    node.addEventListener('focusout', onFocusOut);
    document.addEventListener('pointerdown', onTapElsewhere);
    return () => {
      node.removeEventListener('pointerover', onOver);
      node.removeEventListener('pointerdown', onOver);
      node.removeEventListener('focusin', onOver);
      node.removeEventListener('pointerleave', onLeave);
      node.removeEventListener('focusout', onFocusOut);
      document.removeEventListener('pointerdown', onTapElsewhere);
    };
  }, [root, active, reads]);

  useEffect(() => {
    const node = root.current;
    if (!node || !context || !active || elements.size === 0) return;
    const point = (event: MouseEvent | KeyboardEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      const mark = target?.closest('[data-form-item]');
      if (!mark || !node.contains(mark)) return false;
      const picked = elementsOf(elements, mark.getAttribute('data-form-item'));
      if (!picked) return false;
      context.select(module, picked, mark, event.shiftKey || event.metaKey || event.ctrlKey);
      return true;
    };
    const onClick = (event: MouseEvent) => {
      point(event);
    };
    const walk = (event: KeyboardEvent, from: Element) => {
      const step = ARROW_STEP[event.key];
      if (!step) return;
      const marks = [...node.querySelectorAll<HTMLElement | SVGElement>(OWN_MARKS)].filter(
        (mark) => mark.getAttribute('role') === 'button',
      );
      const at = marks.indexOf(from as HTMLElement | SVGElement);
      const next = marks[Math.min(marks.length - 1, Math.max(0, at + step))];
      if (!next) return;
      event.preventDefault();
      next.focus();
    };
    const onKey = (event: KeyboardEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target?.hasAttribute('data-form-item')) return;
      if (!target.hasAttribute('data-form-slot')) walk(event, target);
      if (event.key !== 'Enter' && event.key !== ' ') return;
      if (point(event)) event.preventDefault();
    };
    node.addEventListener('click', onClick);
    node.addEventListener('keydown', onKey);
    return () => {
      node.removeEventListener('click', onClick);
      node.removeEventListener('keydown', onKey);
    };
  }, [root, context, active, elements, module]);

  // One date across the canvas: a day read here (a calendar cell, a scatter dot) is marked on every
  // other trend covering it, and a day read on another trend is marked on this form's marks.
  const reader = useRef(Symbol('form-pointing')).current;
  const readsDays = shape.kind === 'series';
  const readDay = active && readsDays ? (reading?.key ?? null) : null;
  useEffect(() => {
    if (!readsDays) return;
    shareReadDay(readDay, reader);
  }, [readDay, readsDays, reader]);
  useEffect(() => () => shareReadDay(null, reader), [reader]);
  useEffect(() => {
    const node = root.current;
    if (!node || !active || !readsDays) return;
    const mark = (shared: SharedDay) => {
      const day = shared && shared.reader !== reader ? shared.day : null;
      for (const element of node.querySelectorAll<HTMLElement | SVGElement>(OWN_MARKS)) {
        const tag = element.getAttribute('data-form-item') ?? '';
        const echo = day !== null && dayOfInstant(tag) === day;
        if (echo === element.hasAttribute('data-form-echo')) continue;
        if (echo) {
          element.setAttribute('data-form-echo', '');
          element.style.stroke = 'var(--foreground)';
          element.style.strokeWidth = '1.5';
          element.style.strokeDasharray = '2 2';
        } else {
          element.removeAttribute('data-form-echo');
          element.style.stroke = '';
          element.style.strokeWidth = '';
          element.style.strokeDasharray = '';
        }
      }
    };
    return onSharedDay(mark);
  }, [root, active, readsDays, reader]);

  return active ? reading : null;
}
