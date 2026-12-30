'use client';

// The small pieces every Ejecutar section draws: where an item came from, its status, a person,
// its credits, and the one runner every button goes through (it says what a refusal means).

import type { Execution, ExecutionSource, ExecutionStatus } from '@continuum/contracts';
import { useCallback, useState } from 'react';
import {
  Bot,
  Gauge,
  type IconComponent,
  ListChecks,
  Lock,
  Sparkles,
  User,
} from '@/components/icons';
import { useToastContext } from '@/components/ui/ToastProvider';
import {
  type ExecuteAction,
  type ExecuteErrorCode,
  executeErrorDetail,
  executeErrorOf,
  useExecuteAction,
} from './api';
import { type ExecuteCopy, useExecuteCopy } from './copy';
import { type Audience, initialsOf, isInternal } from './model';
import { EX_INTERNAL, EX_ORIGIN, exAvatar, exStatus, exWho, type StatusTone } from './styles';

const ORIGIN_ICON: Record<ExecutionSource, IconComponent> = {
  live_chat: Bot,
  mcp: Sparkles,
  recommended_actions: ListChecks,
  optimizer: Gauge,
  manual: User,
};

const ORIGIN_TINT: Record<ExecutionSource, string> = {
  live_chat: '[&_svg]:text-[var(--live-chrome-accent-ink)]',
  mcp: '[&_svg]:text-[var(--live-chrome-accent-ink)]',
  recommended_actions: '[&_svg]:text-[var(--live-chrome-teal)]',
  optimizer: '[&_svg]:text-[var(--live-chrome-accent)]',
  manual: '[&_svg]:text-[var(--live-chrome-ink-muted)]',
};

export function OriginChip({ source }: { source: ExecutionSource }) {
  const copy = useExecuteCopy();
  const Icon = ORIGIN_ICON[source];
  return (
    <span className={`${EX_ORIGIN} ${ORIGIN_TINT[source]}`} data-testid="execute-origin">
      <Icon aria-hidden="true" />
      {copy.origin[source]}
    </span>
  );
}

export function InternalChip({ execution }: { execution: Pick<Execution, 'source'> }) {
  const copy = useExecuteCopy();
  if (!isInternal(execution)) return null;
  return (
    <span className={EX_INTERNAL} data-testid="execute-internal">
      <Lock aria-hidden="true" />
      {copy.internal}
    </span>
  );
}

export const STATUS_TONE: Record<ExecutionStatus, StatusTone> = {
  draft: 'pend',
  pending_approval: 'pend',
  scheduled: 'prog',
  running: 'curso',
  done: 'hecho',
  failed: 'bloq',
  undone: 'pend',
};

export function StatusPill({
  status,
  label,
  className,
}: {
  status: ExecutionStatus;
  label?: string;
  className?: string;
}) {
  const copy = useExecuteCopy();
  return (
    <span className={exStatus(STATUS_TONE[status], className)} data-status={status}>
      {label ?? copy.status[status]}
    </span>
  );
}

export function Person({
  name,
  side,
  small = true,
}: {
  name: string | null | undefined;
  side: 'team' | 'client';
  small?: boolean;
}) {
  return (
    <span className={exAvatar(side, small)} aria-hidden="true">
      {initialsOf(name)}
    </span>
  );
}

export function SideBadge({ side }: { side: 'team' | 'client' }) {
  const copy = useExecuteCopy();
  return <span className={exWho(side)}>{side === 'client' ? copy.sideClient : copy.sideTeam}</span>;
}

/** The credits an item draws: its estimate, or "Sin costo". */
export function creditsLabel(execution: Pick<Execution, 'credits'>, copy: ExecuteCopy): string {
  if (execution.credits.unmetered || execution.credits.total === 0) return copy.creditsFree;
  return copy.credits(execution.credits.total);
}

/** What an item costs; none for a client, who reads no billing words. */
export function CreditsChip({
  execution,
  audience = 'agency',
}: {
  execution: Pick<Execution, 'credits' | 'readOnly'>;
  audience?: Audience;
}) {
  const copy = useExecuteCopy();
  if (execution.readOnly || audience === 'client') return null;
  return (
    <span
      className="inline-flex h-[20px] items-center whitespace-nowrap rounded-full px-[2px] text-[10.5px] font-medium tabular-nums text-[var(--live-chrome-ink-muted)]"
      data-testid="execute-credits"
    >
      {creditsLabel(execution, copy)}
    </span>
  );
}

/** What a refusal means, in the person's words (the Backend's own sentence for credits). */
export function refusalText(
  code: ExecuteErrorCode,
  error: unknown,
  copy: ExecuteCopy,
  audience: Audience = 'agency',
): string {
  // A client reads no billing words: what is missing is the agency's to sort out.
  if (audience === 'client' && code === 'insufficient_credits') return copy.clientCannotRunYet;
  const said = executeErrorDetail(error);
  if (code === 'insufficient_credits' && said) return `${copy.error.insufficient_credits} ${said}`;
  // The Backend's sentence says how many calls are left and when the hour resets.
  if (code === 'paid_budget_short' && said) return said;
  return copy.error[code];
}

export type Runner = {
  run: (action: ExecuteAction, done?: string) => Promise<Execution | null>;
  pending: boolean;
  /** The last refusal's code, so a form can ask for what is missing (the exception note). */
  refused: ExecuteErrorCode | null;
  clearRefusal: () => void;
};

/** Every Ejecutar write: says how it went, and keeps the last refusal for the form that sent it. */
export function useExecuteRunner(brandId: string, audience: Audience = 'agency'): Runner {
  const copy = useExecuteCopy();
  const toast = useToastContext();
  const mutation = useExecuteAction(brandId);
  const [refused, setRefused] = useState<ExecuteErrorCode | null>(null);
  const run = useCallback(
    async (action: ExecuteAction, done?: string) => {
      setRefused(null);
      try {
        const answer = await mutation.mutateAsync(action);
        // Asked to run, still approved and waiting: the person approved, the team runs it.
        const waiting =
          ((action.kind === 'approve' && action.execute) || action.kind === 'execute') &&
          answer.execution.status === 'scheduled' &&
          // Waiting for an admin is the card's own line, not the team's run.
          answer.execution.approval.waitingFor !== 'admin' &&
          (!answer.execution.scheduledFor ||
            Date.parse(answer.execution.scheduledFor) <= Date.now());
        if (waiting) toast?.show({ title: copy.done.waitingTeam, variant: 'info' });
        else if (done) toast?.show({ title: done, variant: 'success' });
        return answer.execution;
      } catch (error) {
        const code = executeErrorOf(error);
        setRefused(code);
        toast?.show({
          title: refusalText(code, error, copy, audience),
          variant: code === 'not_yet' ? 'info' : 'error',
        });
        return null;
      }
    },
    [audience, copy, mutation, toast],
  );
  return {
    run,
    pending: mutation.isPending,
    refused,
    clearRefusal: () => setRefused(null),
  };
}
