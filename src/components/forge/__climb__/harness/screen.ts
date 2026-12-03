// @ts-nocheck -- climb grader: fixtures copied from *.test.tsx files, which the Frontend typecheck skips.
// Climb harness: what a person perceives on the "main screen" — everything rendered except what is
// hidden or sits in a section the person would have to expand. Not a spec.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { computeAccessibleName } from 'dom-accessibility-api';

/**
 * Hidden, or inside a section the person must expand: a closed <details> (its summary stays
 * visible) or a closed collapsible panel (Base UI and Radix mark those `hidden` or unmount them).
 */
export function isHidden(element: Element): boolean {
  for (let node: Element | null = element; node; node = node.parentElement) {
    if (isHiddenSelf(node)) return true;
    if (node !== element && node.tagName === 'DETAILS' && !(node as HTMLDetailsElement).open) {
      const summary = node.querySelector(':scope > summary');
      if (!(summary && (summary === element || summary.contains(element)))) return true;
    }
  }
  return false;
}
export const onMainScreen = (element: Element) => element.isConnected && !isHidden(element);
export const nameOf = (element: Element) =>
  computeAccessibleName(element).replace(/\s+/g, ' ').trim();
const textOf = (element: Element) => visibleText(element);

/** Visible text of `root`, skipping hidden descendants. */
export function visibleText(root: Element = document.body): string {
  const parts: string[] = [];
  const walk = (node: Node) => {
    if (node.nodeType === 3) {
      parts.push(node.textContent ?? '');
      return;
    }
    if (node.nodeType !== 1) return;
    const element = node as Element;
    if (element.tagName === 'SCRIPT' || element.tagName === 'STYLE') return;
    if (isHiddenSelf(element)) return;
    for (const child of visibleChildren(element)) walk(child);
  };
  if (onMainScreen(root)) walk(root);
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}
function isHiddenSelf(element: Element) {
  if (element.hasAttribute('hidden') || element.getAttribute('aria-hidden') === 'true') return true;
  if (element.classList.contains('sr-only')) return true;
  const style = (element as HTMLElement).style;
  return !!style && (style.display === 'none' || style.visibility === 'hidden');
}
function visibleChildren(element: Element): Node[] {
  if (element.tagName === 'DETAILS' && !(element as HTMLDetailsElement).open) {
    const summary = element.querySelector(':scope > summary');
    return summary ? [summary] : [];
  }
  return [...element.childNodes];
}

const BUTTONS = 'button,[role="button"]';
/** Main-screen buttons whose accessible name matches. */
export function mainButtons(name: RegExp, root: ParentNode = document): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(BUTTONS)].filter(
    (button) => onMainScreen(button) && name.test(nameOf(button)),
  );
}
export const isDisabled = (button: Element) =>
  (button as HTMLButtonElement).disabled === true ||
  button.getAttribute('aria-disabled') === 'true' ||
  !!button.closest('fieldset:disabled');
/** Main-screen `role="status"` elements with their visible text. */
export function mainStatuses(): Array<{ element: Element; text: string }> {
  return [...document.querySelectorAll('[role="status"],output')]
    .filter(onMainScreen)
    .map((element) => ({ element, text: textOf(element) }));
}
/** Visible text near `element`: its own name/description and up to three ancestor levels. */
export function nearbyText(element: Element, levels = 3): string {
  const described = (element.getAttribute('aria-describedby') ?? '')
    .split(/\s+/)
    .filter(Boolean)
    .map((id) => document.getElementById(id))
    .filter((node): node is HTMLElement => !!node)
    .map(textOf);
  const ancestors: string[] = [];
  let node: Element | null = element;
  for (let level = 0; level < levels && node?.parentElement; level++) {
    node = node.parentElement;
    ancestors.push(textOf(node));
  }
  return [nameOf(element), ...described, ...ancestors].join(' \n ');
}
/** The smallest visible elements whose own text satisfies every pattern. */
export function mainTextMatching(...patterns: RegExp[]): Element[] {
  return [...document.body.querySelectorAll('*')].filter((element) => {
    if (!onMainScreen(element)) return false;
    const text = textOf(element);
    if (text.length > 400 || !patterns.every((pattern) => pattern.test(text))) return false;
    return ![...element.children].some((child) => {
      const inner = textOf(child);
      return inner.length && patterns.every((pattern) => pattern.test(inner));
    });
  });
}

// ---------------------------------------------------------------------------------------------
// Screen dump for the council (J1–J3): headings, buttons, tabs, status and visible text in DOM order.
// ---------------------------------------------------------------------------------------------
const MAX_LINES = 200;
export function dumpMainScreen(root: Element = document.body): string {
  const lines: string[] = [];
  let text: string[] = [];
  const flush = () => {
    const joined = text.join(' ').replace(/\s+/g, ' ').trim();
    if (joined) lines.push(`text: ${joined}`);
    text = [];
  };
  const walk = (node: Node) => {
    if (node.nodeType === 3) {
      text.push(node.textContent ?? '');
      return;
    }
    if (node.nodeType !== 1) return;
    const element = node as Element;
    if (['SCRIPT', 'STYLE', 'svg', 'SVG'].includes(element.tagName) || isHiddenSelf(element))
      return;
    const role = element.getAttribute('role');
    const tag = element.tagName;
    if (/^H[1-6]$/.test(tag) || role === 'heading') {
      flush();
      lines.push(`heading: ${textOf(element)}`);
      return;
    }
    if (role === 'tab') {
      flush();
      lines.push(
        `tab: ${nameOf(element)}${element.getAttribute('aria-selected') === 'true' ? ' [selected]' : ''}`,
      );
      return;
    }
    if (tag === 'A' && element.hasAttribute('href') && element.getAttribute('role') !== 'button') {
      flush();
      lines.push(`link: ${nameOf(element) || textOf(element)}`);
      return;
    }
    if (element.matches(BUTTONS) || tag === 'SUMMARY') {
      flush();
      const expanded = element.getAttribute('aria-expanded');
      lines.push(
        `button: ${nameOf(element) || textOf(element)}${isDisabled(element) ? ' [disabled]' : ''}${tag === 'SUMMARY' || expanded === 'false' ? ' [collapsed]' : ''}`,
      );
      return;
    }
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || role === 'combobox') {
      flush();
      const input = element as HTMLInputElement;
      if (input.type === 'hidden') return;
      const value =
        tag === 'INPUT' && (input.type === 'checkbox' || input.type === 'radio')
          ? input.checked
            ? 'checked'
            : 'unchecked'
          : (input.value ?? textOf(element));
      lines.push(`field: ${nameOf(element)} = ${value}${isDisabled(element) ? ' [disabled]' : ''}`);
      return;
    }
    if (role === 'status' || role === 'alert') {
      flush();
      const said = textOf(element);
      if (said) lines.push(`${role}: ${said}`);
      return;
    }
    const block =
      /^(DIV|P|LI|SECTION|HEADER|FOOTER|ASIDE|NAV|UL|OL|TR|TABLE|FORM|LABEL|DT|DD|FIELDSET|LEGEND)$/.test(
        tag,
      );
    if (block) flush();
    for (const child of visibleChildren(element)) walk(child);
    if (block) flush();
  };
  walk(root);
  flush();
  const deduped = lines.filter((line, index) => line !== lines[index - 1]);
  return (
    deduped.length > MAX_LINES
      ? [...deduped.slice(0, MAX_LINES - 1), `… (${deduped.length - MAX_LINES + 1} more lines)`]
      : deduped
  ).join('\n');
}

/** Writes `<CLIMB_DUMP_DIR>/<caseId>.txt` when the grader asked for dumps. Returns the dump. */
export function writeDump(caseId: string, root?: Element): string {
  const dump = dumpMainScreen(root);
  const dir = process.env.CLIMB_DUMP_DIR;
  if (dir) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `${caseId}.txt`), `${dump}\n`);
  }
  writeHtml(caseId, root);
  return dump;
}

/** Writes `<CLIMB_DUMP_DIR>/<name>.html`, the DOM as it stands, so `geometry.ts` can lay it out in
 *  Chromium (happy-dom has no layout: no boxes, folds, overlaps or covered controls). */
export function writeHtml(name: string, root: Element = document.body) {
  const dir = process.env.CLIMB_DUMP_DIR;
  if (!dir) return;
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${name}.html`), root.innerHTML);
}
