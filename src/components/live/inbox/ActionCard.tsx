'use client';

// One proposed change: what changes, on which object, before → after, the projected impact (only
// when its source projected one), where it came from — and, for someone who may decide it,
// approve, or reject with an optional note that goes back to the agent. A post about to publish
// runs the pre-launch review (F16) first: its reds block Approve until fixed or excepted, and the
// exception note travels with the approval. A write sent from the executable form arrives with the
// review it ran and the note it left; that note stays on the card and covers only its own reds.

import type { LiveActionsAccess, LiveInboxAction, PrelaunchTarget } from '@continuum/contracts';
import { ArrowRightIcon, CheckIcon, ShieldAlertIcon, XIcon } from 'lucide-react';
import { useState } from 'react';
import { PrelaunchChecklist, type PrelaunchChecklistState } from '@/components/live/prelaunch';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Textarea } from '@/components/ui/textarea';
import { formatRelativeTime } from '@/lib/time/relativeTime';
import { prelaunchOfAction } from './carry';
import { useInboxCopy, useInboxLocale } from './copy';
import { canDecide, type DiffLine, diffLines, formatFigure } from './format';

export function DiffTable({ lines, testId }: { lines: DiffLine[]; testId?: string }) {
  if (lines.length === 0) return null;
  return (
    <table className="w-full text-xs" data-testid={testId}>
      <tbody>
        {lines.map((line) => (
          <tr key={line.label} className="align-top" data-testid="inbox-diff-row">
            <td className="w-1/4 py-0.5 pr-2 text-muted-foreground">{line.label}</td>
            <td className="w-[35%] py-0.5 pr-1 tabular-nums text-muted-foreground line-through decoration-muted-foreground/40">
              {line.before ?? '—'}
            </td>
            <td className="w-4 py-0.5 text-muted-foreground">
              <ArrowRightIcon className="size-3" aria-hidden="true" />
            </td>
            <td className="py-0.5 tabular-nums font-medium text-foreground">{line.after ?? '—'}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * The write this Action would make, as the pre-launch review reads it: the target a form sent along
 * with its preview, or an organic draft about to publish. Null when there is nothing to review.
 */
export function prelaunchTargetOfAction(action: LiveInboxAction): PrelaunchTarget | null {
  const carried = prelaunchOfAction(action);
  if (carried) return carried.target;
  if (action.origin === 'organic' && action.target.level === 'post') {
    return { kind: 'organic', draftId: action.target.id };
  }
  return null;
}

type ActionCardProps = {
  action: LiveInboxAction;
  access: LiveActionsAccess;
  selected: boolean;
  onSelect: (selected: boolean) => void;
  /** `note` is the pre-launch exception note when reds were let through. */
  onApprove: (note?: string) => void;
  onReject: (note: string) => void;
  busy: 'approve' | 'reject' | null;
  /** The last refusal or failure for this item (single or bulk). */
  problem?: string | null;
};

export function ActionCard({
  action,
  access,
  selected,
  onSelect,
  onApprove,
  onReject,
  busy,
  problem,
}: ActionCardProps) {
  const copy = useInboxCopy();
  const locale = useInboxLocale();
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState('');
  const decidable = canDecide(action, access);
  const lines = diffLines(action.before, action.after);
  const reviewTarget = prelaunchTargetOfAction(action);
  const [review, setReview] = useState<PrelaunchChecklistState | null>(null);
  const reviewBlocked = reviewTarget !== null && (review?.blocked ?? true);

  return (
    <li
      className="space-y-2 rounded-lg border border-border/70 bg-card px-3 py-3"
      data-testid="inbox-action"
      data-action-id={action.id}
      data-origin={action.origin}
      data-decidable={decidable}
    >
      <div className="flex items-start gap-2.5">
        {decidable && reviewTarget === null ? (
          <Checkbox
            className="mt-0.5"
            checked={selected}
            onCheckedChange={(value) => onSelect(value === true)}
            aria-label={action.title}
            data-testid="inbox-action-select"
          />
        ) : null}
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant="secondary">{copy.kind[action.kind]}</Badge>
            <Badge
              variant={action.writesPlatform ? 'teal' : 'muted'}
              data-testid="inbox-action-writes"
            >
              {action.writesPlatform
                ? copy.writesPlatform(copy.platform(action.target.platform))
                : copy.internalOnly}
            </Badge>
            {action.requiresAdmin ? (
              <Badge variant="warning" className="gap-1">
                <ShieldAlertIcon className="size-3" aria-hidden="true" />
                {copy.needsAdmin}
              </Badge>
            ) : null}
            {action.revertOf ? <Badge variant="violet">{copy.revertOf}</Badge> : null}
          </div>
          <p className="text-sm font-medium leading-snug text-foreground">{action.title}</p>
          <p className="truncate text-xs text-muted-foreground" data-testid="inbox-action-target">
            {copy.platform(action.target.platform)} · {copy.level(action.target.level)} ·{' '}
            <span className="text-foreground/80">{action.target.name}</span>
          </p>
        </div>
      </div>

      <DiffTable lines={lines} testId="inbox-action-diff" />

      <div
        className="rounded-md bg-muted/40 px-2.5 py-1.5 text-xs"
        data-testid="inbox-action-impact"
      >
        <span className="font-medium text-foreground/80">{copy.impact}: </span>
        {action.projectedImpact ? (
          <>
            {action.projectedImpact.figures.map((figure) => (
              <span key={figure.label} className="mr-2 tabular-nums font-medium text-foreground">
                {formatFigure(figure, locale, copy)}
              </span>
            ))}
            <span className="text-muted-foreground">{action.projectedImpact.text}</span>
          </>
        ) : (
          <span className="text-muted-foreground">{copy.noImpact}</span>
        )}
      </div>

      {decidable && reviewTarget ? (
        <PrelaunchChecklist
          brandId={action.brandId}
          target={reviewTarget}
          carriedException={prelaunchOfAction(action)?.exception ?? null}
          onStateChange={setReview}
        />
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>
          {copy.proposedBy} {copy.agent[action.proposedBy.agent]} ·{' '}
          {formatRelativeTime(action.createdAt, Date.now(), locale)}
          {action.expiresAt
            ? ` · ${copy.expires(formatRelativeTime(action.expiresAt, Date.now(), locale))}`
            : ''}
        </span>
        {decidable && !rejecting ? (
          <div className="flex items-center gap-1.5">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setRejecting(true)}
              disabled={busy !== null}
              data-testid="inbox-action-reject"
            >
              <XIcon className="size-3.5" />
              {busy === 'reject' ? copy.rejecting : copy.reject}
            </Button>
            <Button
              size="sm"
              onClick={() => onApprove(review?.exceptionNote ?? undefined)}
              disabled={busy !== null || reviewBlocked}
              data-testid="inbox-action-approve"
            >
              <CheckIcon className="size-3.5" />
              {busy === 'approve' ? copy.approving : copy.approve}
            </Button>
          </div>
        ) : null}
        {!decidable && action.requiresAdmin && access.canApprove ? (
          <span className="text-amber-700 dark:text-amber-400">{copy.needsAdminHint}</span>
        ) : null}
      </div>

      {rejecting ? (
        <div className="space-y-2" data-testid="inbox-reject-form">
          <Textarea
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder={copy.rejectNotePlaceholder}
            maxLength={1000}
            rows={2}
            data-testid="inbox-reject-note"
          />
          <div className="flex justify-end gap-1.5">
            <Button size="sm" variant="ghost" onClick={() => setRejecting(false)}>
              {copy.cancel}
            </Button>
            <Button
              size="sm"
              variant="destructive"
              disabled={busy !== null}
              onClick={() => {
                onReject(note.trim());
                setRejecting(false);
              }}
              data-testid="inbox-reject-confirm"
            >
              {copy.rejectConfirm}
            </Button>
          </div>
        </div>
      ) : null}

      {problem ? (
        <p className="text-xs text-destructive" role="alert" data-testid="inbox-action-problem">
          {problem}
        </p>
      ) : null}
    </li>
  );
}
