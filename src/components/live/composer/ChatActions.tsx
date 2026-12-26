'use client';

// The actions an answer recommended, as rows: priority, what to do, the expected effect, the reason
// folded under "Por qué" (owner, 2026-12-16), and a button that files it in Ejecutar as a task for
// the team (free: a task spends no credits). It is
// a chunk of its own, loaded when an answer carries an action line, so the Ejecutar client stays
// out of the chat's first load.
//
// The click's key is the turn and the row, so a second click — or the same answer after a reload —
// files the same Execution once.

import {
  type ChatAction,
  type ChatActionPriority,
  type ExecutionProposal,
  stripProseMarks,
} from '@continuum/contracts';
import { useState } from 'react';
import { ArrowUpRight, Check } from '@/components/icons';
import { SafeMarkdown } from '@/components/ui/SafeMarkdownLazy';
import { cn } from '@/lib/utils';
import { useCreateExecution } from '../execute/api';
import { openExecute } from '../execute/events';
import { useChatCopy } from './copy';

const PRIORITY_PILL: Record<ChatActionPriority, string> = {
  high: 'bg-destructive/10 text-destructive-ink',
  medium: 'bg-warning/10 text-warning',
  low: 'bg-muted text-muted-foreground',
};

const TASK_DAYS = 7;

/** The Ejecutar proposal one row files: a team task, due in a week, owner still to assign. */
export function actionProposal(
  action: ChatAction,
  { key, owner, now }: { key: string; owner: string; now: Date },
): ExecutionProposal {
  const title = stripProseMarks(action.text).replace(/`/g, '').slice(0, 200);
  const impact = action.impact ? stripProseMarks(action.impact) : null;
  const why = action.why ? stripProseMarks(action.why) : null;
  return {
    title,
    ...(impact ? { summary: impact } : {}),
    source: 'live_chat',
    category: 'change',
    steps: [
      {
        title,
        params: {
          kind: 'human_task',
          owner: { userId: null, name: owner, side: 'team' },
          dueAt: new Date(now.getTime() + TASK_DAYS * 86_400_000).toISOString(),
          instructions: [title, impact, why].filter(Boolean).join('\n\n'),
        },
      },
    ],
    idempotencyKey: key,
  };
}

function ActionRow({
  action,
  brandId,
  actionKey,
}: {
  action: ChatAction;
  brandId: string;
  actionKey: string;
}) {
  const copy = useChatCopy();
  const create = useCreateExecution(brandId);
  const [filed, setFiled] = useState<string | null>(null);
  const send = () => {
    if (filed) {
      openExecute(filed);
      return;
    }
    create.mutate(
      actionProposal(action, { key: actionKey, owner: copy.actions.unassigned, now: new Date() }),
      { onSuccess: (response) => setFiled(response.execution.id) },
    );
  };
  return (
    <li
      className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 rounded-lg border border-border bg-background px-2 py-1.5 max-sm:grid-cols-[auto_minmax(0,1fr)]"
      data-chat-action={action.priority}
    >
      <span
        className={cn(
          'rounded-[5px] px-1.5 py-px text-[10.5px] font-semibold uppercase tracking-wide',
          PRIORITY_PILL[action.priority],
        )}
      >
        {copy.actions.priority[action.priority]}
      </span>
      <div className="min-w-0 text-[13px] leading-snug text-foreground">
        <div data-chat-action-text="">
          <SafeMarkdown
            content={action.text}
            mode="static"
            variant="chat"
            className="text-[13px]"
          />
        </div>
        {action.impact ? (
          <p className="mt-0.5 text-[11.5px] font-medium text-success-ink" data-chat-impact="">
            {stripProseMarks(action.impact)}
          </p>
        ) : null}
        {action.why ? (
          <details className="mt-0.5 text-[12px] text-muted-foreground" data-chat-why="">
            <summary className="cursor-pointer font-medium text-[11.5px] text-primary hover:underline">
              {copy.actionWhy}
            </summary>
            <p className="mt-0.5 leading-snug">{stripProseMarks(action.why)}</p>
          </details>
        ) : null}
        {create.isError ? (
          <p className="mt-0.5 text-[11.5px] text-destructive-ink" role="alert">
            {copy.actions.failed}
          </p>
        ) : null}
      </div>
      <button
        className={cn(
          'inline-flex h-7 items-center justify-center gap-1 whitespace-nowrap rounded-md px-2 text-[12px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-primary max-sm:col-span-2 max-sm:h-11',
          filed
            ? 'border border-border bg-background text-foreground hover:bg-muted'
            : 'bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-60',
        )}
        data-testid="live-chat-action-send"
        disabled={create.isPending}
        onClick={send}
        type="button"
      >
        {filed ? <Check aria-hidden="true" className="size-3.5" /> : null}
        {filed ? copy.actions.sent : create.isPending ? copy.actions.sending : copy.actions.send}
        {filed ? <ArrowUpRight aria-hidden="true" className="size-3.5" /> : null}
      </button>
    </li>
  );
}

export function ChatActions({
  actions,
  brandId,
  turnKey,
}: {
  actions: readonly ChatAction[];
  brandId: string;
  /** The turn's own id: with the row's place it is the key a click files once. */
  turnKey: string;
}) {
  const copy = useChatCopy();
  if (actions.length === 0) return null;
  return (
    <ul
      aria-label={copy.actions.label}
      className="flex flex-col gap-1.5"
      data-testid="live-chat-actions"
    >
      {actions.map((action, index) => (
        <ActionRow
          action={action}
          actionKey={`live-chat:${turnKey}:${index}`}
          brandId={brandId}
          // The row's place in its answer is its identity: an answer never reorders its actions.
          // biome-ignore lint/suspicious/noArrayIndexKey: positional rows of one answer
          key={index}
        />
      ))}
    </ul>
  );
}
