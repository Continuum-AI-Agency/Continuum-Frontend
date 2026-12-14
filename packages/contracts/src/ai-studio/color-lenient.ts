import { RENDER_WARNING_CODE } from './render-check';

/** The 148 CSS named colours (CSS Color 4), by their `rrggbb`. */
const NAMED_COLORS: ReadonlyMap<string, string> = new Map(
  Object.entries({
    aliceblue: 'f0f8ff',
    antiquewhite: 'faebd7',
    aqua: '00ffff',
    aquamarine: '7fffd4',
    azure: 'f0ffff',
    beige: 'f5f5dc',
    bisque: 'ffe4c4',
    black: '000000',
    blanchedalmond: 'ffebcd',
    blue: '0000ff',
    blueviolet: '8a2be2',
    brown: 'a52a2a',
    burlywood: 'deb887',
    cadetblue: '5f9ea0',
    chartreuse: '7fff00',
    chocolate: 'd2691e',
    coral: 'ff7f50',
    cornflowerblue: '6495ed',
    cornsilk: 'fff8dc',
    crimson: 'dc143c',
    cyan: '00ffff',
    darkblue: '00008b',
    darkcyan: '008b8b',
    darkgoldenrod: 'b8860b',
    darkgray: 'a9a9a9',
    darkgreen: '006400',
    darkgrey: 'a9a9a9',
    darkkhaki: 'bdb76b',
    darkmagenta: '8b008b',
    darkolivegreen: '556b2f',
    darkorange: 'ff8c00',
    darkorchid: '9932cc',
    darkred: '8b0000',
    darksalmon: 'e9967a',
    darkseagreen: '8fbc8f',
    darkslateblue: '483d8b',
    darkslategray: '2f4f4f',
    darkslategrey: '2f4f4f',
    darkturquoise: '00ced1',
    darkviolet: '9400d3',
    deeppink: 'ff1493',
    deepskyblue: '00bfff',
    dimgray: '696969',
    dimgrey: '696969',
    dodgerblue: '1e90ff',
    firebrick: 'b22222',
    floralwhite: 'fffaf0',
    forestgreen: '228b22',
    fuchsia: 'ff00ff',
    gainsboro: 'dcdcdc',
    ghostwhite: 'f8f8ff',
    gold: 'ffd700',
    goldenrod: 'daa520',
    gray: '808080',
    green: '008000',
    greenyellow: 'adff2f',
    grey: '808080',
    honeydew: 'f0fff0',
    hotpink: 'ff69b4',
    indianred: 'cd5c5c',
    indigo: '4b0082',
    ivory: 'fffff0',
    khaki: 'f0e68c',
    lavender: 'e6e6fa',
    lavenderblush: 'fff0f5',
    lawngreen: '7cfc00',
    lemonchiffon: 'fffacd',
    lightblue: 'add8e6',
    lightcoral: 'f08080',
    lightcyan: 'e0ffff',
    lightgoldenrodyellow: 'fafad2',
    lightgray: 'd3d3d3',
    lightgreen: '90ee90',
    lightgrey: 'd3d3d3',
    lightpink: 'ffb6c1',
    lightsalmon: 'ffa07a',
    lightseagreen: '20b2aa',
    lightskyblue: '87cefa',
    lightslategray: '778899',
    lightslategrey: '778899',
    lightsteelblue: 'b0c4de',
    lightyellow: 'ffffe0',
    lime: '00ff00',
    limegreen: '32cd32',
    linen: 'faf0e6',
    magenta: 'ff00ff',
    maroon: '800000',
    mediumaquamarine: '66cdaa',
    mediumblue: '0000cd',
    mediumorchid: 'ba55d3',
    mediumpurple: '9370db',
    mediumseagreen: '3cb371',
    mediumslateblue: '7b68ee',
    mediumspringgreen: '00fa9a',
    mediumturquoise: '48d1cc',
    mediumvioletred: 'c71585',
    midnightblue: '191970',
    mintcream: 'f5fffa',
    mistyrose: 'ffe4e1',
    moccasin: 'ffe4b5',
    navajowhite: 'ffdead',
    navy: '000080',
    oldlace: 'fdf5e6',
    olive: '808000',
    olivedrab: '6b8e23',
    orange: 'ffa500',
    orangered: 'ff4500',
    orchid: 'da70d6',
    palegoldenrod: 'eee8aa',
    palegreen: '98fb98',
    paleturquoise: 'afeeee',
    palevioletred: 'db7093',
    papayawhip: 'ffefd5',
    peachpuff: 'ffdab9',
    peru: 'cd853f',
    pink: 'ffc0cb',
    plum: 'dda0dd',
    powderblue: 'b0e0e6',
    purple: '800080',
    rebeccapurple: '663399',
    red: 'ff0000',
    rosybrown: 'bc8f8f',
    royalblue: '4169e1',
    saddlebrown: '8b4513',
    salmon: 'fa8072',
    sandybrown: 'f4a460',
    seagreen: '2e8b57',
    seashell: 'fff5ee',
    sienna: 'a0522d',
    silver: 'c0c0c0',
    skyblue: '87ceeb',
    slateblue: '6a5acd',
    slategray: '708090',
    slategrey: '708090',
    snow: 'fffafa',
    springgreen: '00ff7f',
    steelblue: '4682b4',
    tan: 'd2b48c',
    teal: '008080',
    thistle: 'd8bfd8',
    tomato: 'ff6347',
    turquoise: '40e0d0',
    violet: 'ee82ee',
    wheat: 'f5deb3',
    white: 'ffffff',
    whitesmoke: 'f5f5f5',
    yellow: 'ffff00',
    yellowgreen: '9acd32',
  }),
);

export type LenientColor = {
  /** Lowercase `#rrggbb`. */
  hex: string;
  /** Absent when the input was already that exact `#rrggbb`. */
  code?: typeof RENDER_WARNING_CODE.colorNormalized | typeof RENDER_WARNING_CODE.colorAlphaDropped;
};

const NUMBER = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/;
const clamp = (value: number, max: number) => Math.min(max, Math.max(0, value));

/** A number, or a percentage of `full`; null when it is neither. */
function amount(token: string, full: number): number | null {
  const percent = token.endsWith('%');
  const digits = percent ? token.slice(0, -1) : token;
  if (!NUMBER.test(digits)) return null;
  return percent ? (Number(digits) / 100) * full : Number(digits);
}

const HUE_UNITS: Readonly<Record<string, number>> = {
  deg: 1,
  grad: 0.9,
  rad: 180 / Math.PI,
  turn: 360,
};

function hue(token: string): number | null {
  // `grad` before `rad`: both end the same way.
  const unit = Object.keys(HUE_UNITS).find((name) => token.endsWith(name));
  const digits = unit ? token.slice(0, -unit.length) : token;
  return NUMBER.test(digits) ? Number(digits) * (HUE_UNITS[unit ?? 'deg'] ?? 1) : null;
}

/** `rgb()`/`hsl()` arguments: three channels then an optional alpha, by commas, spaces or `/`. */
function channels(body: string): { parts: string[]; alpha: number } | null {
  const [color = '', alphaPart, extra] = body.split('/');
  if (extra !== undefined) return null;
  const parts = color.split(/[\s,]+/).filter(Boolean);
  const alphaToken = alphaPart?.trim() ?? (parts.length === 4 ? parts.pop() : undefined);
  if (parts.length !== 3) return null;
  const alpha = alphaToken === undefined ? 1 : amount(alphaToken, 1);
  return alpha === null ? null : { parts, alpha: clamp(alpha, 1) };
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return [f(0) * 255, f(8) * 255, f(4) * 255];
}

/** The colour and its alpha, or null when the text names no colour this reads. */
function read(text: string): { rgb: [number, number, number]; alpha: number } | null {
  if (text === 'transparent') return { rgb: [0, 0, 0], alpha: 0 };
  const named = NAMED_COLORS.get(text);
  const hex = named ?? /^#?([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(text)?.[1];
  if (hex) {
    const full = hex.length <= 4 ? hex.replace(/./g, '$&$&') : hex;
    const [r = 0, g = 0, b = 0, a = 255] = (full.match(/../g) ?? []).map((pair) =>
      parseInt(pair, 16),
    );
    return { rgb: [r, g, b], alpha: a / 255 };
  }
  const fn = /^(rgb|hsl)a?\((.*)\)$/.exec(text);
  const args = fn ? channels(fn[2] ?? '') : null;
  if (!fn || !args) return null;
  const [first = '', second = '', third = ''] = args.parts;
  if (fn[1] === 'rgb') {
    const [r, g, b] = args.parts.map((part) => amount(part, 255));
    if (r == null || g == null || b == null) return null;
    return { rgb: [r, g, b], alpha: args.alpha };
  }
  const h = hue(first);
  // CSS Color 4 lets saturation and lightness be bare numbers, read as percentages.
  const s = amount(second.endsWith('%') ? second : `${second}%`, 1);
  const l = amount(third.endsWith('%') ? third : `${third}%`, 1);
  if (h === null || s === null || l === null) return null;
  return { rgb: hslToRgb(((h % 360) + 360) % 360, clamp(s, 1), clamp(l, 1)), alpha: args.alpha };
}

/**
 * A colour as lenient rendering takes it: lowercase `#rrggbb`, with `COLOR_NORMALIZED` when the
 * text was written any other way and `COLOR_ALPHA_DROPPED` when it was see-through — a render
 * fill has no alpha, so it is drawn opaque. Null when no colour can be read.
 */
export function parseColorLenient(input: string): LenientColor | null {
  const color = read(input.trim().toLowerCase());
  if (!color) return null;
  const hex = `#${color.rgb
    .map((channel) => Math.round(clamp(channel, 255)).toString(16).padStart(2, '0'))
    .join('')}`;
  if (color.alpha < 1) return { hex, code: RENDER_WARNING_CODE.colorAlphaDropped };
  return hex === input ? { hex } : { hex, code: RENDER_WARNING_CODE.colorNormalized };
}
