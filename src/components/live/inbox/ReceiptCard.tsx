'use client';

// F15 — one decided change: the before and after it left, who decided it and when, the source's
// receipt, a link to the Session it came from, and Revert — which files the inverse as a NEW
// proposal in the inbox rather than writing anything here.

import {
  type LiveActionsAccess,
  type LiveInboxAction,
  type LiveSessionRef,
  liveActionChangesOf,
  liveActionRevertabilityOf,
} from '@continuum/contracts';
import { MessagesSquare, Undo2 } from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatRelativeTime } from '@/lib/time/relativeTime';
import { ActionAudit, ActionChanges, ActionRevert } from './ActionPreview';
import { useInboxCopy, useInboxLocale } from './copy';

const STATUS_VARIANT = {
  executed: 'success',
  failed: 'destructive',
  rejected: 'muted',
  reverted: 'violet',
  approved: 'secondary',
  proposed: 'secondary',
  scheduled: 'secondary',
} as const;

type ReceiptCardProps = {
  action: LiveInboxAction;
  access: LiveActionsAccess;
  currentUserId?: string;
  onRevert: () => void;
  reverting: boolean;
  onOpenSession?: (sessionRef: LiveSessionRef) => void;
};

export function ReceiptCard({
  action,
  access,
  currentUserId,
  onRevert,
  reverting,
  onOpenSession,
}: ReceiptCardProps) {
  const copy = useInboxCopy();
  const locale = useInboxLocale();
  const receipt = action.receipt;
  const changes = receipt
    ? liveActionChangesOf(receipt.before, receipt.after)
    : liveActionChangesOf(action.before, action.after);
  const who =
    action.decidedBy && action.decidedBy === currentUserId
      ? copy.you
      : (action.decidedByName ?? copy.someone);
  const when = action.decidedAt ? formatRelativeTime(action.decidedAt, Date.now(), locale) : null;
  const canRevert =
    action.status === 'executed' && Boolean(receipt?.revertPayload) && access.canApprove;
  // A draft put on the planner's clock and read back there is «Programado», not «Ejecutado» (RR2).
  const shownStatus =
    action.status === 'executed' && receipt?.scheduledFor ? 'scheduled' : action.status;

  return (
    <li
      className="space-y-2 rounded-lg border border-border/70 bg-card px-3 py-3"
      data-testid="inbox-receipt"
      data-action-id={action.id}
      data-status={shownStatus}
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge variant={STATUS_VARIANT[shownStatus]}>
          {shownStatus === 'scheduled' ? copy.scheduled : copy.status[shownStatus]}
        </Badge>
        <Badge variant="secondary">{copy.kind[action.kind]}</Badge>
        <span className="text-xs text-muted-foreground">{copy.origin[action.origin]}</span>
      </div>
      <p className="text-sm font-medium leading-snug text-foreground">{action.title}</p>
      <p className="truncate text-xs text-muted-foreground">
        {copy.platform(action.target.platform)} · {copy.level(action.target.level)} ·{' '}
        <span className="text-foreground/80">{action.target.name}</span>
      </p>
      <ActionChanges changes={changes} testId="inbox-receipt-diff" rowTestId="inbox-diff-row" />
      {receipt ? (
        <p className="text-xs text-foreground/80" data-testid="inbox-receipt-summary">
          {receipt.summary}
          {receipt.platformRef ? (
            <span className="text-muted-foreground">
              {' '}
              · {copy.platformRef}{' '}
              <span className="font-mono">{receipt.platformRef.slice(0, 12)}</span>
            </span>
          ) : null}
        </p>
      ) : null}
      {action.status === 'executed' || action.status === 'reverted' ? (
        <ActionRevert revert={liveActionRevertabilityOf(action)} />
      ) : null}
      <ActionAudit entries={action.audit} />
      {action.note ? (
        <p className="text-xs text-muted-foreground" data-testid="inbox-receipt-note">
          <span className="font-medium text-foreground/80">{copy.note}: </span>
          {action.note}
        </p>
      ) : null}
      {action.status === 'failed' && action.error ? (
        <p className="text-xs text-destructive" data-testid="inbox-receipt-error">
          <span className="font-medium">{copy.error}: </span>
          {action.error}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span data-testid="inbox-receipt-who">
          {action.status === 'rejected' ? copy.rejectedBy(who) : copy.approvedBy(who)}
          {when ? ` · ${when}` : ''}
        </span>
        <div className="flex items-center gap-1.5">
          {action.sessionRef && onOpenSession ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => onOpenSession(action.sessionRef as LiveSessionRef)}
              data-testid="inbox-receipt-session"
            >
              <MessagesSquare className="size-3.5" />
              {copy.openSession}
            </Button>
          ) : null}
          {canRevert ? (
            <Button
              size="sm"
              variant="outline"
              onClick={onRevert}
              disabled={reverting}
              data-testid="inbox-receipt-revert"
            >
              <Undo2 className="size-3.5" />
              {reverting ? copy.reverting : copy.revert}
            </Button>
          ) : action.status === 'executed' && receipt && !receipt.revertPayload ? (
            <span title={receipt.revertUnavailableReason}>{copy.revertUnavailable}</span>
          ) : null}
        </div>
      </div>
    </li>
  );
}
