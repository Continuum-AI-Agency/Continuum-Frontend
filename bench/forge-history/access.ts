// Rubric v2.1 `access` evidence (template-forge bench/git-library/CONTRACT.md "Rubric v2.1"), measured
// from the rendered DOM the way an accessibility-tree query reads it: Testing Library's own role and
// name computation, never a value the driver assumes.
import { getRoles, queryAllByRole } from '@testing-library/dom';

export type AccessControl = { name: string; role: string; reachable: boolean };
export type Focus = 'result' | 'refusal' | 'lost' | null;
export type Access = { controls: AccessControl[]; announced: boolean | null; focus: Focus };

const rootOf = (el: Element) => el.ownerDocument.body;

// The runtime takes `{ hidden }` (dist/role-helpers.js); the published types leave it out.
const rolesIncludingHidden = getRoles as (
  container: HTMLElement,
  options: { hidden: boolean },
) => Record<string, HTMLElement[]>;

/** The role `getByRole` sees for `el` (hidden elements included, so an unreachable one still has one). */
const roleOf = (el: Element): string =>
  Object.entries(rolesIncludingHidden(rootOf(el), { hidden: true })).find(([, els]) =>
    els.includes(el as HTMLElement),
  )?.[0] ?? '';

/** `el`'s accessible name, as `getByRole(role, { name })` computes it. */
const nameOf = (el: Element, role: string): string => {
  let name = '';
  queryAllByRole(rootOf(el), role, {
    hidden: true,
    name: (computed, candidate) => {
      if (candidate === el) name = computed;
      return candidate === el;
    },
  });
  return name;
};

const enabled = (el: Element) =>
  !(el as HTMLButtonElement).disabled && el.getAttribute('aria-disabled') !== 'true';

/**
 * A control the driver is about to use: its role and accessible name, and whether
 * `getByRole(role, { name })` over the document finds exactly it, enabled. An unnamed or role-less
 * control is unreachable: no query by role and name can find it.
 */
export function describeControl(el: Element): AccessControl {
  const role = roleOf(el);
  const name = role ? nameOf(el, role) : '';
  const found = role && name ? queryAllByRole(rootOf(el), role, { name }) : [];
  return { name, role, reachable: found.length === 1 && found[0] === el && enabled(el) };
}

/**
 * The live region `el` sits in: the nearest ancestor (or itself) with role=status or role=alert, or
 * with aria-live; an aria-live="off" ancestor reached first silences it.
 */
export function liveRegionOf(el: Element | null): Element | null {
  for (let at = el; at; at = at.parentElement) {
    const live = at.getAttribute('aria-live');
    if (live !== null) return live === 'off' ? null : at;
    const role = at.getAttribute('role');
    if (role === 'status' || role === 'alert') return at;
  }
  return null;
}

/** The deepest elements under `root` whose text holds one of `texts` (a refusal's code or message). */
export function refusalShown(root: Element, texts: string[]): Element[] {
  const wanted = texts.filter((t) => t.trim().length >= 3);
  if (!wanted.length) return [];
  const holds = (el: Element) => wanted.some((t) => el.textContent?.includes(t));
  return [...root.querySelectorAll('*')].filter((el) => holds(el) && ![...el.children].some(holds));
}

/** Whether a refusal's text is on screen inside a live region (a screen reader hears it arrive). */
export const announced = (root: Element, texts: string[]) =>
  refusalShown(root, texts).some((el) => liveRegionOf(el) !== null);

/** The region showing a refusal: its live region, else the block its text sits in. */
export const refusalBox = (el: Element): Element => liveRegionOf(el) ?? el.parentElement ?? el;

/**
 * Where `document.activeElement` is after the operation: `refusal` inside a region showing a refusal,
 * `lost` on body or on an element no longer in the document, `result` inside the region showing the
 * answer, and null anywhere else (focus on neither).
 */
export function focusOf(doc: Document, answer: Element | null, refusals: Element[]): Focus {
  const active = doc.activeElement;
  if (!active || active === doc.body || active === doc.documentElement || !active.isConnected)
    return 'lost';
  if (refusals.some((box) => box.contains(active))) return 'refusal';
  if (answer?.contains(active)) return 'result';
  return null;
}
