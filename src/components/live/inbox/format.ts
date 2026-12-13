// Pure helpers the inbox draws with: grouping by origin, pairing a before with its after, and a
// projected figure in its own unit. Every value comes from the Action (its source); nothing here
// computes a figure.

import {
  formatFigureValue,
  type LiveActionField,
  type LiveActionFigure,
  type LiveActionOrigin,
  type LiveInboxAction,
  liveUnitSchema,
} from '@continuum/contracts';
import type { InboxCopy, InboxLocale } from './copy';

export const ORIGIN_ORDER: readonly LiveActionOrigin[] = [
  'chat',
  'live_executable',
  'optimizer',
  'watchman',
  'organic',
];

export function groupByOrigin(
  actions: readonly LiveInboxAction[],
): Array<{ origin: LiveActionOrigin; actions: LiveInboxAction[] }> {
  return ORIGIN_ORDER.map((origin) => ({
    origin,
    actions: actions.filter((a) => a.origin === origin),
  })).filter((group) => group.actions.length > 0);
}

export type DiffLine = { label: string; before: string | null; after: string | null };

/** Pairs before and after by label, in the order they first appear. */
export function diffLines(
  before: readonly LiveActionField[],
  after: readonly LiveActionField[],
): DiffLine[] {
  const labels: string[] = [];
  for (const field of [...before, ...after])
    if (!labels.includes(field.label)) labels.push(field.label);
  return labels.map((label) => ({
    label,
    before: before.find((f) => f.label === label)?.value ?? null,
    after: after.find((f) => f.label === label)?.value ?? null,
  }));
}

/** A projected figure in the shared Live spelling (contracts live/format): money when it carries a
 *  currency, its own Live unit when it names one, else a count; `per_day` adds the copy's suffix. */
export function formatFigure(
  figure: LiveActionFigure,
  locale: InboxLocale,
  copy: InboxCopy,
): string {
  const liveUnit = liveUnitSchema.safeParse(figure.unit);
  const unit = figure.currency ? 'currency' : liveUnit.success ? liveUnit.data : 'count';
  const number = formatFigureValue(figure.value, unit, figure.currency, locale);
  return figure.unit === 'per_day' ? `${number}${copy.perDay}` : number;
}

/** Whether this person may decide this Action (the Backend enforces it again). */
export function canDecide(
  action: LiveInboxAction,
  access: { canApprove: boolean; canApproveAdmin: boolean },
): boolean {
  return (
    action.status === 'proposed' &&
    access.canApprove &&
    (!action.requiresAdmin || access.canApproveAdmin)
  );
}
