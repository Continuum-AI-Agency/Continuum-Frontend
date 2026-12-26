// Generates one module per Rune glyph under src/components/icons/rune/ from the runeicons-react
// devDependency, plus rune/index.ts re-exporting them by name. One module per glyph (not one file
// of constants) is what lets the bundler drop the glyphs a route never renders: #127 shipped all
// 221 in one module and every route's first load grew 40-58 KiB (reverted in #138).
// Run after bumping runeicons-react: `bun run icons:generate`.
//
// Rune's own components accept only `size`, and every path hard-codes its stroke, so a
// `className="fill-…"` or `strokeWidth` from a call site cannot reach it. This lifts the
// shared stroke attributes onto the root <svg> (see createIcon.tsx) and keeps only what
// differs per element, which is how lucide renders and what our call sites expect.

import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { optimize } from 'svgo';

const require = createRequire(path.join(process.cwd(), 'package.json'));
// The package exports no ./package.json, so it is found through its main entry (dist/index.js).
const packageDir = path.dirname(path.dirname(require.resolve('runeicons-react')));
const { version } = JSON.parse(readFileSync(path.join(packageDir, 'package.json'), 'utf8'));
const { ICONS } = await import(
  pathToFileURL(path.join(packageDir, 'dist/icons.generated.js')).href
);

const outDir = path.join(process.cwd(), 'src/components/icons');
const DEFAULT_VIEW_BOX = '0 0 24 24';
const ROOT_STROKE = {
  stroke: 'currentColor',
  'stroke-width': '2',
  'stroke-linecap': 'round',
  'stroke-linejoin': 'round',
};
// What an element would have had without the root's attributes, written out wherever it
// leaned on the SVG default, so lifting the stroke to the root changes no pixel.
const SVG_DEFAULTS = {
  stroke: 'none',
  'stroke-width': '1',
  'stroke-linecap': 'butt',
  'stroke-linejoin': 'miter',
};
const SHAPES = new Set(['path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon']);

function parseMarkup(markup) {
  const root = { tag: '#root', attrs: {}, children: [] };
  const stack = [root];
  for (const [, closing, tag, rawAttrs, selfClosing] of markup.matchAll(
    /<(\/?)([a-zA-Z]+)([^>]*?)(\/?)>/g,
  )) {
    if (closing) {
      stack.pop();
      continue;
    }
    const attrs = Object.fromEntries(
      [...rawAttrs.matchAll(/([a-zA-Z:-]+)="([^"]*)"/g)].map(([, k, v]) => [k, v]),
    );
    const node = { tag, attrs, children: [] };
    stack.at(-1).children.push(node);
    if (!selfClosing) stack.push(node);
  }
  return root.children;
}

function coversViewBox(clipPath, viewBox) {
  const [, , w, h] = viewBox.split(' ');
  const [shape] = clipPath.children;
  return (
    clipPath.children.length === 1 &&
    shape.tag === 'rect' &&
    !shape.attrs.x &&
    !shape.attrs.y &&
    shape.attrs.width === w &&
    shape.attrs.height === h
  );
}

// Figma exports wrap glyphs in `<g fill="none">` and a clip group whose clip is the whole
// viewBox; both are no-ops once the root carries fill="none", so they are unwrapped.
function simplify(nodes, viewBox) {
  const noOpClipIds = new Set(
    nodes
      .filter((n) => n.tag === 'defs')
      .flatMap((d) => d.children)
      .filter((c) => c.tag === 'clipPath' && coversViewBox(c, viewBox))
      .map((c) => c.attrs.id),
  );
  return nodes.flatMap((node) => {
    if (node.tag === 'g' && Object.keys(node.attrs).length === 1 && node.attrs.fill === 'none') {
      return simplify(node.children, viewBox);
    }
    const clipId = node.attrs['clip-path']?.match(/^url\(#(.+)\)$/)?.[1];
    if (node.tag === 'g' && clipId && noOpClipIds.has(clipId)) {
      return simplify(node.children, viewBox);
    }
    if (node.tag === 'defs') {
      const kept = node.children.filter((c) => !noOpClipIds.has(c.attrs.id));
      return kept.length ? [{ ...node, children: kept }] : [];
    }
    return [{ ...node, children: simplify(node.children, viewBox) }];
  });
}

// Rune ships Figma's export: absolute cubic curves to five decimals, about three times the bytes of
// the same outline as arcs and relative commands. Every route pays for the glyphs it renders, so
// the path data is minified here. The stroke attributes tell svgo to keep zero-length dots.
const PATH_PRECISION = 3;
function minifyPath(d) {
  const { data } = optimize(
    `<svg xmlns="http://www.w3.org/2000/svg"><path stroke="#000" stroke-linecap="round" d="${d}"/></svg>`,
    { plugins: [{ name: 'convertPathData', params: { floatPrecision: PATH_PRECISION } }] },
  );
  const minified = data.match(/ d="([^"]*)"/)?.[1];
  if (!minified) throw new Error(`svgo dropped the path ${d}`);
  return minified;
}

function liftRootStroke(node, insideDefs = false) {
  const attrs = { ...node.attrs };
  if (attrs.d) attrs.d = minifyPath(attrs.d);
  if (SHAPES.has(node.tag) && !insideDefs) {
    for (const [key, rootValue] of Object.entries(ROOT_STROKE)) {
      if (attrs[key] === rootValue) delete attrs[key];
      else if (attrs[key] === undefined) attrs[key] = SVG_DEFAULTS[key];
    }
    if (attrs.stroke === 'none') {
      for (const key of ['stroke-width', 'stroke-linecap', 'stroke-linejoin']) delete attrs[key];
    }
  }
  const nextInsideDefs = insideDefs || node.tag === 'defs';
  return { ...node, attrs, children: node.children.map((c) => liftRootStroke(c, nextInsideDefs)) };
}

const camel = (name) => name.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
const pascal = (id) =>
  id
    .split('-')
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join('');

function serialize(node) {
  const attrs = `{ ${Object.entries(node.attrs)
    .map(([k, v]) => `${camel(k)}: ${JSON.stringify(v)}`)
    .join(', ')} }`;
  const children = node.children.length ? `, [${node.children.map(serialize).join(', ')}]` : '';
  return `['${node.tag}', ${attrs}${children}]`;
}

const runeDir = path.join(outDir, 'rune');
rmSync(runeDir, { recursive: true, force: true });
mkdirSync(runeDir, { recursive: true });
const banner = `// Generated by scripts/generate-rune-icons.mjs from runeicons-react@${version}. Do not edit.\n`;
const entries = [];
for (const icon of ICONS) {
  const normal = icon.variants.normal;
  if (!normal) continue;
  // Ids are `<category>-<name>`; the component name drops the category, as runeicons-react does.
  const slug = icon.id.slice(icon.id.indexOf('-') + 1);
  const name = pascal(slug);
  if (entries.some((e) => e.name === name)) throw new Error(`Two Rune glyphs map to ${name}`);
  const nodes = simplify(parseMarkup(normal.markup), normal.viewBox).map((n) => liftRootStroke(n));
  const viewBox = normal.viewBox === DEFAULT_VIEW_BOX ? '' : `, ${JSON.stringify(normal.viewBox)}`;
  writeFileSync(
    path.join(runeDir, `${slug}.ts`),
    `${banner}import { createIcon } from '../createIcon';\n\nexport const ${name} = /* @__PURE__ */ createIcon(\n  '${slug}',\n  [${nodes.map(serialize).join(', ')}]${viewBox},\n);\n`,
  );
  entries.push({ name, slug });
}
entries.sort((a, b) => a.name.localeCompare(b.name));
writeFileSync(
  path.join(runeDir, 'index.ts'),
  `${banner}// Rune Icons (https://runeicons.com) are licensed under Apache-2.0; see ../RUNEICONS_LICENSE.\n\n${entries
    .map((e) => `export { ${e.name} } from './${e.slug}';`)
    .join('\n')}\n`,
);
writeFileSync(
  path.join(outDir, 'RUNEICONS_LICENSE'),
  readFileSync(path.join(packageDir, 'LICENSE'), 'utf8').replace(/\r\n/g, '\n'),
);
console.log(`Wrote ${entries.length} Rune glyphs from runeicons-react@${version}`);
