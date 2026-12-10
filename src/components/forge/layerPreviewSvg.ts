// The forge's layout preview, made safe to inline and editable before the forge answers.
//
// Inlined rather than shown as an <img>, so a layer's marks can move the moment a field changes;
// the composed preview that follows replaces this guess. Inlining gives up the image sandbox, so
// the SVG is REBUILT from an allowlist of the elements and attributes the forge draws with —
// layer names and text inside it are user content.
//
// The guess covers what AE's own transform math makes exact for a top-level 2D layer: a move,
// turn or scale about its anchor, opacity, hiding, and its place in the stack. Everything drawn
// inside it (a precomp's flattened children, layers parented to it) moves with it. A parented
// layer's own values are in its parent's space, so it waits for the forge. A recolour repaints the
// layer's own solid fills and a retype rewrites its own text lines in place: the forge's reflow and
// kerning are not guessed, so its composed preview still has the last word.

import type { TemplateEditableLayer, TemplateLayerEdit } from '@continuum/contracts';

const SVG_NS = 'http://www.w3.org/2000/svg';
const ELEMENTS = new Set([
  'svg',
  'title',
  'defs',
  'pattern',
  'rect',
  'g',
  'polygon',
  'path',
  'circle',
  'text',
]);
const ATTRIBUTES = new Set([
  'viewBox',
  'width',
  'height',
  'x',
  'y',
  'cx',
  'cy',
  'r',
  'd',
  'points',
  'id',
  'role',
  'fill',
  'fill-opacity',
  'stroke',
  'stroke-width',
  'stroke-dasharray',
  'stroke-linejoin',
  'opacity',
  'paint-order',
  'font-size',
  'font-family',
  'text-anchor',
  'transform',
  'patternUnits',
  'patternTransform',
  'data-layer-id',
  'data-in',
]);
/** Only same-document references: no script, data or remote URLs in any value. */
const safeValue = (value: string) => !/javascript:|data:|url\((?!\s*#)/i.test(value);

/** The SVG rebuilt from the allowlist, or null when the string is not an SVG at all. */
export function safeSvg(svg: string): SVGSVGElement | null {
  const Parser = typeof window === 'undefined' ? undefined : window.DOMParser;
  if (!Parser) return null;
  const source = new Parser().parseFromString(svg, 'image/svg+xml').documentElement;
  if (source.localName !== 'svg') return null;
  const copy = (node: Element): Element | null => {
    if (!ELEMENTS.has(node.localName)) return null;
    const element = document.createElementNS(SVG_NS, node.localName);
    for (const attribute of Array.from(node.attributes))
      if (ATTRIBUTES.has(attribute.name) && safeValue(attribute.value))
        element.setAttribute(attribute.name, attribute.value);
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === 3)
        element.appendChild(document.createTextNode(child.textContent ?? ''));
      else if (child.nodeType === 1) {
        const kept = copy(child as Element);
        if (kept) element.appendChild(kept);
      }
    }
    return element;
  };
  return copy(source) as SVGSVGElement | null;
}

/** A layer's static pose; `x`/`y` are its AE Position. */
export type Pose = {
  x: number | null;
  y: number | null;
  rotation: number | null;
  scale: [number, number] | null;
  opacity: number | null;
  visible: boolean;
};

const poseOf = (layer: TemplateEditableLayer, edit?: TemplateLayerEdit): Pose => ({
  x: edit?.x ?? layer.x ?? null,
  y: edit?.y ?? layer.y ?? null,
  rotation: edit?.rotation ?? layer.rotation ?? null,
  scale: edit?.scale ?? layer.scale ?? null,
  opacity: edit?.opacity ?? layer.opacity ?? null,
  visible: edit?.visible ?? layer.visible,
});

/**
 * The comp-space move from one static pose to another. AE places a layer by
 * position · rotation · scale · (−anchor), so the anchor cancels:
 * new · old⁻¹ = T(p₁) R(r₁) S(s₁/s₀) R(−r₀) T(−p₀). Null when nothing moved or it cannot be known.
 */
export function poseDelta(from: Pose, to: Pose): string | null {
  if (from.x === null || from.y === null || to.x === null || to.y === null) return null;
  const [px, py] = [from.x, from.y];
  const [qx, qy] = [to.x, to.y];
  const r0 = from.rotation ?? 0;
  const r1 = to.rotation ?? 0;
  const [ax, ay] = from.scale ?? [100, 100];
  const [bx, by] = to.scale ?? [100, 100];
  if (!ax || !ay) return null;
  if (px === qx && py === qy && r0 === r1 && ax === bx && ay === by) return null;
  return `translate(${qx} ${qy}) rotate(${r1}) scale(${bx / ax} ${by / ay}) rotate(${-r0}) translate(${-px} ${-py})`;
}

export type PreviewEdits = {
  /** The scene's comp. */
  compId: number | null;
  layers: readonly TemplateEditableLayer[];
  /** The edits the SVG was composed with, and the ones on screen now. */
  rendered: Record<number, TemplateLayerEdit>;
  current: Record<number, TemplateLayerEdit>;
  /** The scene comp's stack, front first: as composed, and as it stands now. */
  renderedOrder: readonly number[];
  order: readonly number[];
};

/** Sanitize a scene once; subsequent edits keep its drawn nodes and selection targets alive. */
export function createLayerPreview(svg: string) {
  const root = safeSvg(svg);
  if (!root) return null;
  root.setAttribute('width', '100%');
  root.setAttribute('height', '100%');
  root.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  const groups = Array.from(root.querySelectorAll('g[data-layer-id]'));
  const originals = new Map(
    groups.map((group) => [
      group,
      ['transform', 'opacity', 'display'].map((key) => [key, group.getAttribute(key)] as const),
    ]),
  );
  const drawn = new Map<number, Element[]>();
  for (const group of groups) {
    const id = Number(group.getAttribute('data-layer-id'));
    drawn.set(id, [...(drawn.get(id) ?? []), group]);
  }
  // Each layer's own marks (not a nested layer's): its solid fills and its text lines, as drawn.
  const ownMarks = (id: number) =>
    (drawn.get(id) ?? []).flatMap((group) =>
      [group, ...Array.from(group.querySelectorAll('*'))].filter(
        (node) => node.closest('g[data-layer-id]') === group,
      ),
    );
  const fills = new Map<number, Element[]>();
  const lines = new Map<number, Element[]>();
  const drawnFill = new Map<Element, string | null>();
  const drawnText = new Map<Element, string>();
  for (const id of drawn.keys()) {
    const marks = ownMarks(id);
    const solid = marks.filter((node) => {
      const fill = node.getAttribute('fill');
      return !!fill && fill !== 'none' && !fill.startsWith('url(');
    });
    const targets = solid.length ? solid : (drawn.get(id) ?? []);
    fills.set(id, targets);
    for (const node of targets) drawnFill.set(node, node.getAttribute('fill'));
    const text = marks.filter((node) => node.localName === 'text');
    lines.set(id, text);
    for (const node of text) drawnText.set(node, node.textContent ?? '');
  }
  const inside = new Map<number, number[]>();
  const parented = new Map<number, number[]>();
  const add = (map: Map<number, number[]>, key: number, id: number) =>
    map.set(key, [...(map.get(key) ?? []), id]);
  for (const group of groups) {
    const holder = group.getAttribute('data-in');
    if (holder) add(inside, Number(holder), Number(group.getAttribute('data-layer-id')));
  }
  let layers: PreviewEdits['layers'] | null = null;
  let lastOrder: string | null = null;
  /** A layer and everything drawn with it: its precomp's children, and (optionally) its children by parenting. */
  const family = (id: number, withParented: boolean) => {
    const seen = new Set<number>();
    const stack = [id];
    while (stack.length) {
      const next = stack.pop() as number;
      if (seen.has(next)) continue;
      seen.add(next);
      stack.push(...(inside.get(next) ?? []), ...(withParented ? (parented.get(next) ?? []) : []));
    }
    return [...seen].flatMap((member) => drawn.get(member) ?? []);
  };

  const update = (edits: PreviewEdits) => {
    if (layers !== edits.layers) {
      layers = edits.layers;
      parented.clear();
      for (const layer of layers) if (layer.parentId) add(parented, layer.parentId, layer.layerId);
    }
    // Start from the composed pose so repeated moves never compound the previous local delta.
    for (const [group, attributes] of originals)
      for (const [key, value] of attributes) {
        if (group.getAttribute(key) === value) continue;
        if (value === null) group.removeAttribute(key);
        else group.setAttribute(key, value);
      }
    for (const [node, fill] of drawnFill)
      if (node.getAttribute('fill') !== fill) {
        if (fill === null) node.removeAttribute('fill');
        else node.setAttribute('fill', fill);
      }
    for (const [node, text] of drawnText) if (node.textContent !== text) node.textContent = text;
    for (const layer of edits.layers) {
      if (layer.compId !== edits.compId) continue;
      const fromFill = edits.rendered[layer.layerId]?.fillColor ?? layer.fillColor;
      const toFill = edits.current[layer.layerId]?.fillColor ?? layer.fillColor;
      if (toFill && fromFill && toFill.some((value, index) => value !== fromFill[index]))
        for (const node of fills.get(layer.layerId) ?? [])
          node.setAttribute('fill', cssRgb(toFill));
      const fromText = edits.rendered[layer.layerId]?.text ?? layer.text;
      const toText = edits.current[layer.layerId]?.text ?? layer.text;
      if (toText != null && toText !== fromText) retype(lines.get(layer.layerId) ?? [], toText);
      const from = poseOf(layer, edits.rendered[layer.layerId]);
      const to = poseOf(layer, edits.current[layer.layerId]);
      // Parenting carries the transform only; opacity and visibility stay with the layer and what
      // its precomp draws.
      const moved = family(layer.layerId, true);
      const own = family(layer.layerId, false);
      if (!own.length) continue;
      if (from.visible && !to.visible) {
        for (const group of own) group.setAttribute('display', 'none');
        continue;
      }
      // A parented layer's values are in its parent's space: its move waits for the forge.
      const move = layer.parentId ? null : poseDelta(from, to);
      if (move)
        for (const group of moved) {
          const prior = group.getAttribute('transform');
          group.setAttribute('transform', prior ? `${move} ${prior}` : move);
        }
      if (from.opacity && to.opacity !== null && to.opacity !== from.opacity) {
        const factor = to.opacity / from.opacity;
        for (const group of own) {
          const prior = Number(group.getAttribute('opacity') ?? 1);
          group.setAttribute('opacity', String(Math.max(0, Math.min(1, prior * factor))));
        }
      }
    }

    const nextOrder = edits.order.join();
    if (nextOrder !== (lastOrder ?? edits.renderedOrder.join()))
      restack(edits.order, (id) => family(id, false));
    lastOrder = nextOrder;
  };
  return { root, update };
}

/** The preview's markup with the edits made since it was composed applied, ready to inline. */
export function previewMarkup(svg: string, edits: PreviewEdits): string {
  const preview = createLayerPreview(svg);
  if (!preview) return '';
  preview.update(edits);
  return preview.root.outerHTML;
}

const cssRgb = (rgb: readonly number[]) =>
  `rgb(${rgb.map((value) => Math.round(Math.max(0, Math.min(1, value)) * 255)).join(' ')})`;

/** One AE line per drawn <text>, in order; overflow joins the last line, missing lines go blank. */
function retype(nodes: readonly Element[], text: string) {
  if (!nodes.length) return;
  const wanted = text.split(/\r\n|\r|\n/);
  nodes.forEach((node, index) => {
    node.textContent =
      index === nodes.length - 1 ? wanted.slice(index).join(' ') : (wanted[index] ?? '');
  });
}

/** Repaint the stack's runs (a layer plus its precomp's children) bottom first, where they stood. */
function restack(order: readonly number[], runOf: (id: number) => Element[]) {
  const FOLLOWING = 4; // Node.DOCUMENT_POSITION_FOLLOWING
  const before = (a: Element, b: Element) => (a.compareDocumentPosition(b) & FOLLOWING ? -1 : 1);
  const runs = order.map((id) => runOf(id).sort(before)).filter((run) => run.length);
  const nodes = runs.flat().sort(before);
  const first = nodes[0];
  if (!first?.parentNode) return;
  const parent = first.parentNode;
  const marker = document.createComment('');
  parent.insertBefore(marker, first);
  for (const node of nodes) node.remove();
  for (const run of [...runs].reverse()) for (const node of run) parent.insertBefore(node, marker);
  marker.remove();
}
