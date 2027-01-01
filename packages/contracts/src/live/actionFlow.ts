// Continuum Live — the ONE action flow (Live 1.0 stages 3 + 5). Byte-identical in both contracts
// copies.
//
// Every change Live makes walks the same steps whoever proposed it: propose → preview → explicit
// approval → execute → audit → revert (when the platform allows it). The inbox Action
// (actions.ts, LiveInboxAction) is the one record of it. This file holds the one PREVIEW shape both
// surfaces draw — the inbox card and the executable form — and the pure helpers that derive it:
//
//   liveActionPreviewOf(action)            an inbox Action → its preview
//   liveActionPreviewOfExecutable(data)    compat adapter: an executable form's own stored preview
//                                          (module envelopes persisted before this contract keep
//                                          `preview.diff` {label, from, to}) → the same preview
//   liveActionReceiptOfExecutable(data)    the same for a form's stored receipt
//   liveSpendEffectOfFields(fields)        the exact spend effect of a budget field, when there is one
//   liveActionRevertabilityOf(action)      can it be reverted: yes, no (and why), or known once run
//   liveActionMayExecute(action)           the invariant every executor runs behind: approved by a
//                                          person, never merely proposed
//
// Nothing here invents a figure: changes and impact come from the source, the spend effect only
// from a budget's own before and after.

import { z } from 'zod';
import {
  type LiveActionField,
  type LiveActionSpendEffect,
  type LiveInboxAction,
  liveActionImpactSchema,
  liveActionSpendEffectSchema,
  liveActionTargetSchema,
} from './actions';
import type { ExecutableFormData, LiveExecFieldValue } from './archetypes';

/** One line of a preview: a labelled value before and after (null = none / not set). */
export const liveActionChangeSchema = z.object({
  label: z.string().min(1),
  before: z.string().nullable(),
  after: z.string().nullable(),
});
export type LiveActionChange = z.infer<typeof liveActionChangeSchema>;

/**
 * Whether the change can be undone: `available` (the inverse is known), `unavailable` (the
 * platform or source offers none — `reason` in the source's words when it gave one), or
 * `after_execution` (the platform says so in its receipt: a paid write's undo).
 */
export const liveActionRevertabilitySchema = z.object({
  status: z.enum(['available', 'unavailable', 'after_execution']),
  reason: z.string().nullable(),
});
export type LiveActionRevertability = z.infer<typeof liveActionRevertabilitySchema>;

/** The preview a person approves: what changes, the estimated impact, the spend effect, revert. */
export const liveActionPreviewSchema = z.object({
  title: z.string().min(1),
  target: liveActionTargetSchema.nullable(),
  changes: z.array(liveActionChangeSchema),
  /** The source's own projection; null when it projected none. */
  impact: liveActionImpactSchema.nullable(),
  spend: liveActionSpendEffectSchema.nullable(),
  writesPlatform: z.boolean(),
  requiresAdmin: z.boolean(),
  adminReasons: z.array(z.string()),
  expiresAt: z.string().nullable(),
  revert: liveActionRevertabilitySchema,
});
export type LiveActionPreview = z.infer<typeof liveActionPreviewSchema>;

/** A done change as both surfaces show it. */
export type LiveActionDone = {
  at: string;
  summary: string;
  platformRef: string | null;
  revert: LiveActionRevertability;
  /** Read back and matched: the only receipt that says «Aplicado» (QE-03). */
  verified: boolean;
};

/** Pairs before and after by label, in the order the labels first appear. */
export function liveActionChangesOf(
  before: readonly LiveActionField[],
  after: readonly LiveActionField[],
): LiveActionChange[] {
  const labels: string[] = [];
  for (const field of [...before, ...after])
    if (!labels.includes(field.label)) labels.push(field.label);
  return labels.map((label) => ({
    label,
    before: before.find((f) => f.label === label)?.value ?? null,
    after: after.find((f) => f.label === label)?.value ?? null,
  }));
}

/**
 * What each source's call allows before it runs. Scout rules carry their own inverse; the
 * Optimizer's decision, a Scout proposal and a publish have none; a Live executable write
 * learns it from the platform's receipt.
 */
const REVERT_SUPPORT: Record<string, LiveActionRevertability['status']> = {
  'watchman_manage:rule_add': 'available',
  'watchman_manage:rule_update': 'available',
  'watchman_manage:rule_remove': 'available',
  'watchman_manage:proposal_decide': 'unavailable',
  optimizer_manage: 'unavailable',
  content_create: 'unavailable',
};

export function liveActionRevertabilityOf(
  action: Pick<LiveInboxAction, 'confirm' | 'receipt' | 'status'>,
): LiveActionRevertability {
  if (action.status === 'reverted') return { status: 'unavailable', reason: null };
  if (action.receipt) {
    return action.receipt.revertPayload
      ? { status: 'available', reason: null }
      : { status: 'unavailable', reason: action.receipt.revertUnavailableReason ?? null };
  }
  const { tool, action: call } = action.confirm;
  const status = REVERT_SUPPORT[`${tool}:${call}`] ?? REVERT_SUPPORT[tool] ?? 'after_execution';
  return { status, reason: null };
}

export function liveActionPreviewOf(action: LiveInboxAction): LiveActionPreview {
  return {
    title: action.title,
    target: action.target,
    changes: liveActionChangesOf(action.before, action.after),
    impact: action.projectedImpact,
    spend: action.spendEffect ?? null,
    writesPlatform: action.writesPlatform,
    requiresAdmin: action.requiresAdmin,
    adminReasons: action.adminReasons,
    expiresAt: action.expiresAt,
    revert: liveActionRevertabilityOf(action),
  };
}

/** Executors run only behind a person's approval: an Action a person approved, never one proposed. */
export function liveActionMayExecute(
  action: Pick<LiveInboxAction, 'status' | 'decidedBy' | 'decidedAt'>,
): boolean {
  return action.status === 'approved' && action.decidedBy !== null && action.decidedAt !== null;
}

const DAILY = /daily|scale_max_daily/i;
const LIFETIME = /lifetime/i;

const amountOf = (value: string | null | undefined): number | null => {
  if (value === null || value === undefined || value.trim() === '') return null;
  const number = Number(value.replace(/,/g, ''));
  return Number.isFinite(number) ? number : null;
};

/**
 * The spend effect of the first budget a form changes: a money field keyed daily (per day) or
 * lifetime (whole flight), read from its own `current` and new value. Null when no budget changes
 * or its cadence cannot be told from the key — never a guess.
 */
export function liveSpendEffectOfFields(
  fields: readonly LiveExecFieldValue[],
  values?: Readonly<Record<string, string | null>>,
): LiveActionSpendEffect | null {
  for (const field of fields) {
    if (field.kind !== 'currency') continue;
    const cadence = DAILY.test(field.key) ? 'per_day' : LIFETIME.test(field.key) ? 'total' : null;
    if (!cadence) continue;
    const after = amountOf(values ? values[field.key] : field.value);
    const before = amountOf(field.current);
    if (after === null || after === before) continue;
    return {
      label: field.label,
      before,
      after,
      delta: Math.round((after - (before ?? 0)) * 100) / 100,
      currency: field.currency ?? null,
      cadence,
    };
  }
  return null;
}

/** Compat adapter: an executable form's stored preview as the one preview shape. */
export function liveActionPreviewOfExecutable(data: ExecutableFormData): LiveActionPreview | null {
  const preview = data.preview;
  if (!preview) return null;
  return {
    title: data.summary,
    target: null,
    changes: preview.diff.map((row) => ({ label: row.label, before: row.from, after: row.to })),
    impact: null,
    spend: liveSpendEffectOfFields(data.fields),
    writesPlatform: data.writesPlatform,
    requiresAdmin: preview.requiresAdmin,
    adminReasons: (data.warnings ?? []).filter((w) => /admin/i.test(w)),
    expiresAt: preview.expiresAt ?? null,
    revert: { status: 'after_execution', reason: null },
  };
}

/** Compat adapter: an executable form's stored receipt as the one done shape. */
export function liveActionReceiptOfExecutable(data: ExecutableFormData): LiveActionDone | null {
  const receipt = data.receipt;
  if (!receipt) return null;
  return {
    at: receipt.at,
    summary: receipt.summary,
    platformRef: receipt.operationId ?? null,
    revert: receipt.undoable
      ? { status: 'available', reason: null }
      : { status: 'unavailable', reason: null },
    verified: receipt.verified === true,
  };
}

/** An executed inbox Action as the one done shape. */
export function liveActionDoneOf(action: LiveInboxAction): LiveActionDone | null {
  if (!action.receipt) return null;
  return {
    at: action.receipt.executedAt,
    summary: action.receipt.summary,
    platformRef: action.receipt.platformRef,
    revert: liveActionRevertabilityOf(action),
    verified: action.receipt.verified === true,
  };
}
