'use client';

// The one action flow, drawn once. Both the inbox card and the executable form show a proposed
// change through these parts, from the same contract (LiveActionPreview, contracts actionFlow.ts):
//   ActionChanges   what changes, before → after
//   ActionImpact    the source's own projection, when it made one
//   ActionSpend     the exact spend effect of a budget change, when there is one
//   ActionRevert    whether it can be reverted — yes, no and why, or known once the platform runs it
//   ActionAudit     the trail: who did each step, when, what, and what came of it

import {
  formatFigureValue,
  type LiveActionAuditEntry,
  type LiveActionChange,
  type LiveActionImpact,
  type LiveActionRevertability,
  type LiveActionSpendEffect,
} from '@continuum/contracts';
import { ArrowRightIcon, Undo2Icon } from 'lucide-react';
import { formatRelativeTime } from '@/lib/time/relativeTime';
import { useActionFlowCopy } from './actionCopy';

export function ActionChanges({
  changes,
  testId,
  rowTestId,
}: {
  changes: readonly LiveActionChange[];
  testId?: string;
  rowTestId: string;
}) {
  if (changes.length === 0) return null;
  return (
    <table className="w-full table-fixed text-xs" data-testid={testId}>
      <tbody>
        {changes.map((change, index) => (
          <tr key={`${change.label}-${index}`} className="align-top" data-testid={rowTestId}>
            <th
              scope="row"
              className="w-1/3 py-0.5 pr-2 text-left font-normal text-muted-foreground"
            >
              {change.label}
            </th>
            <td className="py-0.5 break-words">
              {change.before !== null ? (
                <span className="mr-1.5 tabular-nums text-muted-foreground line-through decoration-muted-foreground/40">
                  {change.before}
                </span>
              ) : null}
              <ArrowRightIcon
                className="mr-1.5 inline size-3 text-muted-foreground"
                aria-hidden="true"
              />
              <span className="font-medium tabular-nums text-foreground">
                {change.after ?? '—'}
              </span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function ActionSpend({ spend }: { spend: LiveActionSpendEffect | null }) {
  const { copy, locale } = useActionFlowCopy();
  if (!spend) return null;
  const amount = formatFigureValue(
    Math.abs(spend.delta),
    spend.currency ? 'currency' : 'count',
    spend.currency ?? undefined,
    locale,
  );
  const signed = `${spend.delta > 0 ? '+' : spend.delta < 0 ? '−' : ''}${amount}`;
  return (
    <p className="text-xs" data-testid="action-spend">
      <span className="font-medium text-foreground/80">{copy.spend}: </span>
      <span className="font-medium tabular-nums text-foreground">
        {copy.spendDelta(signed, spend.cadence)}
      </span>
      <span className="text-muted-foreground"> · {spend.label}</span>
    </p>
  );
}

export function ActionRevert({ revert }: { revert: LiveActionRevertability }) {
  const { copy } = useActionFlowCopy();
  return (
    <p
      className="flex items-start gap-1.5 text-muted-foreground text-xs"
      data-testid="action-revert"
      data-revert={revert.status}
    >
      <Undo2Icon className="mt-0.5 size-3 shrink-0" aria-hidden="true" />
      <span>
        {copy.revert[revert.status]}
        {revert.reason ? ` ${copy.revertWhyNot}: ${revert.reason}` : ''}
      </span>
    </p>
  );
}

export function ActionImpact({
  impact,
  noImpact,
  formatFigure,
  testId,
}: {
  impact: LiveActionImpact | null;
  noImpact: string;
  formatFigure: (figure: LiveActionImpact['figures'][number]) => string;
  testId?: string;
}) {
  return (
    <div className="rounded-md bg-muted/40 px-2.5 py-1.5 text-xs" data-testid={testId}>
      {impact ? (
        <>
          {impact.figures.map((figure) => (
            <span key={figure.label} className="mr-2 tabular-nums font-medium text-foreground">
              {formatFigure(figure)}
            </span>
          ))}
          <span className="text-muted-foreground">{impact.text}</span>
        </>
      ) : (
        <span className="text-muted-foreground">{noImpact}</span>
      )}
    </div>
  );
}

export function ActionAudit({ entries }: { entries: readonly LiveActionAuditEntry[] | undefined }) {
  const { copy, locale } = useActionFlowCopy();
  if (!entries || entries.length === 0) return null;
  return (
    <details className="text-xs" data-testid="action-audit">
      <summary className="cursor-pointer text-muted-foreground">
        {copy.audit} ({entries.length})
      </summary>
      <ol className="mt-1 flex flex-col gap-0.5">
        {entries.map((entry, index) => (
          <li
            key={`${entry.step}-${entry.at}-${index}`}
            className="flex flex-wrap gap-x-1.5 text-muted-foreground"
            data-testid="action-audit-entry"
            data-step={entry.step}
            data-result={entry.result}
          >
            <span className="font-medium text-foreground/80">{copy.step[entry.step]}</span>
            <span>· {copy.agent[entry.actor.agent]}</span>
            <span>· {formatRelativeTime(entry.at, Date.now(), locale)}</span>
            {entry.result === 'refused' && entry.detail ? (
              <span>· {copy.refusedBecause(entry.detail)}</span>
            ) : null}
            {entry.result === 'failed' && entry.detail ? (
              <span className="text-destructive">· {entry.detail}</span>
            ) : null}
          </li>
        ))}
      </ol>
    </details>
  );
}

/** The line every write that reaches real accounts carries before its approval. */
export function ActionApprovalNote() {
  const { copy } = useActionFlowCopy();
  return (
    <p className="text-muted-foreground text-xs" data-testid="action-approval-note">
      {copy.approvalNeeded}
    </p>
  );
}
