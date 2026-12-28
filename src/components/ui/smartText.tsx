// The parts of an agent's sentence that draw themselves: a hex code shows its colour, a shortcut
// becomes keys, `[trend: 120, 135, 128]` becomes small bars. The drawing is a font, Continuum Smart
// (public/fonts/README.md): it swaps glyphs, so the text under it stays text and nothing is laid out
// or painted by script.
//
// The font is set on these tokens only, never on the whole answer. It has one weight and no tabular
// figures, and the browser downloads it the first time a token uses it, so an answer with none
// costs nothing. What counts as a token is decided here and not by the font, whose own rules are
// written for code: they would draw "F1" and "Meta+" as keys and "#2025" as a colour.

import { parseProseTrend } from '@continuum/contracts';
import type { Element, ElementContent, Root } from 'hast';
import { createElement, Fragment, type ReactNode } from 'react';

const COLOUR = String.raw`(?<![\w&#/])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3})(?!\w)`;
const NAMED_KEY = 'Enter|Return|Esc|Tab|Space|Backspace|Delete|Shift';
const MODIFIER = 'Cmd|Command|Ctrl|Control|Shift|Alt|Opt|Option';
const KEYS = String.raw`(?<![\w+])(?:(?:(?:${MODIFIER})\+|[⌘⌥⇧⌃]\+?)+(?:${NAMED_KEY}|Up|Down|Left|Right|[A-Za-z0-9])(?![\w+])|\[(?:${NAMED_KEY})\])`;
const TREND = String.raw`\[trend:\s*[^\[\]\n]+?\s*\]`;
const TOKEN = new RegExp(`(?<colour>${COLOUR})|(?<keys>${KEYS})|(?<trend>${TREND})`, 'gu');

/** No token starts without one of these, so most text is passed over on this test alone. */
const MAY_HOLD_TOKEN = /[#[+⌘⌥⇧⌃]/u;

/**
 * Whether a # run names a colour. Hashtags and order numbers share the shape ("#2025", "#104523",
 * "#decada"), so digits alone or lowercase letters alone need a pattern only colours have.
 */
function isColour(code: string): boolean {
  const hex = code.slice(1);
  const mixed = /\d/.test(hex) && /[a-f]/i.test(hex);
  if (hex.length === 3) return mixed || /^(.)\1\1$/.test(hex);
  if (mixed) return true;
  if (/^\d+$/.test(hex)) return /^(\d\d)\1\1/.test(hex) || /^(?:(\d)\1)(?:(\d)\2)(?:(\d)\3)/.test(hex);
  return hex === hex.toUpperCase() || /^(?:..){0,3}([a-f])\1/.test(hex);
}

const text = (value: string): ElementContent => ({ type: 'text', value });
const span = (properties: Element['properties'], ...children: ElementContent[]): Element => ({
  type: 'element',
  tagName: 'span',
  properties,
  children,
});

const drawn = (kind: 'colour' | 'keys', value: string) =>
  span({ className: ['smart-text'], 'data-smart-text': kind }, text(value));

/**
 * The bars the font draws are one digit each, so the values are scaled to 0–9 from a zero baseline:
 * a bar half as tall is half the value. The numbers themselves stay in the page for a screen reader
 * and for copying; the digits are neither read nor copied.
 */
function trend(values: number[]): Element {
  const top = Math.max(...values);
  const bars = values.map((value) => (top > 0 ? Math.round((value / top) * 9) : 0));
  const read = values.join(', ');
  return span(
    { className: ['smart-trend'], title: read, 'data-smart-text': 'trend' },
    span({ className: ['sr-only'] }, text(read)),
    span({ className: ['smart-text', 'select-none'], ariaHidden: 'true' }, text(`[${bars.join(',')}]`)),
  );
}

/** The run with its tokens drawn, or null when it has none. */
function draw(value: string, colourOnly = false): ElementContent[] | null {
  if (!MAY_HOLD_TOKEN.test(value)) return null;
  const nodes: ElementContent[] = [];
  let last = 0;
  for (const match of value.matchAll(TOKEN)) {
    const [token] = match;
    const { colour, keys } = match.groups ?? {};
    let node: ElementContent | null = null;
    if (colour) node = isColour(colour) ? drawn('colour', colour) : null;
    else if (colourOnly) node = null;
    else if (keys) node = drawn('keys', keys);
    else {
      const body = token.slice(token.indexOf(':') + 1, -1).trim();
      const values = parseProseTrend(body);
      // A list that is not a series still loses its markup: the reader gets what was written in it.
      node = values ? trend(values) : text(body);
    }
    if (!node) continue;
    if (match.index > last) nodes.push(text(value.slice(last, match.index)));
    nodes.push(node);
    last = match.index + token.length;
  }
  if (last === 0) return null;
  if (last < value.length) nodes.push(text(value.slice(last)));
  return nodes;
}

const classes = (node: Element): string => String(node.properties?.className ?? '');

/** Source, links and formulas keep their text as written. */
const isLeftAlone = (node: Element): boolean =>
  node.tagName === 'pre' || node.tagName === 'a' || /math|katex/.test(classes(node));

function visit(parent: Root | Element, inCode: boolean): void {
  for (let index = 0; index < parent.children.length; index += 1) {
    const child = parent.children[index];
    if (child.type === 'element') {
      if (!isLeftAlone(child)) visit(child, inCode || child.tagName === 'code');
    } else if (child.type === 'text') {
      const nodes = draw(child.value, inCode);
      if (!nodes) continue;
      parent.children.splice(index, 1, ...nodes);
      index += nodes.length - 1;
    }
  }
}

/** The markdown pass's half: runs once per parsed block, so a finished block never pays again. */
export const rehypeSmartText = () => (tree: Root) => visit(tree, false);

const toReact = (node: ElementContent, key: number): ReactNode => {
  if (node.type === 'text') return node.value;
  if (node.type !== 'element') return null;
  const { ariaHidden, className, ...properties } = node.properties;
  return createElement(
    node.tagName,
    { ...properties, className: className?.join(' '), 'aria-hidden': ariaHidden, key },
    ...node.children.map(toReact),
  );
};

/** The same tokens in a short string that has no markdown pass. */
export function SmartText({ children }: { children: string }) {
  const nodes = draw(children);
  return nodes ? createElement(Fragment, null, ...nodes.map(toReact)) : <>{children}</>;
}
