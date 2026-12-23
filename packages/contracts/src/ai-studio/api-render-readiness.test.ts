import { describe, expect, test } from 'bun:test';
import type { ApiRenderFitUnknownReason } from './api-render-fit';
import {
  type ApiRenderReadinessFinding,
  leavesCheckIncomplete,
  leavesCheckIncompleteV2,
  READINESS_CODE,
  readinessFindings,
  readinessOf,
  renderWarningSeverity,
} from './api-render-readiness';

const slot = (state: 'ok' | 'clipped' | 'unknown', unknownReason?: ApiRenderFitUnknownReason) => ({
  key: 'hero',
  state,
  unknownReason: unknownReason ?? null,
  why: `${state} ${unknownReason ?? ''}`.trim(),
});
const row = (...slots: ReturnType<typeof slot>[]) =>
  readinessFindings({ fit: { slots } as never, guardrails: [] });

describe('which findings leave a check incomplete', () => {
  test('a slot nobody chose an asset for is no finding at all: the design renders as authored', () => {
    expect(row(slot('unknown', 'unpinned'))).toEqual([]);
  });

  test('a rig or an unlaid text is checked after render, and never makes the batch incomplete', () => {
    const findings = [...row(slot('unknown', 'rigged')), ...row(slot('unknown', 'unlaid'))];
    expect(findings.map((finding) => finding.code)).toEqual([
      READINESS_CODE.checkedAfterRender,
      READINESS_CODE.checkedAfterRender,
    ]);
    expect(findings.some(leavesCheckIncomplete)).toBe(false);
    expect(readinessOf([findings])).toMatchObject({ state: 'READY', unknownRows: 0, readyRows: 1 });
  });

  test('a slot a re-parse would make measurable leaves the row incomplete', () => {
    for (const reason of ['unplaced', 'unsized'] as const) {
      const [finding] = row(slot('unknown', reason));
      expect(finding).toMatchObject({ code: READINESS_CODE.fitUnknown, variableKey: 'hero' });
      expect(readinessOf([[finding!], []])).toMatchObject({
        state: 'INCOMPLETE',
        totalRows: 2,
        readyRows: 1,
        unknownRows: 1,
      });
    }
  });

  test('a brand palette that cannot be checked leaves the row incomplete; clipping only warns', () => {
    const palette = readinessFindings({
      fit: null,
      guardrails: [
        {
          code: 'BRAND_PALETTE_UNKNOWN',
          severity: 'unknown',
          message: 'no palette',
          variableKey: 'bg',
        },
      ],
    });
    expect(palette.some(leavesCheckIncomplete)).toBe(true);
    const clipped = row(slot('clipped'));
    expect(clipped).toMatchObject([{ code: READINESS_CODE.assetClipped, severity: 'warn' }]);
    expect(readinessOf([clipped])).toMatchObject({ state: 'READY' });
  });

  test('each finding names its row', () => {
    const readiness = readinessOf([[], row(slot('unknown', 'unplaced'))]);
    expect(readiness.findings.map((finding) => finding.rowIndexes)).toEqual([[1]]);
  });
});

const finding = (
  code: string,
  severity: ApiRenderReadinessFinding['severity'],
  variableKey?: string,
): ApiRenderReadinessFinding => ({
  code,
  severity,
  message: `${code} message`,
  ...(variableKey ? { variableKey } : {}),
});
// Ready, unmeasured slot, off-palette block, missing face, rig + clip, no palette.
const BATCH = [
  [],
  [finding(READINESS_CODE.fitUnknown, 'unknown', 'hero')],
  [finding('BRAND_COLOR_OUTSIDE_PALETTE', 'block', 'bg')],
  [finding('TEMPLATE_FONT_MISSING', 'block')],
  [
    finding(READINESS_CODE.checkedAfterRender, 'unknown'),
    finding(READINESS_CODE.assetClipped, 'warn', 'logo'),
  ],
  [finding('BRAND_PALETTE_UNKNOWN', 'unknown', 'bg')],
];

describe('render-advisories-v2 readiness', () => {
  test('without v2 the readiness is exactly what it was', () => {
    // Pinned from the implementation before v2 existed: no row is ever blocked.
    const before =
      '{"state":"INCOMPLETE","totalRows":6,"readyRows":4,"blockedRows":0,"unknownRows":2,"findings":[' +
      '{"code":"ASSET_FIT_UNKNOWN","severity":"unknown","message":"ASSET_FIT_UNKNOWN message","variableKey":"hero","rowIndexes":[1]},' +
      '{"code":"BRAND_COLOR_OUTSIDE_PALETTE","severity":"block","message":"BRAND_COLOR_OUTSIDE_PALETTE message","variableKey":"bg","rowIndexes":[2]},' +
      '{"code":"TEMPLATE_FONT_MISSING","severity":"block","message":"TEMPLATE_FONT_MISSING message","rowIndexes":[3]},' +
      '{"code":"FIT_CHECKED_AFTER_RENDER","severity":"unknown","message":"FIT_CHECKED_AFTER_RENDER message","rowIndexes":[4]},' +
      '{"code":"ASSET_CLIPPED","severity":"warn","message":"ASSET_CLIPPED message","variableKey":"logo","rowIndexes":[4]},' +
      '{"code":"BRAND_PALETTE_UNKNOWN","severity":"unknown","message":"BRAND_PALETTE_UNKNOWN message","variableKey":"bg","rowIndexes":[5]}]}';
    expect(JSON.stringify(readinessOf(BATCH))).toBe(before);
    expect(JSON.stringify(readinessOf(BATCH, { v2: false }))).toBe(before);
    expect(JSON.stringify(readinessOf(BATCH, {}))).toBe(before);
  });

  test('a block nobody may consent past blocks its row; a missing face and an unmeasured slot do not', () => {
    const readiness = readinessOf(BATCH, { v2: true });
    expect(readiness).toMatchObject({
      state: 'BLOCKED',
      totalRows: 6,
      readyRows: 4,
      blockedRows: 1,
      unknownRows: 1,
    });
    expect(readiness.findings).toEqual(readinessOf(BATCH).findings);
  });

  test('a blocked row is never also unknown, and a missing face beside another block still blocks', () => {
    const rows = [
      [
        finding('BRAND_COLOR_OUTSIDE_PALETTE', 'block'),
        finding('BRAND_PALETTE_UNKNOWN', 'unknown'),
      ],
      [finding('TEMPLATE_FONT_MISSING', 'block'), finding('BRAND_COLOR_OUTSIDE_PALETTE', 'block')],
      [finding(READINESS_CODE.rowNotChecked, 'unknown')],
    ];
    expect(readinessOf(rows, { v2: true })).toMatchObject({
      state: 'BLOCKED',
      readyRows: 0,
      blockedRows: 2,
      unknownRows: 1,
    });
  });

  test('with nothing blocked, an unmeasured slot alone leaves the batch ready', () => {
    const unmeasured = finding(READINESS_CODE.fitUnknown, 'unknown');
    const rows = [[unmeasured], []];
    expect(readinessOf(rows)).toMatchObject({ state: 'INCOMPLETE', unknownRows: 1 });
    expect(readinessOf(rows, { v2: true })).toMatchObject({ state: 'READY', readyRows: 2 });
    expect(leavesCheckIncomplete(unmeasured)).toBe(true);
    expect(leavesCheckIncompleteV2(unmeasured)).toBe(false);
    expect(leavesCheckIncompleteV2(finding(READINESS_CODE.rowNotChecked, 'unknown'))).toBe(true);
  });
});

describe('how loudly a warning speaks', () => {
  test.each([
    'ASSET_FIT_UNKNOWN',
    'FONT_INVENTORY_UNKNOWN',
    'BRAND_PALETTE_UNKNOWN',
    'FIT_CHECKED_AFTER_RENDER',
    'TEXT_FIT_UNCHECKED',
  ])('%p is not checked: info', (code) => {
    expect(renderWarningSeverity(code)).toBe('info');
  });

  test.each([
    'TEMPLATE_CHANGED_SINCE_SAVED',
    'VARIABLE_IGNORED',
    'VARIABLE_DEFAULTED',
    'VARIABLE_EMPTY',
    'COLOR_NORMALIZED',
    'COLOR_DEFAULTED',
    'COLOR_ALPHA_DROPPED',
    'TEMPLATE_FONT_MISSING',
    'render_fonts_unprepared',
    'render_fonts_unverifiable',
    'render_fleet_fonts_unverified',
    'render_fonts_not_installed',
    'render_dispatch_unconfirmed',
    'ASSET_CLIPPED',
    'SOMETHING_NEW',
    '',
  ])('%p is a warn', (code) => {
    expect(renderWarningSeverity(code)).toBe('warn');
  });
});
