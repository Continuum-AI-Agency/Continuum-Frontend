// What a pointed-at element is, as plain data: how the provider tells two elements apart, how a
// selection is assembled from them, and the event it hands the composer. No React in here.

import {
  describeLiveSelection,
  type LiveModule,
  type LiveSelection,
  type LiveSelectionElement,
  liveSelectionSchema,
} from '@continuum/contracts';

/** The window event the composer listens for: a question about a selected part of a module. */
export const LIVE_ASK_EVENT = 'continuum:live-ask';

export type LiveAskEventDetail = {
  /** The structured context: module, recipe params, the elements and the question. */
  selection: LiveSelection;
  /** The same thing as the one line the agent reads, then the question on its own line. */
  text: string;
};

/** The most elements one selection may hold (the contract's own bound). */
export const MAX_SELECTED_ELEMENTS = 20;

/** Two marks are the same element when they are the same kind of thing with the same identity. */
export const elementId = (element: LiveSelectionElement): string =>
  [element.kind, element.key ?? element.label, element.series ?? '', element.from ?? ''].join(
    '\u0001',
  );

/** Adds the element, or takes it out when it is already selected. */
export function toggleElement(
  elements: readonly LiveSelectionElement[],
  element: LiveSelectionElement,
): LiveSelectionElement[] {
  const id = elementId(element);
  if (elements.some((held) => elementId(held) === id))
    return elements.filter((held) => elementId(held) !== id);
  return [...elements, element].slice(-MAX_SELECTED_ELEMENTS);
}

/** The selection the contract defines, or null when it does not hold together (never a guess). */
export function buildSelection(
  module: Pick<LiveModule, 'brandId' | 'id' | 'type' | 'title' | 'params'>,
  elements: readonly LiveSelectionElement[],
  question: string,
): LiveSelection | null {
  const text = question.trim();
  const parsed = liveSelectionSchema.safeParse({
    brandId: module.brandId,
    moduleId: module.id,
    type: module.type,
    title: module.title,
    params: module.params,
    elements,
    ...(text ? { question: text } : {}),
    surface: 'web',
  });
  return parsed.success ? parsed.data : null;
}

export function askEventDetail(selection: LiveSelection, locale: 'es' | 'en'): LiveAskEventDetail {
  const context = describeLiveSelection(selection, locale);
  return { selection, text: selection.question ? `${context}\n${selection.question}` : context };
}

export function dispatchAsk(detail: LiveAskEventDetail): void {
  window.dispatchEvent(new CustomEvent<LiveAskEventDetail>(LIVE_ASK_EVENT, { detail }));
}

/**
 * A question or a change about a whole module ("ponlo a 14 días"), handed to the chat with the
 * module it is about, so the agent knows which card is meant instead of reading bare text.
 */
export function askAboutModule(
  module: Pick<LiveModule, 'brandId' | 'id' | 'type' | 'title' | 'params'>,
  question: string,
  locale: 'es' | 'en',
): boolean {
  const selection = buildSelection(module, [{ kind: 'module', label: module.title }], question);
  if (!selection || typeof window === 'undefined') return false;
  dispatchAsk(askEventDetail(selection, locale));
  return true;
}
