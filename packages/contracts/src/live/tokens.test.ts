// Guards the Live palette: every text token clears WCAG AA on the surfaces it sits on, in both
// themes, and the categorical slots stay distinguishable next to each other (CIEDE2000, normal
// vision and simulated protan/deutan). A token change that regresses either fails here.
import { describe, expect, it } from 'bun:test';
import {
  LIVE_COLORS,
  LIVE_MOTION_STEPS,
  LIVE_PLATFORMS,
  LIVE_SERIES_NAMES,
  LIVE_THEMES,
  type LiveTheme,
  liveCardColorVariables,
  renderLiveCardTokensCss,
  renderLiveCssBlock,
  renderLiveWebTokensCss,
} from './tokens';

type Rgb = readonly [number, number, number];

function hexToRgb(hex: string): Rgb {
  const h = hex.replace('#', '');
  if (!/^[0-9a-f]{6}$/i.test(h)) throw new Error(`not a #rrggbb colour: ${hex}`);
  return [0, 2, 4].map((i) => Number.parseInt(h.slice(i, i + 2), 16)) as unknown as Rgb;
}

const toLinear = (c: number) => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const fromLinear = (v: number) => {
  const c = Math.min(1, Math.max(0, v));
  return 255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
};

function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map(toLinear) as unknown as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

function rgbToLab([r8, g8, b8]: Rgb): Rgb {
  const [r, g, b] = [toLinear(r8), toLinear(g8), toLinear(b8)];
  const x = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047;
  const y = 0.2126729 * r + 0.7151522 * g + 0.072175 * b;
  const z = (0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883;
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 / 116) * t + 16 / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}

/** CIEDE2000 (Sharma, Wu, Dalal 2005), kL = kC = kH = 1. */
function deltaE2000(lab1: Rgb, lab2: Rgb): number {
  const [L1, a1, b1] = lab1;
  const [L2, a2, b2] = lab2;
  const rad = Math.PI / 180;
  const C1 = Math.hypot(a1, b1);
  const C2 = Math.hypot(a2, b2);
  const Cbar = (C1 + C2) / 2;
  const G = 0.5 * (1 - Math.sqrt(Cbar ** 7 / (Cbar ** 7 + 25 ** 7)));
  const a1p = (1 + G) * a1;
  const a2p = (1 + G) * a2;
  const C1p = Math.hypot(a1p, b1);
  const C2p = Math.hypot(a2p, b2);
  const hue = (b: number, a: number) => {
    if (a === 0 && b === 0) return 0;
    const h = Math.atan2(b, a) / rad;
    return h < 0 ? h + 360 : h;
  };
  const h1p = hue(b1, a1p);
  const h2p = hue(b2, a2p);
  const dLp = L2 - L1;
  const dCp = C2p - C1p;
  let dhp = 0;
  if (C1p * C2p !== 0) {
    dhp = h2p - h1p;
    if (dhp > 180) dhp -= 360;
    else if (dhp < -180) dhp += 360;
  }
  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin((dhp * rad) / 2);
  const Lbp = (L1 + L2) / 2;
  const Cbp = (C1p + C2p) / 2;
  let hbp = h1p + h2p;
  if (C1p * C2p !== 0) {
    if (Math.abs(h1p - h2p) <= 180) hbp = (h1p + h2p) / 2;
    else hbp = h1p + h2p < 360 ? (h1p + h2p + 360) / 2 : (h1p + h2p - 360) / 2;
  }
  const T =
    1 -
    0.17 * Math.cos((hbp - 30) * rad) +
    0.24 * Math.cos(2 * hbp * rad) +
    0.32 * Math.cos((3 * hbp + 6) * rad) -
    0.2 * Math.cos((4 * hbp - 63) * rad);
  const dTheta = 30 * Math.exp(-(((hbp - 275) / 25) ** 2));
  const Rc = 2 * Math.sqrt(Cbp ** 7 / (Cbp ** 7 + 25 ** 7));
  const Sl = 1 + (0.015 * (Lbp - 50) ** 2) / Math.sqrt(20 + (Lbp - 50) ** 2);
  const Sc = 1 + 0.045 * Cbp;
  const Sh = 1 + 0.015 * Cbp * T;
  const Rt = -Math.sin(2 * dTheta * rad) * Rc;
  return Math.sqrt(
    (dLp / Sl) ** 2 + (dCp / Sc) ** 2 + (dHp / Sh) ** 2 + Rt * (dCp / Sc) * (dHp / Sh),
  );
}

/** Machado, Oliveira & Fernandes (2009) full-severity dichromacy, applied in linear RGB. */
const CVD_MATRICES = {
  protan: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deutan: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
} as const;
type Vision = 'normal' | keyof typeof CVD_MATRICES;

function simulate(rgb: Rgb, vision: Vision): Rgb {
  if (vision === 'normal') return rgb;
  const [r, g, b] = [toLinear(rgb[0]), toLinear(rgb[1]), toLinear(rgb[2])];
  return CVD_MATRICES[vision].map(([kr, kg, kb]) =>
    fromLinear(kr * r + kg * g + kb * b),
  ) as unknown as Rgb;
}

function distance(a: string, b: string, vision: Vision): number {
  return deltaE2000(
    rgbToLab(simulate(hexToRgb(a), vision)),
    rgbToLab(simulate(hexToRgb(b), vision)),
  );
}

const AA_TEXT = 4.5;
const AA_UI = 3;

/** Text tokens and the surfaces each sits on. Status inks are read on cards and the page; the
 * muted inks also on the sunken well (chips, tracks). */
function textPairs(theme: LiveTheme): Array<[string, string, string, number]> {
  const c = LIVE_COLORS[theme];
  const n = c.neutral;
  const pairs: Array<[string, string, string, number]> = [];
  const cards = { canvas: n.canvas, surface: n.surface, raised: n.raised };
  for (const [bgName, bg] of Object.entries(cards)) {
    pairs.push([`ink/${bgName}`, n.ink, bg, AA_TEXT]);
    pairs.push([`inkMuted/${bgName}`, n.inkMuted, bg, AA_TEXT]);
    pairs.push([`inkFaint/${bgName}`, n.inkFaint, bg, AA_TEXT]);
    for (const tone of ['good', 'bad', 'warn', 'info'] as const) {
      pairs.push([`${tone}.ink/${bgName}`, c[tone].ink, bg, AA_TEXT]);
    }
    pairs.push([`primary/${bgName}`, c.primary.base, bg, AA_TEXT]);
  }
  pairs.push(['ink/sunken', n.ink, n.sunken, AA_TEXT]);
  pairs.push(['inkMuted/sunken', n.inkMuted, n.sunken, AA_TEXT]);
  pairs.push(['onPrimary/primary', c.primary.onPrimary, c.primary.base, AA_TEXT]);
  for (const platform of LIVE_PLATFORMS) {
    const p = c.platform[platform];
    pairs.push([`platform.${platform}.ink/soft`, p.ink, p.soft, AA_TEXT]);
  }
  return pairs;
}

/** Marks that must clear 3:1 against the card (WCAG 1.4.11). The light aqua/yellow/magenta
 * slots sit under it by design: each chart that uses them ships a legend with direct labels and
 * a table view (see archetypes.module.css). Their floor pins today's values so they cannot fade
 * further. */
const SERIES_UI_FLOOR: Readonly<Record<LiveTheme, Readonly<Record<string, number>>>> = {
  light: { aqua: 2.6, yellow: 2.0, magenta: 2.5 },
  dark: {},
};

describe('Live text contrast (WCAG AA)', () => {
  for (const theme of LIVE_THEMES) {
    for (const [name, fg, bg, floor] of textPairs(theme)) {
      it(`${theme}: ${name} clears ${floor}:1`, () => {
        expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(floor);
      });
    }
  }
});

/** The top bars' text (LiveChromeTokens). Two mockup values sit under AA in light, kept as the
 * owner approved them: the faint section labels and the amber "7 de 9". Ejecutar's chips (its
 * approved mockup, 2026-12-15) sit a little under AA on their soft fills too. Their floors pin
 * today's values so they cannot fade further. */
const CHROME_FLOOR: Readonly<Record<LiveTheme, Readonly<Record<string, number>>>> = {
  light: {
    inkFaint: 2.5,
    warn: 3.4,
    good: 3.8,
    bad: 4.4,
    teal: 4.4,
    warnSoft: 3.0,
    neutralSoft: 4.4,
  },
  dark: {},
};

describe('Live top-bar contrast', () => {
  for (const theme of LIVE_THEMES) {
    const c = LIVE_COLORS[theme];
    const k = c.chrome;
    const floor = (name: string) => CHROME_FLOOR[theme][name] ?? AA_TEXT;
    const pairs: Array<[string, string, string, number]> = [
      ['ink/app', k.ink, k.app, AA_TEXT],
      ['inkMuted/app', k.inkMuted, k.app, AA_TEXT],
      ['inkMuted/tabs', k.inkMuted, c.neutral.surface, AA_TEXT],
      ['inkFaint/app', k.inkFaint, k.app, floor('inkFaint')],
      ['onAccent/accent', k.onAccent, k.accent, AA_TEXT],
      ['accentInk/raised', k.accentInk, c.neutral.raised, AA_TEXT],
      ['warn/raised', k.warn, c.neutral.raised, floor('warn')],
      // Ejecutar's status chips and verdicts: the tone's text on its own soft fill.
      ['good/goodSoft', k.good, k.goodSoft, floor('good')],
      ['bad/badSoft', k.bad, k.badSoft, floor('bad')],
      ['teal/tealSoft', k.teal, k.tealSoft, floor('teal')],
      ['warn/warnSoft', k.warn, k.warnSoft, floor('warnSoft')],
      ['inkMuted/neutralSoft', k.inkMuted, k.neutralSoft, floor('neutralSoft')],
    ];
    for (const [name, fg, bg, min] of pairs) {
      it(`${theme}: ${name} clears ${min}:1`, () => {
        expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(min);
      });
    }
  }
});

describe('Live marks contrast (UI 3:1)', () => {
  for (const theme of LIVE_THEMES) {
    const c = LIVE_COLORS[theme];
    for (const tone of ['good', 'bad', 'warn', 'info'] as const) {
      it(`${theme}: ${tone} fill clears 3:1 on the card`, () => {
        expect(contrastRatio(c[tone].fill, c.neutral.surface)).toBeGreaterThanOrEqual(AA_UI);
      });
    }
    it(`${theme}: the focus ring (primary) clears 3:1 on the card`, () => {
      expect(contrastRatio(c.primary.base, c.neutral.surface)).toBeGreaterThanOrEqual(AA_UI);
    });
    for (const name of LIVE_SERIES_NAMES) {
      const floor = SERIES_UI_FLOOR[theme][name] ?? AA_UI;
      it(`${theme}: series ${name} clears ${floor}:1 on the page`, () => {
        expect(contrastRatio(c.series[name], c.neutral.canvas)).toBeGreaterThanOrEqual(floor);
      });
    }
  }
});

describe('Live series separation (CIEDE2000, adjacent slots)', () => {
  const FLOOR: Record<Vision, number> = { normal: 35, protan: 12, deutan: 12 };
  for (const theme of LIVE_THEMES) {
    const slots = LIVE_SERIES_NAMES.map((n) => LIVE_COLORS[theme].series[n]);
    for (const vision of ['normal', 'protan', 'deutan'] as const) {
      it(`${theme}, ${vision}: every adjacent pair is at least ΔE ${FLOOR[vision]}`, () => {
        slots.slice(1).forEach((next, i) => {
          expect(distance(slots[i] ?? next, next, vision)).toBeGreaterThanOrEqual(FLOOR[vision]);
        });
      });
    }
    it(`${theme}: no two slots repeat`, () => {
      expect(new Set(slots).size).toBe(slots.length);
    });
  }
});

describe('deltaE2000', () => {
  it('matches the Sharma et al. reference pairs', () => {
    expect(deltaE2000([50, 2.6772, -79.7751], [50, 0, -82.7485])).toBeCloseTo(2.0425, 3);
    expect(deltaE2000([50, -1, 2], [50, 0, 0])).toBeCloseTo(2.3669, 3);
    expect(deltaE2000([2.0776, 0.0795, -1.135], [0.9033, -0.0636, -0.5514])).toBeCloseTo(0.9082, 3);
  });
  it('is zero for one colour', () => {
    expect(distance('#2a78d6', '#2a78d6', 'normal')).toBe(0);
  });
});

describe('contrastRatio', () => {
  it('reads black on white as 21:1 and is symmetric', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrastRatio('#ffffff', '#5a48f9')).toBeCloseTo(contrastRatio('#5a48f9', '#ffffff'), 9);
  });
});

describe('renderers', () => {
  it('renders one declaration per variable', () => {
    expect(renderLiveCssBlock('.x', { '--a': '1', '--b': 'red' })).toBe(
      '.x {\n  --a: 1;\n  --b: red;\n}',
    );
  });

  it('web CSS carries light on :root, dark on .dark, [data-theme=dark] and the system preference', () => {
    const css = renderLiveWebTokensCss();
    expect(css).toContain(':root {\n  --live-canvas: #fdfdfd;');
    expect(css).toContain('.dark,\n[data-theme="dark"] {\n  --live-canvas: #020617;');
    expect(css).toContain(
      '@media (prefers-color-scheme: dark) {\n  :root:not([data-theme]):not(.light) {',
    );
    expect(css).toContain('--live-series-1: #2a78d6;');
    expect(css).toContain('--live-series-5: #d55181;');
    expect(css).toContain('--live-primary: #5a48f9;');
    expect(css).toContain('--live-primary: #7c6fff;');
    expect(css).toContain('--live-platform-linkedin: #0a66c2;');
    expect(css).toContain('--live-text-page-title: 1.75rem;');
    expect(css).toContain('--live-space-4: 1rem;');
    expect(css).toContain('--live-radius-md: 8px;');
    for (const step of LIVE_MOTION_STEPS) {
      expect(css).toContain(`--live-motion-${step}:`);
      expect(css).toContain(`--live-ease-${step}:`);
    }
    expect(css).toContain('@media (prefers-reduced-motion: reduce) {');
    expect(css).toContain('--live-motion-draw: 0ms;');
  });

  it('card CSS puts the host variable first and the Live token as its fallback', () => {
    expect(liveCardColorVariables('light')['--lp-fg']).toBe('var(--color-text-primary, #16162a)');
    expect(liveCardColorVariables('dark')['--lp-bad']).toBe('var(--color-text-danger, #f87171)');
    const css = renderLiveCardTokensCss();
    expect(css).toContain('color-scheme: light dark;');
    expect(css).toContain('--lp-c0: #2a78d6;');
    expect(css).toContain(':root[data-theme="dark"] {');
    expect(css).toContain(':root:not([data-theme="light"]) {');
    expect(css).toContain('--lp-fs-text: 13px;');
    expect(css).toContain('--lp-motion-enter: 0ms;');
  });

  it('the web and the card paint series with the same values, slot for slot', () => {
    for (const theme of LIVE_THEMES) {
      const card = liveCardColorVariables(theme);
      LIVE_SERIES_NAMES.forEach((name, i) => {
        expect(card[`--lp-c${i}`]).toBe(LIVE_COLORS[theme].series[name]);
      });
    }
  });
});
