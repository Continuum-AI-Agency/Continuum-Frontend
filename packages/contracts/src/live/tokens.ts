// The one source of Live's design tokens: colour, type, spacing, radii and motion, light and dark.
// Both surfaces render from it. The web canvas imports `renderLiveWebTokensCss()` output as
// Continuum-Frontend/src/components/live/tokens.generated.css (`--live-*`); the Claude MCP card and
// panel (Continuum-Backend/App/mcp/ui/live-panel) inline `renderLiveCardTokensCss()` (`--lp-*`),
// where the host's own theme variables win and these values are the fallback. The web is the
// richer surface (it reads every group); the card reads the same values at a denser type size.
//
// Colour values mirror Continuum-Frontend/src/app/globals.css (primary, success/destructive/
// warning inks, platforms) and the validated categorical slots. tokens.test.ts checks text
// contrast (WCAG AA) and adjacent-series distance (CIEDE2000, normal and CVD) on every change.

export type LiveTheme = 'light' | 'dark';

export const LIVE_THEMES: readonly LiveTheme[] = ['light', 'dark'];

/** Surfaces, text and hairlines. */
export interface LiveNeutralTokens {
  /** The page behind everything. */
  canvas: string;
  /** A module's card. */
  surface: string;
  /** Popovers and anything floating over a card. */
  raised: string;
  /** Wells, chips, tracks and hover fills. */
  sunken: string;
  ink: string;
  inkMuted: string;
  /** Captions, axis labels, eyebrows: the quietest text that still clears AA. */
  inkFaint: string;
  line: string;
  lineSoft: string;
}

/** A state colour: `fill` paints marks and dots, `ink` paints text. */
export interface LiveToneTokens {
  fill: string;
  ink: string;
}

export interface LivePlatformTokens {
  /** Chip dot, tab underline: identity only, never a figure. */
  base: string;
  /** Chip background. */
  soft: string;
  /** Chip text on `soft`. */
  ink: string;
}

export const LIVE_PLATFORMS = ['meta', 'google', 'tiktok', 'linkedin'] as const;
export type LivePlatform = (typeof LIVE_PLATFORMS)[number];

/** The categorical slots, in the fixed order every renderer paints series with. */
export const LIVE_SERIES_NAMES = ['blue', 'orange', 'aqua', 'yellow', 'magenta'] as const;
export type LiveSeriesName = (typeof LIVE_SERIES_NAMES)[number];

/**
 * The Live top bars and their menus (owner-approved mockup, 2026-12-14). Each value is the
 * mockup's where no neutral/primary token above came within CIEDE2000 3.5 of it (line, ink,
 * muted, faint, accent, accent ink, warn); dark mode is derived from the dark tokens above.
 * `inkFaint` paints section labels and the frozen-tab lock, as the mockup does, and sits below
 * AA on purpose (an owner decision kept as approved).
 */
export interface LiveChromeTokens {
  /** Bar 2, the open tab and the canvas side of the bars. */
  app: string;
  line: string;
  ink: string;
  inkMuted: string;
  inkFaint: string;
  accent: string;
  onAccent: string;
  /** Text and icons on `accentSoft`. */
  accentInk: string;
  accentSoft: string;
  warn: string;
  /** The colour of a floating menu's shadow. */
  shadow: string;
  /**
   * Ejecutar's own (owner-approved mockup, 2026-12-15): the board's columns and table heads
   * (`side`), a neutral chip, and the status and verdict tones (done/worked, failed/worse, in
   * progress, the client's side). The mockup's values; dark derived from the dark tokens above.
   */
  side: string;
  neutralSoft: string;
  good: string;
  goodSoft: string;
  bad: string;
  badSoft: string;
  warnSoft: string;
  teal: string;
  tealSoft: string;
}

export interface LiveColorTokens {
  neutral: LiveNeutralTokens;
  chrome: LiveChromeTokens;
  primary: { base: string; onPrimary: string };
  good: LiveToneTokens;
  bad: LiveToneTokens;
  warn: LiveToneTokens;
  info: LiveToneTokens;
  series: Readonly<Record<LiveSeriesName, string>>;
  platform: Readonly<Record<LivePlatform, LivePlatformTokens>>;
}

export const LIVE_COLORS: Readonly<Record<LiveTheme, LiveColorTokens>> = {
  light: {
    neutral: {
      canvas: '#fdfdfd',
      surface: '#f5f4ff',
      raised: '#ffffff',
      sunken: '#eeecfc',
      ink: '#16162a',
      inkMuted: '#5c5b7a',
      inkFaint: '#6b6a88',
      line: '#e4e2f7',
      lineSoft: '#efedfb',
    },
    chrome: {
      app: '#ffffff',
      line: '#e9e7f0',
      ink: '#18171f',
      inkMuted: '#6f6c7e',
      inkFaint: '#a3a0b3',
      accent: '#6a4fe0',
      onAccent: '#ffffff',
      accentInk: '#4f37c4',
      accentSoft: '#eeecfc',
      warn: '#c27a1a',
      shadow: 'rgba(20, 10, 60, 0.35)',
      side: '#fafafb',
      neutralSoft: '#f1f0f5',
      good: '#1f8a55',
      goodSoft: '#e6f4ec',
      bad: '#c2413a',
      badSoft: '#fbeceb',
      warnSoft: '#fbf1e2',
      teal: '#0f7a83',
      tealSoft: '#e2f3f4',
    },
    primary: { base: '#5a48f9', onPrimary: '#ffffff' },
    good: { fill: '#16a34a', ink: '#15803d' },
    bad: { fill: '#ef4444', ink: '#b91c1c' },
    warn: { fill: '#b45309', ink: '#b45309' },
    info: { fill: '#2a78d6', ink: '#1f5fbf' },
    series: {
      blue: '#2a78d6',
      orange: '#eb6834',
      aqua: '#1baf7a',
      yellow: '#eda100',
      magenta: '#e87ba4',
    },
    platform: {
      meta: { base: '#0866ff', soft: '#e7f0ff', ink: '#0047b3' },
      google: { base: '#f9ab00', soft: '#fef3d6', ink: '#7a4f00' },
      tiktok: { base: '#a020c8', soft: '#f6e6fb', ink: '#7a1499' },
      linkedin: { base: '#0a66c2', soft: '#e8f1fa', ink: '#004182' },
    },
  },
  dark: {
    neutral: {
      canvas: '#020617',
      surface: '#0b1220',
      raised: '#0b1220',
      sunken: '#0f172a',
      ink: '#e5e7eb',
      inkMuted: '#94a3b8',
      inkFaint: '#7c879b',
      line: 'rgba(255, 255, 255, 0.1)',
      lineSoft: 'rgba(255, 255, 255, 0.06)',
    },
    chrome: {
      app: '#020617',
      line: 'rgba(255, 255, 255, 0.1)',
      ink: '#e5e7eb',
      inkMuted: '#94a3b8',
      inkFaint: '#7c879b',
      accent: '#7c6fff',
      onAccent: '#0b1020',
      accentInk: '#aaa1ff',
      accentSoft: 'rgba(124, 111, 255, 0.18)',
      warn: '#fbbf24',
      shadow: 'rgba(0, 0, 0, 0.7)',
      side: '#0b1220',
      neutralSoft: '#111a2b',
      good: '#34d399',
      goodSoft: '#0d2a22',
      bad: '#f87171',
      badSoft: '#2f1416',
      warnSoft: '#2e2410',
      teal: '#2dd4bf',
      tealSoft: '#0b2a2c',
    },
    primary: { base: '#7c6fff', onPrimary: '#0b1020' },
    good: { fill: '#34d399', ink: '#34d399' },
    bad: { fill: '#ef4444', ink: '#f87171' },
    warn: { fill: '#fbbf24', ink: '#fbbf24' },
    info: { fill: '#3987e5', ink: '#7aa7f0' },
    series: {
      blue: '#3987e5',
      orange: '#d95926',
      aqua: '#199e70',
      yellow: '#c98500',
      magenta: '#d55181',
    },
    platform: {
      meta: { base: '#4c8dff', soft: '#0b2a5c', ink: '#9cc2ff' },
      google: { base: '#fbc02d', soft: '#3a2b00', ink: '#ffe08a' },
      tiktok: { base: '#c45be8', soft: '#3a1247', ink: '#e7b3f7' },
      linkedin: { base: '#4d9de0', soft: '#0a2540', ink: '#a8cdf0' },
    },
  },
};

export interface LiveTypeStep {
  size: string;
  lineHeight: string;
  weight: number;
}

export const LIVE_TYPE_STEPS = [
  'pageTitle',
  'sectionTitle',
  'moduleTitle',
  'figure',
  'text',
  'note',
] as const;
export type LiveTypeStepName = (typeof LIVE_TYPE_STEPS)[number];

/** The web reads `web`; Claude's card, a denser frame, reads `card`. Same steps, same weights. */
export const LIVE_TYPE: Readonly<
  Record<LiveTypeStepName, { web: LiveTypeStep; card: LiveTypeStep }>
> = {
  pageTitle: {
    web: { size: '1.75rem', lineHeight: '2.25rem', weight: 650 },
    card: { size: '15px', lineHeight: '1.3', weight: 650 },
  },
  sectionTitle: {
    web: { size: '1.125rem', lineHeight: '1.5rem', weight: 600 },
    card: { size: '13px', lineHeight: '1.35', weight: 650 },
  },
  moduleTitle: {
    web: { size: '0.9375rem', lineHeight: '1.375rem', weight: 600 },
    card: { size: '13px', lineHeight: '1.35', weight: 650 },
  },
  figure: {
    web: { size: '2rem', lineHeight: '1.1', weight: 700 },
    card: { size: '16px', lineHeight: '1.2', weight: 700 },
  },
  text: {
    web: { size: '0.875rem', lineHeight: '1.45', weight: 400 },
    card: { size: '13px', lineHeight: '1.45', weight: 400 },
  },
  note: {
    web: { size: '0.75rem', lineHeight: '1.1rem', weight: 400 },
    card: { size: '12px', lineHeight: '1.4', weight: 400 },
  },
};

/** One spacing ladder for both surfaces (a 4px step). */
export const LIVE_SPACE = {
  '0': '0',
  '1': '0.25rem',
  '2': '0.5rem',
  '3': '0.75rem',
  '4': '1rem',
  '5': '1.25rem',
  '6': '1.5rem',
  '8': '2rem',
  '10': '2.5rem',
  '12': '3rem',
} as const;

export const LIVE_RADIUS = {
  sm: '4px',
  md: '8px',
  lg: '12px',
  pill: '999px',
} as const;

export interface LiveMotionStep {
  duration: string;
  easing: string;
}

export const LIVE_MOTION_STEPS = ['enter', 'glide', 'emphasis', 'draw'] as const;
export type LiveMotionStepName = (typeof LIVE_MOTION_STEPS)[number];

/** enter: something appears. glide: something moves or resizes. emphasis: a changed value
 * calls for a look. draw: a line or bar grows into its data. */
export const LIVE_MOTION: Readonly<Record<LiveMotionStepName, LiveMotionStep>> = {
  enter: { duration: '220ms', easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
  glide: { duration: '320ms', easing: 'cubic-bezier(0.4, 0, 0.2, 1)' },
  emphasis: { duration: '480ms', easing: 'cubic-bezier(0.3, 1.3, 0.5, 1)' },
  draw: { duration: '900ms', easing: 'cubic-bezier(0.65, 0, 0.35, 1)' },
};

/** Under `prefers-reduced-motion: reduce` nothing travels: entries cut, nothing draws. */
export const LIVE_MOTION_REDUCED: Readonly<Record<LiveMotionStepName, LiveMotionStep>> = {
  enter: { duration: '0ms', easing: 'linear' },
  glide: { duration: '0ms', easing: 'linear' },
  emphasis: { duration: '0ms', easing: 'linear' },
  draw: { duration: '0ms', easing: 'linear' },
};

export type LiveCssVariables = Readonly<Record<string, string>>;

function kebab(name: string): string {
  return name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
}

function liveColorVariables(colors: LiveColorTokens): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const [key, value] of Object.entries(colors.neutral)) vars[`--live-${kebab(key)}`] = value;
  for (const [key, value] of Object.entries(colors.chrome))
    vars[`--live-chrome-${kebab(key)}`] = value;
  vars['--live-primary'] = colors.primary.base;
  vars['--live-on-primary'] = colors.primary.onPrimary;
  for (const tone of ['good', 'bad', 'warn', 'info'] as const) {
    vars[`--live-${tone}`] = colors[tone].fill;
    vars[`--live-${tone}-ink`] = colors[tone].ink;
  }
  LIVE_SERIES_NAMES.forEach((name, index) => {
    vars[`--live-series-${index + 1}`] = colors.series[name];
  });
  for (const platform of LIVE_PLATFORMS) {
    const p = colors.platform[platform];
    vars[`--live-platform-${platform}`] = p.base;
    vars[`--live-platform-${platform}-soft`] = p.soft;
    vars[`--live-platform-${platform}-ink`] = p.ink;
  }
  return vars;
}

function liveMotionVariables(
  prefix: string,
  motion: Readonly<Record<LiveMotionStepName, LiveMotionStep>>,
): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const step of LIVE_MOTION_STEPS) {
    vars[`--${prefix}-motion-${step}`] = motion[step].duration;
    vars[`--${prefix}-ease-${step}`] = motion[step].easing;
  }
  return vars;
}

/** The theme-independent web variables: type, spacing, radii, motion. */
export function liveWebScaleVariables(): LiveCssVariables {
  const vars: Record<string, string> = {};
  for (const step of LIVE_TYPE_STEPS) {
    const { size, lineHeight, weight } = LIVE_TYPE[step].web;
    vars[`--live-text-${kebab(step)}`] = size;
    vars[`--live-text-${kebab(step)}-leading`] = lineHeight;
    vars[`--live-text-${kebab(step)}-weight`] = String(weight);
  }
  for (const [key, value] of Object.entries(LIVE_SPACE)) vars[`--live-space-${key}`] = value;
  for (const [key, value] of Object.entries(LIVE_RADIUS)) vars[`--live-radius-${key}`] = value;
  return { ...vars, ...liveMotionVariables('live', LIVE_MOTION) };
}

/** The web canvas's colour variables for one theme (`--live-*`). */
export function liveWebColorVariables(theme: LiveTheme): LiveCssVariables {
  return liveColorVariables(LIVE_COLORS[theme]);
}

/** The Claude card's colour variables for one theme (`--lp-*`): the host's theme variable first
 * (MCP Apps style variables), the Live token as its fallback. Series are Live's own, never the
 * host's. */
export function liveCardColorVariables(theme: LiveTheme): LiveCssVariables {
  const c = LIVE_COLORS[theme];
  const host = (name: string, value: string) => `var(--${name}, ${value})`;
  const vars: Record<string, string> = {
    '--lp-bg': host('color-background-primary', c.neutral.canvas),
    '--lp-bg2': host('color-background-secondary', c.neutral.sunken),
    '--lp-fg': host('color-text-primary', c.neutral.ink),
    '--lp-fg2': host('color-text-secondary', c.neutral.inkMuted),
    '--lp-fg3': host('color-text-tertiary', c.neutral.inkFaint),
    '--lp-line': host('color-border-primary', c.neutral.line),
    '--lp-line2': host('color-border-secondary', c.neutral.lineSoft),
    '--lp-good': host('color-text-success', c.good.ink),
    '--lp-bad': host('color-text-danger', c.bad.ink),
    '--lp-warn': host('color-text-warning', c.warn.ink),
    '--lp-info': host('color-text-info', c.info.ink),
    '--lp-ring': host('color-ring-primary', c.primary.base),
    '--lp-primary': c.primary.base,
  };
  LIVE_SERIES_NAMES.forEach((name, index) => {
    vars[`--lp-c${index}`] = c.series[name];
  });
  return vars;
}

/** The Claude card's theme-independent variables: the card type steps, radii, motion. */
export function liveCardScaleVariables(): LiveCssVariables {
  const vars: Record<string, string> = {};
  for (const step of LIVE_TYPE_STEPS) {
    vars[`--lp-fs-${kebab(step)}`] = LIVE_TYPE[step].card.size;
  }
  vars['--lp-radius'] = `var(--border-radius-md, ${LIVE_RADIUS.md})`;
  vars['--lp-radius-sm'] = LIVE_RADIUS.sm;
  return { ...vars, ...liveMotionVariables('lp', LIVE_MOTION) };
}

/** One rule: `selector { --a: 1; --b: 2; }`, one declaration per line. */
export function renderLiveCssBlock(selector: string, vars: LiveCssVariables, indent = ''): string {
  const lines = Object.entries(vars).map(([name, value]) => `${indent}  ${name}: ${value};`);
  return `${indent}${selector} {\n${lines.join('\n')}\n${indent}}`;
}

export interface LiveThemeCssOptions {
  /** Where the light values (and the scale) live. */
  root: string;
  /** Selectors an explicit dark theme sets. */
  dark: readonly string[];
  /** Under `prefers-color-scheme: dark`, the selector that has no explicit theme. */
  systemDark: string;
  /** Under `prefers-reduced-motion: reduce`, where the reduced motion values go. */
  reducedMotion: string;
  light: LiveCssVariables;
  darkVars: LiveCssVariables;
  scale: LiveCssVariables;
  reducedMotionVars: LiveCssVariables;
}

/** A theme as CSS: light + scale on the root, dark for each explicit selector and for the system
 * preference, reduced motion under its media query. */
export function renderLiveThemeCss(options: LiveThemeCssOptions): string {
  return [
    renderLiveCssBlock(options.root, { ...options.light, ...options.scale }),
    renderLiveCssBlock(options.dark.join(',\n'), options.darkVars),
    `@media (prefers-color-scheme: dark) {\n${renderLiveCssBlock(options.systemDark, options.darkVars, '  ')}\n}`,
    `@media (prefers-reduced-motion: reduce) {\n${renderLiveCssBlock(options.reducedMotion, options.reducedMotionVars, '  ')}\n}`,
  ].join('\n');
}

export const LIVE_WEB_TOKENS_HEADER =
  '/* GENERATED from packages/contracts/src/live/tokens.ts — do not edit. Regenerate with\n' +
  ' * UPDATE_LIVE_TOKENS=1 bun test src/components/live/tokens.generated.test.ts (Continuum-Frontend). */';

/** The web canvas's token stylesheet (tokens.generated.css). The app sets `.dark` and
 * `data-theme="dark"` together; either is enough, and without either the system preference
 * decides, as globals.css does. */
export function renderLiveWebTokensCss(): string {
  return `${LIVE_WEB_TOKENS_HEADER}\n${renderLiveThemeCss({
    root: ':root',
    dark: ['.dark', '[data-theme="dark"]'],
    systemDark: ':root:not([data-theme]):not(.light)',
    reducedMotion: ':root',
    light: liveWebColorVariables('light'),
    darkVars: liveWebColorVariables('dark'),
    scale: liveWebScaleVariables(),
    reducedMotionVars: liveMotionVariables('live', LIVE_MOTION_REDUCED),
  })}\n`;
}

/** The Claude card/panel's token rules (the head of its inline <style>). The host sets
 * `data-theme` on the frame's root; without it the system preference decides. */
export function renderLiveCardTokensCss(): string {
  return renderLiveThemeCss({
    root: ':root',
    dark: [':root[data-theme="dark"]'],
    systemDark: ':root:not([data-theme="light"])',
    reducedMotion: ':root',
    light: { 'color-scheme': 'light dark', ...liveCardColorVariables('light') },
    darkVars: liveCardColorVariables('dark'),
    scale: liveCardScaleVariables(),
    reducedMotionVars: liveMotionVariables('lp', LIVE_MOTION_REDUCED),
  });
}
