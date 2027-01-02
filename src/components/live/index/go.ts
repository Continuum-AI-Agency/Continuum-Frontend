// Taking the reader to a part a tab's index named: the canvas scrolls to it (only the box that
// scrolls, lib/live/scrollInto), it glows once (ArrivalMark) and focus moves to it, without a
// second scroll. And the other way: which part the reader is looking at now ("aquí").

import { scrollIntoScroller, scrollParentOf } from '@/lib/live/scrollInto';
import {
  currentRowKey,
  type PartBox,
  type TabIndexGroup,
  type TabIndexRow,
  type TabIndexTarget,
  targetKey,
} from './model';
import { markArrival } from './store';

const cssEscape = (value: string) =>
  typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(value) : value;

/** The element a target names on the page, or null when it is not drawn. */
export function locateTarget(
  target: TabIndexTarget,
  root: Pick<Document, 'querySelector' | 'getElementById'> = document,
): HTMLElement | null {
  if (target.kind === 'opening') {
    return root.querySelector<HTMLElement>('[data-testid="live-zone-opening"]');
  }
  if (target.kind === 'element') return root.getElementById(target.id);
  const id = cssEscape(target.id);
  return (
    root.querySelector<HTMLElement>(`[data-testid="live-cell"][data-module-id="${id}"]`) ??
    root.querySelector<HTMLElement>(`[data-module-id="${id}"]`)
  );
}

/** A page section by its key (`data-section`), or null when it is not drawn. */
function locateSection(
  key: string | undefined,
  root: Pick<Document, 'querySelector'> = document,
): HTMLElement | null {
  if (!key) return null;
  return root.querySelector<HTMLElement>(
    `[data-testid="live-canvas-section"][data-section="${cssEscape(key)}"]`,
  );
}

/** Where a row's part is on the page: the part itself, else the section it sits in. */
export function locateRow(
  row: Pick<TabIndexRow, 'target' | 'section'>,
  root: Pick<Document, 'querySelector' | 'getElementById'> = document,
): HTMLElement | null {
  return locateTarget(row.target, root) ?? locateSection(row.section, root);
}

const reducedMotion = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Moves focus to a part that is not focusable by itself, without scrolling anything. */
export function focusPart(node: HTMLElement): void {
  if (!node.hasAttribute('tabindex')) {
    node.setAttribute('tabindex', '-1');
    const outline = node.style.outline;
    node.style.outline = 'none';
    node.addEventListener(
      'blur',
      () => {
        node.removeAttribute('tabindex');
        node.style.outline = outline;
      },
      { once: true },
    );
  }
  node.focus({ preventScroll: true });
}

/**
 * Scrolls the canvas to a target and marks its arrival; returns the element, or null when the
 * target is not on the page (focus is the caller's to move, once its menu has closed).
 */
export function goToTarget(target: TabIndexTarget): HTMLElement | null {
  const node = locateTarget(target);
  if (!node) return null;
  // A module sits in the middle of the view with its section's title above it; a whole section
  // or the opening starts at the top.
  scrollIntoScroller(node, {
    block: target.kind === 'module' ? 'center' : 'start',
    smooth: !reducedMotion(),
  });
  markArrival(targetKey(target));
  return node;
}

/**
 * Goes to a row's part: the part itself when the page marks it, else the top of the section it
 * sits in (Ahora's slots draw their modules themselves). Returns the element, for the focus.
 */
export function goToRow(row: Pick<TabIndexRow, 'target' | 'section'>): HTMLElement | null {
  if (locateTarget(row.target)) return goToTarget(row.target);
  const section = locateSection(row.section);
  if (!section) return null;
  scrollIntoScroller(section, { block: 'start', smooth: !reducedMotion() });
  markArrival(targetKey(row.target));
  return section;
}

/**
 * Goes to the section a group's title names: the canvas scrolls to the top of the section its
 * first part sits in, so the section's title shows, and that first part glows. A group that is not
 * a section on the page (Sin novedades, Tus preguntas) goes to its first part. Returns the first
 * part, for the focus.
 */
export function goToGroup(group: Pick<TabIndexGroup, 'rows'>): HTMLElement | null {
  const first = group.rows[0];
  if (!first) return null;
  const part = locateTarget(first.target);
  const section =
    part?.closest<HTMLElement>('[data-testid="live-canvas-section"]') ??
    (part ? null : locateSection(first.section));
  if (!section) return goToRow(first);
  scrollIntoScroller(section, { block: 'start', smooth: !reducedMotion() });
  markArrival(targetKey(first.target));
  return part ?? section;
}

/** The top of the view the parts scroll under: their scroller's top, or the page's (a phone). */
function viewTopOf(node: HTMLElement): number {
  const scroller = scrollParentOf(node);
  return scroller ? scroller.getBoundingClientRect().top : 0;
}

/** The row of the part the reader is looking at now, measured on the page. */
export function currentRowOnPage(rows: readonly TabIndexRow[]): string | null {
  if (typeof document === 'undefined') return null;
  const nodes = new Map<string, HTMLElement | null>();
  const nodeOf = (row: TabIndexRow) => {
    if (!nodes.has(row.key)) nodes.set(row.key, locateRow(row));
    return nodes.get(row.key) ?? null;
  };
  const first = rows.map(nodeOf).find((node): node is HTMLElement => node !== null);
  if (!first) return null;
  const viewTop = viewTopOf(first);
  return currentRowKey(
    rows,
    (row): PartBox => {
      const node = nodeOf(row);
      if (!node) return null;
      const box = node.getBoundingClientRect();
      // An element that is not laid out (display: none, a phone's hidden part) has no box.
      return box.width === 0 && box.height === 0 ? null : { top: box.top, bottom: box.bottom };
    },
    viewTop,
  );
}

/**
 * Goes to a part once the page draws it (navigation v2: a board the left menu just opened reads
 * before it draws): looks every `everyMs` for up to `withinMs`, then scrolls there, marks the
 * arrival and moves focus to it (after the menu that asked has handed focus back). Returns the
 * cancel.
 */
export function goWhenThere(
  target: TabIndexTarget,
  { everyMs = 100, withinMs = 8_000 }: { everyMs?: number; withinMs?: number } = {},
): () => void {
  const started = Date.now();
  let timer: ReturnType<typeof setTimeout> | null = null;
  const attempt = () => {
    const node = goToTarget(target);
    if (node) {
      timer = setTimeout(() => {
        timer = null;
        focusPart(node);
      }, 0);
      return;
    }
    timer = Date.now() - started < withinMs ? setTimeout(attempt, everyMs) : null;
  };
  attempt();
  return () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };
}
