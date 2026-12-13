'use client';

// Point-and-ask (F05) on a form. Every form tags the marks it draws for an item, subject or stage
// with `data-form-item="<key>"`; this hook makes those marks pointable exactly like the data
// view's rows: click or Enter/Space points at the element, shift/ctrl/cmd extends the selection,
// and the pointed-at mark says so. Inert outside a LiveSelectionProvider (a gallery, a shared page).

import type {
  LiveArchetype,
  LiveFigure,
  LiveModule,
  LiveSelectionElement,
  TimeseriesData,
} from '@continuum/contracts';
import { type RefObject, useEffect, useMemo } from 'react';
import { useLiveSelectionContext } from '../ask/context';
import { timeseriesInstantElements } from '../ask/elements';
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
};

function drawn(figure: LiveFigure | undefined): Pick<LiveSelectionElement, 'value' | 'unit'> {
  if (!figure || figure.value === null) return {};
  return { value: figure.value, unit: figure.currency ?? figure.unit };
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
    for (const subject of shape.subjects)
      out.set(subject.key, {
        kind,
        label: subject.label,
        key: subject.key,
        ...drawn(subject.figures[0]),
      });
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

export function useFormPointing(
  root: RefObject<HTMLElement | null>,
  module: LiveModule,
  shape: VisualShape,
  active: boolean,
): void {
  const context = useLiveSelectionContext();
  const elements = useMemo(() => {
    const out = instantElements(module, shape);
    for (const [key, element] of pointableElements(module.archetype, shape))
      out.set(key, [element]);
    return out;
  }, [module, shape]);

  // Mark every tagged node the way a selectable row is marked, and paint the selected ones.
  useEffect(() => {
    const node = root.current;
    if (!node || !context || !active || elements.size === 0) return;
    for (const mark of node.querySelectorAll<HTMLElement | SVGElement>('[data-form-item]')) {
      const element = elementsOf(elements, mark.getAttribute('data-form-item'))?.[0];
      if (!element) continue;
      const selected = context.isSelected(module.id, element);
      mark.setAttribute('data-live-select', element.kind);
      mark.setAttribute('role', 'button');
      // An `img` presents its children as one picture and may not hold a control: the drawing
      // that now holds one becomes a labelled group (its aria-label stays its name).
      mark.parentElement?.closest('[role="img"]')?.setAttribute('role', 'group');
      // A trend's slots are one control: Tab reaches the first, the arrows walk the rest.
      const slot = mark.getAttribute('data-form-slot');
      mark.setAttribute('tabindex', slot === null || slot === '0' ? '0' : '-1');
      mark.setAttribute('aria-pressed', String(selected));
      mark.setAttribute('aria-label', element.label);
      mark.style.cursor = 'pointer';
      // A drawn mark (a label and its bar, a ring segment) answers anywhere in its box, not only on
      // its ink: the gap between a label and its bar, or a donut's hole, is still that item.
      if (mark.namespaceURI === SVG_NS) mark.style.pointerEvents = 'bounding-box';
      mark.style.filter = selected ? SELECTED_STYLE : '';
      if (selected) mark.setAttribute('data-live-selected', '');
      else mark.removeAttribute('data-live-selected');
    }
  });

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
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      const target = event.target instanceof Element ? event.target : null;
      if (!target?.hasAttribute('data-form-item')) return;
      if (point(event)) event.preventDefault();
    };
    node.addEventListener('click', onClick);
    node.addEventListener('keydown', onKey);
    return () => {
      node.removeEventListener('click', onClick);
      node.removeEventListener('keydown', onKey);
    };
  }, [root, context, active, elements, module]);
}
