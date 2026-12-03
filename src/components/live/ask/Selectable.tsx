'use client';

// Marks a renderer draws become pointable with one hook, one helper component, or (for a chart that
// owns its own pointer handling) one click handler. Everything is inert outside a
// LiveSelectionProvider, so a renderer can carry the hook-in everywhere it is drawn.

import type { LiveModule, LiveSelectionElement, TimeseriesData } from '@continuum/contracts';
import {
  createElement,
  type HTMLAttributes,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  useCallback,
  useMemo,
} from 'react';
import { cn } from '@/lib/utils';
import { useLiveSelectionContext } from './context';
import { timeseriesInstantElements } from './elements';
import { elementId } from './selection';

/** What a mark looks like while it can be pointed at and while it is. Layout is never touched. */
export const SELECTABLE_CLASS =
  'cursor-pointer rounded-sm outline-offset-2 transition-colors hover:bg-accent/50 focus-visible:outline-2 focus-visible:outline-ring data-[live-selected]:bg-primary/10 data-[live-selected]:ring-1 data-[live-selected]:ring-primary';

export type SelectableProps = Pick<
  HTMLAttributes<HTMLElement>,
  'role' | 'tabIndex' | 'onClick' | 'onKeyDown' | 'className'
> & {
  'aria-pressed'?: boolean;
  'aria-selected'?: boolean;
  'data-live-select'?: string;
  'data-live-selected'?: '';
};

/** A button keeps `role=button` + `aria-pressed`; a table row keeps its native row role. */
export type SelectableSemantics = 'button' | 'row';

const INERT: SelectableProps = Object.freeze({});
const INTERACTIVE = 'a,button,input,select,textarea,summary,[role="button"],[role="link"]';

/** A press on a control inside the mark (an action button, a link) belongs to that control. */
const pressedInnerControl = (event: MouseEvent<HTMLElement> | KeyboardEvent<HTMLElement>) => {
  const target = event.target;
  if (!(target instanceof Element)) return false;
  const control = target.closest(INTERACTIVE);
  return (
    control !== null && control !== event.currentTarget && event.currentTarget.contains(control)
  );
};

const isAdditive = (event: { shiftKey: boolean; metaKey: boolean; ctrlKey: boolean }) =>
  event.shiftKey || event.metaKey || event.ctrlKey;

type SelectableInput = {
  module: LiveModule;
  /** The element this mark stands for; an instant of a chart stands for one per series. */
  element: LiveSelectionElement | readonly LiveSelectionElement[];
  semantics?: SelectableSemantics;
};

/**
 * Props for any mark, row or card: click and keyboard (Enter, Space) point at the element,
 * shift/ctrl/cmd extends the selection, `aria-pressed` says whether it is pointed at.
 */
export function useSelectable({
  module,
  element,
  semantics = 'button',
}: SelectableInput): SelectableProps {
  const context = useLiveSelectionContext();
  const elements: readonly LiveSelectionElement[] = Array.isArray(element) ? element : [element];
  const identity = elements.map(elementId).join('\u0002');
  const selected =
    elements.length > 0 && elements.every((held) => context?.isSelected(module.id, held));
  // `identity` stands for `elements`: a fresh array with the same elements is the same mark.
  // biome-ignore lint/correctness/useExhaustiveDependencies: see above
  return useMemo<SelectableProps>(() => {
    const first = elements[0];
    if (!context || !first) return INERT;
    const point = (event: MouseEvent<HTMLElement> | KeyboardEvent<HTMLElement>) =>
      context.select(module, elements, event.currentTarget, isAdditive(event));
    return {
      ...(semantics === 'button'
        ? { role: 'button', 'aria-pressed': selected }
        : { 'aria-selected': selected }),
      tabIndex: 0,
      className: SELECTABLE_CLASS,
      'data-live-select': first.kind,
      ...(selected ? { 'data-live-selected': '' as const } : {}),
      onClick: (event) => {
        if (pressedInnerControl(event)) return;
        point(event);
      },
      onKeyDown: (event) => {
        if (event.target !== event.currentTarget || (event.key !== 'Enter' && event.key !== ' '))
          return;
        event.preventDefault();
        point(event);
      },
    };
  }, [context, identity, module, selected, semantics]);
}

type SelectableTag = 'div' | 'span' | 'li' | 'tr' | 'th' | 'td' | 'section' | 'article';

type SelectableMarkProps = {
  module: LiveModule;
  element: SelectableInput['element'];
  /** The tag the mark is drawn as (default `div`); a table row is `tr`, a list row `li`. */
  as?: SelectableTag;
  className?: string;
  children?: ReactNode;
} & Omit<HTMLAttributes<HTMLElement>, 'className' | 'children'>;

/** A bar, a segment, a stage, a cell: any one element of a module as a pointable box. */
export function SelectableMark({
  module,
  element,
  as = 'div',
  className,
  children,
  ...rest
}: SelectableMarkProps) {
  const selectable = useSelectable({ module, element, semantics: as === 'tr' ? 'row' : 'button' });
  return createElement(
    as,
    { ...rest, ...selectable, className: cn(className, selectable.className) },
    children,
  );
}

/** A list row or table row: the same mark, drawn as the row's own tag (default `li`). */
export function SelectableRow({ as = 'li', ...props }: SelectableMarkProps) {
  return <SelectableMark as={as} {...props} />;
}

/** The minimum of recharts' chart click this needs (its `activeLabel` is the x value pointed at). */
type ChartClickState = { activeLabel?: string | number | null } | null | undefined;

/**
 * For a chart that draws its own marks (recharts): pass the returned handler as the chart's
 * `onClick`. Pointing at an instant selects every series' point at it; shift extends.
 */
export function useSelectTimeseriesPoint(module: LiveModule, data: TimeseriesData) {
  const context = useLiveSelectionContext();
  return useCallback(
    (state: ChartClickState, event?: MouseEvent<Element>) => {
      const t = state?.activeLabel;
      if (!context || t === undefined || t === null || !event) return;
      const elements = timeseriesInstantElements(data, String(t));
      if (elements.length === 0) return;
      context.select(module, elements, event.currentTarget, isAdditive(event));
    },
    [context, data, module],
  );
}
