// Executable module — the pure part of the form: the values a person is editing, what they change
// against what is there now, the guardrails a change trips, and whether a preview still binds
// what is on screen. No React here, so the render tests and the bench drive it directly.

import type { ExecutableFormData, LiveExecFieldValue, LiveModule } from '@continuum/contracts';
import { executableFormDataSchema, formatLiveMoney } from '@continuum/contracts';
import type { ExecutableCopy } from './copy';

export type FormValues = Record<string, string | null>;

export function formDataOf(module: LiveModule): ExecutableFormData | null {
  if (module.envelope.status !== 'ready') return null;
  const parsed = executableFormDataSchema.safeParse(module.envelope.data);
  return parsed.success ? parsed.data : null;
}

export function initialValues(data: ExecutableFormData): FormValues {
  return Object.fromEntries(data.fields.map((field) => [field.key, field.value]));
}

const isNumeric = (field: LiveExecFieldValue) =>
  field.kind === 'number' || field.kind === 'currency' || field.kind === 'percent';

/** An id the form acts on (which campaign, which draft) rather than a value it changes. */
export const isTargetField = (field: LiveExecFieldValue) =>
  field.kind === 'entity' || (field.kind === 'select' && /(_id|Id|_ids)$/.test(field.key));

const blank = (value: string | null | undefined) =>
  value === null || value === undefined || value.trim() === '';

/**
 * The value as the person reads it: the option label for a choice, on/off for a toggle, money by
 * Live's money rule («$5,000 MXN», contracts formatLiveMoney), a percent with no space («10%»).
 */
export function displayValue(
  field: LiveExecFieldValue,
  value: string | null,
  copy: ExecutableCopy,
): string {
  if (blank(value)) return copy.notSet;
  if (field.kind === 'toggle') return value === 'true' ? copy.on : copy.off;
  const option = field.options?.find((o) => o.value === value);
  if (option) return option.label;
  if (field.kind === 'percent') return `${value}%`;
  if (field.kind === 'currency' && field.currency) {
    const amount = Number((value as string).replace(/,/g, ''));
    return Number.isFinite(amount)
      ? formatLiveMoney(amount, field.currency, copy.locale)
      : `${value} ${field.currency}`;
  }
  return value as string;
}

/** The error a value shows under its field, or null. */
export function fieldProblem(
  field: LiveExecFieldValue,
  value: string | null,
  copy: ExecutableCopy,
): string | null {
  if (blank(value)) return field.required ? copy.required : null;
  if (!isNumeric(field)) return null;
  const number = Number((value as string).replace(/,/g, ''));
  if (!Number.isFinite(number)) return copy.notANumber;
  if (field.min !== undefined && number < field.min) return copy.belowMin(field.min);
  if (field.max !== undefined && number > field.max) return copy.aboveMax(field.max);
  return null;
}

export type LocalChange = { key: string; label: string; from: string; to: string };

/** What the person changed against the value the form started from (its `current`, else its value). */
export function localChanges(
  data: ExecutableFormData,
  values: FormValues,
  copy: ExecutableCopy,
): LocalChange[] {
  return data.fields.flatMap((field) => {
    const now = values[field.key] ?? null;
    const before = field.current !== undefined ? field.current : field.value;
    if ((now ?? '') === (before ?? '')) return [];
    return [
      {
        key: field.key,
        label: field.label,
        from: displayValue(field, before ?? null, copy),
        to: displayValue(field, now, copy),
      },
    ];
  });
}

const BUDGET_KEY = /(budget|daily_total|amount_micros|scale_max_daily)/;

/**
 * What a change trips, said before the preview: an activation, and any budget raise by its real
 * percentage. The brand's own raise limit (paid_spend_guardrails.max_increase_pct) is not on the
 * form, so the form never guesses it: the preview checks the raise against it and comes back
 * with the admin requirement and its reason.
 */
export function guardrailWarnings(
  data: ExecutableFormData,
  values: FormValues,
  copy: ExecutableCopy,
): string[] {
  const warnings: string[] = [];
  for (const field of data.fields) {
    const now = values[field.key];
    if (blank(now)) continue;
    if (field.key.endsWith('status') && now === 'ACTIVE' && field.current !== 'ACTIVE') {
      warnings.push(copy.activationWarning);
      continue;
    }
    if (!(field.kind === 'currency' || BUDGET_KEY.test(field.key)) || blank(field.current))
      continue;
    const before = Number(field.current);
    const after = Number(now);
    if (!Number.isFinite(before) || !Number.isFinite(after) || before <= 0) continue;
    const pct = ((after - before) / before) * 100;
    if (pct > 0) warnings.push(copy.raiseNotice(Math.round(pct)));
  }
  return warnings;
}

/** A platform write that creates something is born PAUSED (paid_manage creates, duplicates). */
export function bornPaused(data: ExecutableFormData): boolean {
  return data.writesPlatform && /^(create|duplicate)/.test(data.confirmAction);
}

/** The edited values differ from the ones the preview on the module was made with. */
export function editedSincePreview(data: ExecutableFormData, values: FormValues): boolean {
  return data.fields.some((field) => (values[field.key] ?? null) !== (field.value ?? null));
}

/** Whole minutes until the preview's token expires (0 once it has), or null without one. */
export function minutesLeft(
  expiresAt: string | undefined,
  now: number = Date.now(),
): number | null {
  if (!expiresAt) return null;
  const ms = Date.parse(expiresAt) - now;
  if (!Number.isFinite(ms)) return null;
  return Math.max(0, Math.ceil(ms / 60_000));
}

export function hasBlockingProblems(
  data: ExecutableFormData,
  values: FormValues,
  copy: ExecutableCopy,
): boolean {
  return data.fields.some((field) => fieldProblem(field, values[field.key] ?? null, copy) !== null);
}
