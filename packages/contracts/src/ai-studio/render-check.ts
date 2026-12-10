import { apiRenderFitReportSchema } from './api-render-fit';
import { type ApiRenderJudge, apiRenderJudgeSchema } from './api-render-judge';

/**
 * What measured a finished frame, in the words Slack and the UI both say.
 *
 * `unknown` is the judge failing to RUN and `unchecked` is a template with nothing to place —
 * neither is a pass, and only a pass may reach a client's room. A text the Live kit laid out
 * exactly and found not to fit is a `fail` before any judge: that answer is arithmetic, not an
 * estimate, so no opinion about the pixels can overrule it.
 */
export type RenderCheck = 'pass' | 'fail' | 'unknown' | 'pending' | 'unchecked';

export const RENDER_CHECK_WORDS = {
  placementPassed: 'Checked: placement passed',
  judgePassed: 'Checked: the judge passed',
  judgeFlagged: 'Checked: the judge flagged',
  judgeCouldNotRun: 'Not checked: the judge could not run',
  textDoesNotFit: 'Checked: text does not fit —',
  pending: 'Waiting on the judge',
  unchecked: 'Not checked: no media placement to measure',
  fontsSubstituted: 'Fonts substituted:',
  fontsMaybeSubstituted: 'Fonts may be substituted:',
  someFontsMaybeSubstituted: 'Some fonts may be substituted',
} as const;

/**
 * The job warnings that mean a worker may have drawn a face other than the designed one. Only an
 * accepted `TEMPLATE_FONT_MISSING` is a face known to be missing; the others say the faces could
 * not be prepared, verified or installed, so a substitution is possible, not certain.
 */
const SUBSTITUTED_CODE = 'TEMPLATE_FONT_MISSING';
export const FONT_SUBSTITUTION_WARNING_CODES: ReadonlySet<string> = new Set([
  SUBSTITUTED_CODE,
  'render_fonts_unprepared',
  'render_fonts_unverifiable',
  'render_fleet_fonts_unverified',
  'render_fonts_not_installed',
]);

/**
 * The warning codes lenient rendering writes: what it changed, filled or skipped to render a row
 * rather than refuse it. Open strings on the wire — a code this build does not know still shows,
 * by its message — so these are names to write, never an enum to parse.
 */
export const RENDER_WARNING_CODE = {
  variableIgnored: 'VARIABLE_IGNORED',
  variableDefaulted: 'VARIABLE_DEFAULTED',
  variableEmpty: 'VARIABLE_EMPTY',
  templateChangedSinceSaved: 'TEMPLATE_CHANGED_SINCE_SAVED',
  colorNormalized: 'COLOR_NORMALIZED',
  colorDefaulted: 'COLOR_DEFAULTED',
  colorAlphaDropped: 'COLOR_ALPHA_DROPPED',
  textFitUnchecked: 'TEXT_FIT_UNCHECKED',
  templateFontMissing: SUBSTITUTED_CODE,
} as const;

/**
 * The job warnings a person reviews before a render reaches a client's room: content the render
 * filled, dropped or read from a changed template, and any face that was or may have been
 * substituted. A normalised colour is the same colour, so it is not among them.
 */
export const CLIENT_ROOM_REVIEW_WARNING_CODES: ReadonlySet<string> = new Set([
  RENDER_WARNING_CODE.variableDefaulted,
  RENDER_WARNING_CODE.variableEmpty,
  RENDER_WARNING_CODE.variableIgnored,
  RENDER_WARNING_CODE.templateChangedSinceSaved,
  RENDER_WARNING_CODE.colorDefaulted,
  RENDER_WARNING_CODE.colorAlphaDropped,
  ...FONT_SUBSTITUTION_WARNING_CODES,
]);

/**
 * Whether a refusal's blocking codes are ones the person may consent past: at least one, and every
 * one a missing template face (`acceptMissingFonts`). Any other block is a refusal nobody waives.
 */
export const isConsentableFontRefusal = (blockCodes: readonly string[]): boolean =>
  blockCodes.length > 0 && blockCodes.every((code) => code === SUBSTITUTED_CODE);

/** How a font warning ends: the families it is about, read back by `fontSubstitutions`. */
export const fontFamiliesClause = (families: readonly string[]): string =>
  `Fonts: ${families.length ? families.join(', ') : 'unknown'}.`;

/**
 * The faces a job's warnings say were substituted (`substituted`) or may have been (`possible`),
 * each deduplicated, a face never in both. `unnamed`: some warning named no face — one written
 * before families were recorded, or one whose families could not be read.
 */
export function fontSubstitutions(warnings: unknown): {
  substituted: string[];
  possible: string[];
  unnamed: boolean;
} {
  const substituted = new Set<string>();
  const possible = new Set<string>();
  let unnamed = false;
  for (const warning of Array.isArray(warnings) ? warnings : []) {
    const { code, message } = (warning ?? {}) as { code?: unknown; message?: unknown };
    if (typeof code !== 'string' || !FONT_SUBSTITUTION_WARNING_CODES.has(code)) continue;
    const text = typeof message === 'string' ? message : '';
    const families = (
      code === SUBSTITUTED_CODE
        ? [/^(.+?) is required by the template/.exec(text)?.[1]]
        : (/(?:^|\s)Fonts: (.+)\.$/.exec(text)?.[1]?.split(', ') ?? [])
    )
      .map((family) => family?.trim() ?? '')
      .filter((family) => family && family !== 'unknown');
    if (!families.length) unnamed = true;
    for (const family of families) (code === SUBSTITUTED_CODE ? substituted : possible).add(family);
  }
  for (const family of substituted) possible.delete(family);
  return { substituted: [...substituted], possible: [...possible], unnamed };
}

/** What the check line says about the job's faces, or null when nothing may be substituted. */
export function fontSubstitutionWords(warnings: unknown): string | null {
  const { substituted, possible, unnamed } = fontSubstitutions(warnings);
  const parts = [
    ...(substituted.length
      ? [`${RENDER_CHECK_WORDS.fontsSubstituted} ${substituted.join(', ')}`]
      : []),
    ...(possible.length
      ? [`${RENDER_CHECK_WORDS.fontsMaybeSubstituted} ${possible.join(', ')}`]
      : unnamed
        ? [RENDER_CHECK_WORDS.someFontsMaybeSubstituted]
        : []),
  ];
  return parts.length ? parts.join(' · ') : null;
}

function read(row: { fit: unknown; judge: unknown }): {
  check: RenderCheck;
  judge: ApiRenderJudge | null;
  misfits: string[];
} {
  const fit = apiRenderFitReportSchema
    .nullable()
    .catch(null)
    .parse(row.fit ?? null);
  const misfits = (fit?.slots ?? [])
    .filter((slot) => slot.subject === 'text' && slot.state === 'clipped')
    .map((slot) => slot.key);
  if (misfits.length) return { check: 'fail', judge: null, misfits };
  const judge = apiRenderJudgeSchema
    .nullable()
    .catch(null)
    .parse(row.judge ?? null);
  if (judge) return { check: judge.state, judge, misfits };
  if (!fit) return { check: 'unchecked', judge: null, misfits };
  return { check: fit.escalate ? 'pending' : 'pass', judge: null, misfits };
}

export const renderCheckOf = (row: { fit: unknown; judge: unknown }): RenderCheck =>
  read(row).check;

/**
 * The check, and — when the job's warnings say a face was or may have been substituted — which.
 * That replaces "placement passed": a placement pass says nothing about the typography.
 */
export function renderCheckWords(row: {
  fit: unknown;
  judge: unknown;
  warnings?: unknown;
}): string {
  const words = checkWords(row);
  const fonts = fontSubstitutionWords(row.warnings);
  if (!fonts) return words;
  return words === RENDER_CHECK_WORDS.placementPassed ? fonts : `${words} · ${fonts}`;
}

function checkWords(row: { fit: unknown; judge: unknown }): string {
  const { check, judge, misfits } = read(row);
  if (misfits.length) return `${RENDER_CHECK_WORDS.textDoesNotFit} ${misfits.join(', ')}`;
  if (!judge) {
    if (check === 'pass') return RENDER_CHECK_WORDS.placementPassed;
    return check === 'pending' ? RENDER_CHECK_WORDS.pending : RENDER_CHECK_WORDS.unchecked;
  }
  // The formats that decided the top-level state — every one on a pass, the offenders otherwise.
  const named = (judge.frames ?? [])
    .filter((frame) => frame.state === judge.state)
    .map((frame) => frame.ratio ?? frame.fileName)
    .join(' · ');
  if (judge.state === 'pass') return `${RENDER_CHECK_WORDS.judgePassed} ${named || 'this frame'}`;
  if (judge.state === 'fail') return `${RENDER_CHECK_WORDS.judgeFlagged} ${named || 'this frame'}`;
  return named
    ? `${RENDER_CHECK_WORDS.judgeCouldNotRun} on ${named}`
    : RENDER_CHECK_WORDS.judgeCouldNotRun;
}
