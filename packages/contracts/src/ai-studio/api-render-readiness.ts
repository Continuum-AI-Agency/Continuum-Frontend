import { type ApiRenderFitReport, REPAIRABLE_FIT_REASONS } from './api-render-fit';
import type { ApiRenderBatchReadiness, ApiRenderPreflightResponse } from './api-renders';
import { isConsentableFontRefusal, RENDER_WARNING_CODE } from './render-check';

/** The readiness codes Forge emits beside the guardrails' own. `code` is a free string on the wire. */
export const READINESS_CODE = {
  assetClipped: 'ASSET_CLIPPED',
  /**
   * A slot with no measured placement or size: a re-parse of the template makes it checkable.
   * Under render-advisories-v2 it is said, as not checked, but no longer holds its row back.
   */
  fitUnknown: 'ASSET_FIT_UNKNOWN',
  /** Placed by a rig, or text with no live layout: only the finished frame answers it, and does. */
  checkedAfterRender: 'FIT_CHECKED_AFTER_RENDER',
  /** render-advisories-v2 only: a row the batch preflight could not check at all (`not_checked`). */
  rowNotChecked: 'ROW_NOT_CHECKED',
} as const;

export type ApiRenderReadinessFinding = Omit<
  ApiRenderBatchReadiness['findings'][number],
  'rowIndexes'
>;

/**
 * What one row's preflight could not settle, and how. A slot nobody chose an asset for is not a
 * finding: the authored picture renders. A rig-placed slot or a text the Live kit cannot lay out is
 * judged on the finished frame — said, but not "incomplete", because nothing anyone does before the
 * render can answer it. Only what someone could make checkable leaves the check incomplete, and
 * under render-advisories-v2 an unmeasured slot no longer does (see `readinessOf`).
 */
export function readinessFindings(preflight: {
  guardrails?: ApiRenderPreflightResponse['guardrails'];
  fit: Pick<ApiRenderFitReport, 'slots'> | null | undefined;
}): ApiRenderReadinessFinding[] {
  const findings: ApiRenderReadinessFinding[] = [...(preflight.guardrails ?? [])];
  for (const slot of preflight.fit?.slots ?? []) {
    if (slot.state === 'ok' || slot.unknownReason === 'unpinned') continue;
    findings.push({
      code:
        slot.state === 'clipped'
          ? READINESS_CODE.assetClipped
          : slot.unknownReason && REPAIRABLE_FIT_REASONS.includes(slot.unknownReason)
            ? READINESS_CODE.fitUnknown
            : READINESS_CODE.checkedAfterRender,
      severity: slot.state === 'clipped' ? 'warn' : 'unknown',
      message: slot.why,
      variableKey: slot.key,
    });
  }
  return findings;
}

type FindingVerdict = Pick<ApiRenderReadinessFinding, 'code' | 'severity'>;

/** Whether a finding leaves its row's check incomplete — something someone could make checkable. */
export const leavesCheckIncomplete = (finding: FindingVerdict) =>
  finding.severity === 'unknown' && finding.code !== READINESS_CODE.checkedAfterRender;

/** The same under render-advisories-v2, where an unmeasured slot is said but holds nothing back. */
export const leavesCheckIncompleteV2 = (finding: FindingVerdict) =>
  leavesCheckIncomplete(finding) && finding.code !== READINESS_CODE.fitUnknown;

/** Whether a row carries a block nobody may consent past — anything but a missing template face. */
const blocksRow = (row: readonly FindingVerdict[]) => {
  const blockCodes = row.filter((finding) => finding.severity === 'block').map(({ code }) => code);
  return blockCodes.length > 0 && !isConsentableFontRefusal(blockCodes);
};

/**
 * A batch's readiness from each row's findings, in row order. Before render-advisories-v2 a block
 * never gets here — a blocking guardrail refuses the whole batch with a 422 — so `blockedRows` is
 * 0. Under v2 the batch renders its ready rows: a row with a block nobody may consent past counts
 * as blocked (and the batch BLOCKED), never also as unknown.
 */
export function readinessOf(
  rows: readonly ApiRenderReadinessFinding[][],
  { v2 = false }: { v2?: boolean } = {},
): ApiRenderBatchReadiness {
  const blocked = v2 ? rows.map(blocksRow) : rows.map(() => false);
  const incomplete = v2 ? leavesCheckIncompleteV2 : leavesCheckIncomplete;
  const blockedRows = blocked.filter(Boolean).length;
  const unknownRows = rows.filter((row, index) => !blocked[index] && row.some(incomplete)).length;
  return {
    state: blockedRows > 0 ? 'BLOCKED' : unknownRows > 0 ? 'INCOMPLETE' : 'READY',
    totalRows: rows.length,
    readyRows: rows.length - unknownRows - blockedRows,
    blockedRows,
    unknownRows,
    findings: rows.flatMap((row, rowIndex) =>
      row.map((finding) => ({ ...finding, rowIndexes: [rowIndex] })),
    ),
  };
}

const NOT_CHECKED_CODES: ReadonlySet<string> = new Set([
  READINESS_CODE.fitUnknown,
  READINESS_CODE.checkedAfterRender,
  'FONT_INVENTORY_UNKNOWN',
  'BRAND_PALETTE_UNKNOWN',
  RENDER_WARNING_CODE.textFitUnchecked,
]);

/**
 * How loudly a warning or finding code speaks: `info` is something nobody could check yet, which
 * the UI folds into one "Not checked (n)" line; everything else — including a code this build does
 * not know — is a `warn` someone should read.
 */
export const renderWarningSeverity = (code: string): 'warn' | 'info' =>
  NOT_CHECKED_CODES.has(code) ? 'info' : 'warn';
