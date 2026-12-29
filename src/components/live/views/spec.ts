// A validated composed view as a json-render spec: the flat `{ root, elements }` JSON its renderer
// walks. The contract (contracts live/view/composed.ts) stays what a model or a server writes and
// what the Backend checks figure by figure; this is the mechanical step from it to a UI tree, so a
// view never names a component, a state path or an action itself.
//
// Tabs are state (`/tab`) and a `visible` condition per panel; a choice is an `ask` action. Those
// are the only two interactions a view can carry.

import { type LiveComposedView, liveComposedTabsOf } from '@continuum/contracts';
import type { Spec } from '@json-render/core';
import { cellBlocks } from './build';

/** Where the open tab lives in the renderer's state. */
export const TAB_STATE = '/tab';
/** The one action: send a question as the person's own message. */
export const ASK_ACTION = 'ask';

type Element = Spec['elements'][string];

export function specOf(view: LiveComposedView): Spec {
  const elements: Record<string, Element> = {};
  const add = (
    key: string,
    type: string,
    props: Record<string, unknown>,
    children: string[] = [],
  ) => {
    elements[key] = { type, props, children };
    return key;
  };
  const cells = cellBlocks(view);
  const columns = Math.max(1, Math.min(view.columns, 3));

  // Keys carry a colon, which a block id cannot, so a block never lands on a layout element.
  const cell = (block: (typeof cells)[number], index: number): string => {
    const children =
      block.kind === 'choices'
        ? block.items.map((item, at) => {
            const key = add(`${block.id}:choice-${at}`, 'choice', { label: item.label });
            elements[key] = {
              ...(elements[key] as Element),
              on: { press: { action: ASK_ACTION, params: { text: item.ask } } },
            };
            return key;
          })
        : [];
    return add(`block:${block.id}`, block.kind, { block, index, columns }, children);
  };

  // What to ask next closes the view: it is read after the tabs, wherever it was written.
  const inSight = cells.filter((block) => !block.tab);
  const closing = inSight.filter((block) => block.kind === 'choices');
  const opening = inSight.filter((block) => block.kind !== 'choices');
  const children: string[] = [];
  const grid = (key: string, blocks: typeof cells) => {
    if (blocks.length > 0) children.push(add(key, 'grid', { columns }, blocks.map(cell)));
  };
  grid('layout:grid', opening);

  const tabs = liveComposedTabsOf(view);
  if (tabs.length > 0) {
    const panels = tabs.map((tab, at) => {
      const key = add(
        `layout:panel-${at}`,
        'panel',
        { label: tab, columns },
        cells.filter((block) => block.tab === tab).map(cell),
      );
      elements[key] = { ...(elements[key] as Element), visible: { $state: TAB_STATE, eq: tab } };
      return key;
    });
    children.push(add('layout:tabs', 'tabs', { tabs, value: { $bindState: TAB_STATE } }, panels));
  }
  grid('layout:closing', closing);
  return { root: add('layout:view', 'view', {}, children), elements };
}
