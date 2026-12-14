import { describe, expect, test } from 'bun:test';
import {
  CLIENT_ROOM_REVIEW_WARNING_CODES,
  FONT_SUBSTITUTION_WARNING_CODES,
  fontFamiliesClause,
  fontSubstitutions,
  fontSubstitutionWords,
  isConsentableFontRefusal,
  RENDER_WARNING_CODE,
  renderCheckOf,
  renderCheckWords,
} from './render-check';

const MEASURED = { comp: null, slots: [], escalate: false, why: 'every slot fits' };
const ESCALATED = { comp: null, slots: [], escalate: true, why: 'rigged slot' };

const frame = (ratio: string, state: 'pass' | 'fail' | 'unknown') => ({
  outputId: `id-${ratio}`,
  fileName: `Hero_${ratio.replace(':', '_')}_abc.jpg`,
  ratio,
  state,
});

describe('what counts as checked', () => {
  test('judge verdict first, then the placement check, and nothing measured is unchecked', () => {
    expect(renderCheckOf({ fit: null, judge: { state: 'pass' } })).toBe('pass');
    expect(renderCheckOf({ fit: MEASURED, judge: null })).toBe('pass');
    expect(renderCheckOf({ fit: ESCALATED, judge: null })).toBe('pending');
    expect(renderCheckOf({ fit: null, judge: null })).toBe('unchecked');
  });
});

describe('the words Slack and the UI both say', () => {
  test('a pass names the check that passed it', () => {
    expect(renderCheckWords({ fit: MEASURED, judge: null })).toBe('Checked: placement passed');
    expect(renderCheckWords({ fit: ESCALATED, judge: { state: 'pass' } })).toBe(
      'Checked: the judge passed this frame',
    );
  });

  test('with frames, the formats are named', () => {
    const judge = {
      state: 'fail',
      frames: [frame('16:9', 'pass'), frame('1:1', 'pass'), frame('9:16', 'fail')],
    };
    expect(renderCheckWords({ fit: ESCALATED, judge })).toBe('Checked: the judge flagged 9:16');
    expect(
      renderCheckWords({
        fit: ESCALATED,
        judge: { state: 'pass', frames: [frame('16:9', 'pass'), frame('9:16', 'pass')] },
      }),
    ).toBe('Checked: the judge passed 16:9 · 9:16');
    expect(
      renderCheckWords({
        fit: ESCALATED,
        judge: { state: 'unknown', frames: [frame('16:9', 'pass'), frame('1:1', 'unknown')] },
      }),
    ).toBe('Not checked: the judge could not run on 1:1');
  });

  test('the states nothing has passed', () => {
    expect(renderCheckWords({ fit: ESCALATED, judge: null })).toBe('Waiting on the judge');
    expect(renderCheckWords({ fit: null, judge: null })).toBe(
      'Not checked: no media placement to measure',
    );
    expect(renderCheckWords({ fit: ESCALATED, judge: { state: 'unknown' } })).toBe(
      'Not checked: the judge could not run',
    );
  });
});

describe('a text the Live kit found not to fit', () => {
  const misfit = {
    comp: null,
    slots: [
      {
        key: 'cargo_empresa',
        state: 'clipped',
        subject: 'text',
        why: 'runs 38 px past Panel',
      },
    ],
    escalate: false,
    why: '1 text does not fit (cargo_empresa)',
  };

  test('is a fail before any judge, and a judge pass cannot overrule it', () => {
    expect(renderCheckOf({ fit: misfit, judge: null })).toBe('fail');
    expect(renderCheckOf({ fit: misfit, judge: { state: 'pass' } })).toBe('fail');
    expect(renderCheckWords({ fit: misfit, judge: null })).toBe(
      'Checked: text does not fit — cargo_empresa',
    );
  });

  test('a predicted media clip is still an estimate, never a fail on its own', () => {
    const media = { ...misfit, slots: [{ ...misfit.slots[0], subject: 'media' }] };
    expect(renderCheckOf({ fit: media, judge: null })).toBe('pass');
  });
});

describe('a face the worker substituted, or may have', () => {
  const accepted = {
    code: 'TEMPLATE_FONT_MISSING',
    message:
      'B Face is required by the template but is not in the brand font inventory. Font substitution was explicitly accepted for this render.',
  };
  const unprepared = {
    code: 'render_fonts_unprepared',
    message: `The fonts for this render could not be prepared. ${fontFamiliesClause(['A Face', 'B Face'])}`,
  };

  test('an accepted missing face is substituted; an unprepared one only may be', () => {
    expect(renderCheckWords({ fit: MEASURED, judge: null, warnings: [accepted] })).toBe(
      'Fonts substituted: B Face',
    );
    expect(renderCheckWords({ fit: MEASURED, judge: null, warnings: [unprepared] })).toBe(
      'Fonts may be substituted: A Face, B Face',
    );
    // A face is said once, under the stronger word.
    expect(renderCheckWords({ fit: MEASURED, judge: null, warnings: [accepted, unprepared] })).toBe(
      'Fonts substituted: B Face · Fonts may be substituted: A Face',
    );
  });

  test('rides beside any other check, which it never hides', () => {
    expect(renderCheckWords({ fit: ESCALATED, judge: null, warnings: [accepted] })).toBe(
      'Waiting on the judge · Fonts substituted: B Face',
    );
    expect(
      renderCheckWords({ fit: ESCALATED, judge: { state: 'fail' }, warnings: [unprepared] }),
    ).toBe('Checked: the judge flagged this frame · Fonts may be substituted: A Face, B Face');
  });

  test('a warning that names no face never says "unknown"; other warnings say nothing', () => {
    const legacy = {
      code: 'render_fleet_fonts_unverified',
      message: 'No worker was online to verify typography. Review the rendered typefaces.',
    };
    const unnamed = { code: 'render_fonts_unprepared', message: `x. ${fontFamiliesClause([])}` };
    for (const warning of [legacy, unnamed])
      expect(renderCheckWords({ fit: MEASURED, judge: null, warnings: [warning] })).toBe(
        'Some fonts may be substituted',
      );
    expect(fontSubstitutions([legacy])).toEqual({ substituted: [], possible: [], unnamed: true });
    expect(
      fontSubstitutionWords([{ code: 'BRAND_COLOR_OUTSIDE_PALETTE', message: 'x' }]),
    ).toBeNull();
    expect(fontSubstitutionWords(undefined)).toBeNull();
    expect(renderCheckWords({ fit: MEASURED, judge: null, warnings: [] })).toBe(
      'Checked: placement passed',
    );
  });
});

describe('what a person reviews before a client room', () => {
  test('the lenient content codes and every font code, never a normalised colour', () => {
    expect([...CLIENT_ROOM_REVIEW_WARNING_CODES].sort()).toEqual(
      [
        'VARIABLE_DEFAULTED',
        'VARIABLE_EMPTY',
        'VARIABLE_IGNORED',
        'TEMPLATE_CHANGED_SINCE_SAVED',
        'COLOR_DEFAULTED',
        'COLOR_ALPHA_DROPPED',
        ...FONT_SUBSTITUTION_WARNING_CODES,
      ].sort(),
    );
    expect(CLIENT_ROOM_REVIEW_WARNING_CODES.has(RENDER_WARNING_CODE.colorNormalized)).toBe(false);
    expect(CLIENT_ROOM_REVIEW_WARNING_CODES.has(RENDER_WARNING_CODE.textFitUnchecked)).toBe(false);
  });
});

describe('a refusal someone may consent past', () => {
  test.each([
    [['TEMPLATE_FONT_MISSING'], true],
    [['TEMPLATE_FONT_MISSING', 'TEMPLATE_FONT_MISSING'], true],
    [[], false],
    [['BRAND_COLOR_OUTSIDE_PALETTE'], false],
    [['TEMPLATE_FONT_MISSING', 'BRAND_COLOR_OUTSIDE_PALETTE'], false],
  ] as const)('%p is %p', (codes, consentable) => {
    expect(isConsentableFontRefusal(codes)).toBe(consentable);
  });
});
