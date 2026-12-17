// The contrast of chart text, which axe does not judge: axe's color-contrast rule skips SVG
// <text>, so a label printed on a chart's own fill (a treemap tile, a stacked bar's segment) passed
// the Live a11y gate whatever its ink. This measures every visible SVG <text> in the gallery items
// against what is painted under it, in the page, and returns each one under WCAG AA (4.5:1, 3:1
// for large text).
//
// Runs inside the page (Playwright `page.evaluate`), so it is one self-contained function: no
// imports, no closures over module values.

export type SvgTextContrastIssue = {
  item: string;
  text: string;
  ratio: number;
  need: number;
  fill: string;
  under: string;
};

export function svgTextContrastIssues(): SvgTextContrastIssue[] {
  const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  if (!canvas) return [];
  /** Any CSS colour as sRGB 0..255 and alpha 0..1, read back from a 1px canvas. */
  const rgba = (color: string): [number, number, number, number] => {
    canvas.clearRect(0, 0, 1, 1);
    canvas.fillStyle = 'transparent';
    canvas.fillStyle = color;
    canvas.fillRect(0, 0, 1, 1);
    const [r = 0, g = 0, b = 0, a = 0] = canvas.getImageData(0, 0, 1, 1).data;
    return [r, g, b, a / 255];
  };
  const over = (
    top: [number, number, number, number],
    under: [number, number, number, number],
  ): [number, number, number, number] => {
    const a = top[3];
    return [
      top[0] * a + under[0] * (1 - a),
      top[1] * a + under[1] * (1 - a),
      top[2] * a + under[2] * (1 - a),
      1,
    ];
  };
  const luminance = ([r, g, b]: readonly number[]) => {
    const channel = (value: number) => {
      const v = value / 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * channel(r ?? 0) + 0.7152 * channel(g ?? 0) + 0.0722 * channel(b ?? 0);
  };
  const ratioOf = (a: readonly number[], b: readonly number[]) => {
    const la = luminance(a);
    const lb = luminance(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  };
  const SHAPES = new Set(['rect', 'path', 'circle', 'ellipse', 'polygon']);
  const opacityOf = (element: Element) => {
    let opacity = 1;
    for (let node: Element | null = element; node; node = node.parentElement)
      opacity *= Number(getComputedStyle(node).opacity || '1');
    return opacity;
  };
  /** The colour painted at a point under the text: SVG fills and HTML backgrounds, top down. */
  const paintAt = (
    x: number,
    y: number,
    text: Element,
  ): [number, number, number, number] | null => {
    const layers: [number, number, number, number][] = [];
    for (const element of document.elementsFromPoint(x, y)) {
      if (element === text || text.contains(element)) continue;
      const style = getComputedStyle(element);
      if (element instanceof SVGElement) {
        if (!SHAPES.has(element.tagName.toLowerCase())) continue;
        if (!style.fill || style.fill === 'none' || style.fill.startsWith('url')) continue;
        const fill = rgba(style.fill);
        const alpha = fill[3] * Number(style.fillOpacity || '1') * opacityOf(element);
        if (alpha <= 0.02) continue;
        layers.push([fill[0], fill[1], fill[2], alpha]);
      } else {
        if (style.backgroundImage !== 'none') return null;
        const background = rgba(style.backgroundColor);
        if (background[3] <= 0) continue;
        layers.push([
          background[0],
          background[1],
          background[2],
          background[3] * opacityOf(element),
        ]);
      }
      if ((layers[layers.length - 1]?.[3] ?? 0) >= 1) break;
    }
    const dark = document.documentElement.classList.contains('dark');
    let color: [number, number, number, number] = dark ? [0, 0, 0, 1] : [255, 255, 255, 1];
    for (const layer of layers.reverse()) color = over(layer, color);
    return color;
  };

  const issues: SvgTextContrastIssue[] = [];
  for (const item of document.querySelectorAll<HTMLElement>('[data-gallery-item]')) {
    const texts = item.querySelectorAll('svg text');
    if (texts.length === 0) continue;
    for (const text of texts) {
      const words = (text.textContent ?? '').trim();
      if (!words) continue;
      const style = getComputedStyle(text);
      if (style.visibility === 'hidden' || style.display === 'none') continue;
      const opacity = opacityOf(text);
      if (opacity <= 0.02) continue;
      let box = text.getBoundingClientRect();
      if (box.width < 2 || box.height < 2) continue;
      // Points outside the viewport hit nothing: bring the label into view first.
      if (box.top < 0 || box.left < 0 || box.bottom > innerHeight || box.right > innerWidth) {
        text.scrollIntoView({ block: 'center', inline: 'center' });
        box = text.getBoundingClientRect();
      }
      const ink = rgba(style.fill.startsWith('url') ? style.color : style.fill);
      // Five points along the middle of the line: the most common colour under them is the ground,
      // so a gridline or a tick under one letter does not decide it.
      const grounds = new Map<string, { color: [number, number, number, number]; n: number }>();
      for (const share of [0.15, 0.32, 0.5, 0.68, 0.85]) {
        const ground = paintAt(box.left + box.width * share, box.top + box.height * 0.55, text);
        if (!ground) continue;
        const key = ground.map((v) => Math.round(v)).join(',');
        const held = grounds.get(key);
        if (held) held.n += 1;
        else grounds.set(key, { color: ground, n: 1 });
      }
      const ground = [...grounds.values()].sort((a, b) => b.n - a.n)[0]?.color;
      if (!ground) continue;
      const shown = over([ink[0], ink[1], ink[2], ink[3] * opacity], ground);
      const ratio = ratioOf(shown, ground);
      // Large text: 24px, or 18.66px bold, as drawn on screen (the viewBox scales the font).
      const scale = (text as SVGGraphicsElement).getScreenCTM?.()?.a ?? 1;
      const px = Number.parseFloat(style.fontSize) * scale;
      const large = px >= 24 || (Number(style.fontWeight) >= 700 && px >= 18.66);
      const need = large ? 3 : 4.5;
      if (ratio + 0.005 < need)
        issues.push({
          item: item.getAttribute('data-gallery-item') ?? '',
          text: words.slice(0, 40),
          ratio: Math.round(ratio * 100) / 100,
          need,
          fill: style.fill,
          under: `rgb(${ground
            .slice(0, 3)
            .map((v) => Math.round(v))
            .join(', ')})`,
        });
    }
  }
  window.scrollTo(0, 0);
  return issues;
}
