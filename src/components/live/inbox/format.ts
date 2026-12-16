// Pure helpers the inbox draws with: grouping by origin and a projected figure in its own unit
// (pairing a before with its after is the one action flow's: liveActionChangesOf in contracts).
// Every value comes from the Action (its source); nothing here computes a figure.

import {
  formatFigureValue,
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
