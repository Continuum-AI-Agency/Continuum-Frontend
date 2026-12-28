'use client';

// The actions an answer recommended, as rows: priority, what to do, the expected effect, the reason
// folded under "Por qué" (owner, 2026-12-16), and one button that depends on the line's kind
// (spec 2026-12-25 §2, contracts chat-format ACTION_LINE):
//
//   change meta|google  "Preparar en Meta": asks Jaina to prepare the exact change; her plan card
//                       is where it is approved ("Aplicar en Meta"), applied and read back.
//   task                "Crear tarea": who does it (the brand's people, the asker first) and for
//                       when, then files it in Ejecutar. A task always has its person.
//   (no kind)           an older answer's line: "Preparar", the same ask without a platform.
//
// It is a chunk of its own, loaded when an answer carries an action line, so the Ejecutar client
// stays out of the chat's first load. The task's key is the turn and the row, so a second click —
// or the same answer after a reload — files the same Execution once.

import {
  type ChatAction,
  type ChatActionPriority,
  type ExecutionProposal,
  type ExecutionTeamMember,
  stripProseMarks,
} from '@continuum/contracts';
import { type FormEvent, useState } from 'react';
import { ArrowUpRight, Check, ListChecks, Sparkles } from '@/components/icons';
import { SafeMarkdown } from '@/components/ui/SafeMarkdownLazy';
import { cn } from '@/lib/utils';
import { useCreateExecution, useTaskOwners } from '../execute/api';
import { openExecute } from '../execute/events';
import type { AskFromChat } from './ChatLines';
import { useChatCopy } from './copy';

const PRIORITY_PILL: Record<ChatActionPriority, string> = {
  high: 'bg-destructive/10 text-destructive-ink',
  medium: 'bg-warning/10 text-warning',
  low: 'bg-muted text-muted-foreground',
};

const PLATFORM_NAME = { meta: 'Meta', google: 'Google' } as const;
const TASK_DAYS = 7;

const plainOf = (text: string) => stripProseMarks(text).replace(/`/g, '');

/** The date input's value a week from `now`, in the reader's calendar. */
export function defaultDueOf(now: Date): string {
  const due = new Date(now.getTime() + TASK_DAYS * 86_400_000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${due.getFullYear()}-${pad(due.getMonth() + 1)}-${pad(due.getDate())}`;
}

/** The Ejecutar proposal a task row files: the task, its person and its date. */
export function actionProposal(
  action: ChatAction,
  {
    key,
    owner,
    dueAt,
  }: {
    key: string;
    owner: { userId: string; name: string; side: 'team' | 'client' };
    dueAt: string;
  },
): ExecutionProposal {
  const title = plainOf(action.text).slice(0, 200);
  const impact = action.impact ? stripProseMarks(action.impact) : null;
  const why = action.why ? stripProseMarks(action.why) : null;
  return {
    title,
    ...(impact ? { summary: impact } : {}),
    source: 'live_chat',
    category: owner.side === 'client' ? 'client_blocker' : 'weekly_task',
    steps: [
      {
        title,
        params: {
          kind: 'human_task',
          owner,
          dueAt,
          instructions: [title, impact, why].filter(Boolean).join('\n\n'),
        },
      },
    ],
    idempotencyKey: key,
  };
}

/** What a change row asks Jaina: the exact change, to prepare for approval. */
export function prepareMessage(
  action: ChatAction,
  prepareAsk: (platform: string | null, text: string) => string,
): string {
  const platform = action.platform ? PLATFORM_NAME[action.platform] : null;
  return prepareAsk(platform, plainOf(action.text));
}

const BUTTON =
  'inline-flex h-7 items-center justify-center gap-1 whitespace-nowrap rounded-md px-2 text-[12px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-primary max-sm:h-11 [&_svg]:size-3.5';
const PRIMARY = 'bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-60';
const QUIET = 'border border-border bg-background text-foreground hover:bg-muted disabled:opacity-60';

function PrepareButton({ action, onAsk }: { action: ChatAction; onAsk?: AskFromChat }) {
  const copy = useChatCopy();
  const [asked, setAsked] = useState(false);
  const label = action.platform
    ? copy.actions.prepareIn(PLATFORM_NAME[action.platform])
    : copy.actions.prepare;
  return (
    <button
      className={cn(BUTTON, asked ? QUIET : PRIMARY)}
      data-testid="live-chat-action-prepare"
      disabled={asked || !onAsk}
      onClick={() => {
        setAsked(true);
        onAsk?.(prepareMessage(action, copy.actions.prepareAsk));
      }}
      type="button"
    >
      {asked ? <Check aria-hidden="true" /> : <Sparkles aria-hidden="true" />}
      {asked ? copy.actions.asked : label}
    </button>
  );
}

function TaskForm({
  action,
  brandId,
  actionKey,
  onFiled,
}: {
  action: ChatAction;
  brandId: string;
  actionKey: string;
  onFiled: (id: string) => void;
}) {
  const copy = useChatCopy();
  const owners = useTaskOwners(brandId);
  const create = useCreateExecution(brandId);
  const members = owners.data?.members ?? [];
  const [ownerId, setOwnerId] = useState('');
  const [due, setDue] = useState(() => defaultDueOf(new Date()));
  const chosen: ExecutionTeamMember | undefined =
    members.find((m) => m.userId === ownerId) ?? members[0];
  const field =
    'h-8 rounded-md border border-border bg-background px-2 text-[12.5px] text-foreground outline-none focus-visible:border-primary max-sm:h-11';
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!chosen || !due) return;
    create.mutate(
      actionProposal(action, {
        key: actionKey,
        owner: { userId: chosen.userId, name: chosen.name, side: chosen.side },
        dueAt: new Date(`${due}T12:00:00`).toISOString(),
      }),
      { onSuccess: (response) => onFiled(response.execution.id) },
    );
  };
  return (
    <form
      className="col-span-full flex flex-wrap items-end gap-2 border-border border-t pt-1.5"
      data-testid="live-chat-task-form"
      onSubmit={submit}
    >
      {owners.isLoading ? (
        <span className="h-8 text-[12px] text-muted-foreground leading-8">
          {copy.actions.ownersLoading}
        </span>
      ) : (
        <label className="grid gap-0.5 text-[11.5px] text-muted-foreground">
          {copy.actions.taskOwner}
          <select
            className={field}
            data-testid="live-chat-task-owner"
            onChange={(event) => setOwnerId(event.target.value)}
            value={chosen?.userId ?? ''}
          >
            {members.map((member) => (
              <option key={member.userId} value={member.userId}>
                {member.you ? copy.actions.you(member.name) : member.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="grid gap-0.5 text-[11.5px] text-muted-foreground">
        {copy.actions.taskDue}
        <input
          className={field}
          data-testid="live-chat-task-due"
          onChange={(event) => setDue(event.target.value)}
          required
          type="date"
          value={due}
        />
      </label>
      <button
        className={cn(BUTTON, PRIMARY, 'h-8')}
        data-testid="live-chat-task-create"
        disabled={!chosen || !due || create.isPending}
        type="submit"
      >
        {create.isPending ? copy.actions.sending : copy.actions.taskCreate}
      </button>
      {owners.isError ? (
        <p className="w-full text-[11.5px] text-destructive-ink" role="alert">
          {copy.actions.ownersFailed}
        </p>
      ) : null}
      {create.isError ? (
        <p className="w-full text-[11.5px] text-destructive-ink" role="alert">
          {copy.actions.failed}
        </p>
      ) : null}
    </form>
  );
}

function ActionRow({
  action,
  brandId,
  actionKey,
  onAsk,
}: {
  action: ChatAction;
  brandId: string;
  actionKey: string;
  onAsk?: AskFromChat;
}) {
  const copy = useChatCopy();
  const [taskOpen, setTaskOpen] = useState(false);
  const [filed, setFiled] = useState<string | null>(null);
  const isTask = action.kind === 'task';
  return (
    <li
      className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 rounded-lg border border-border bg-background px-2 py-1.5 max-sm:grid-cols-[auto_minmax(0,1fr)]"
      data-chat-action={action.priority}
      data-chat-action-kind={action.kind ?? 'untagged'}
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
      </div>
      <div className="max-sm:col-span-2 max-sm:grid">
        {!isTask ? (
          <PrepareButton action={action} onAsk={onAsk} />
        ) : filed ? (
          <button
            className={cn(BUTTON, QUIET, 'w-full')}
            data-testid="live-chat-action-send"
            onClick={() => openExecute(filed)}
            type="button"
          >
            <Check aria-hidden="true" />
            {copy.actions.sent}
            <ArrowUpRight aria-hidden="true" />
          </button>
        ) : (
          <button
            aria-expanded={taskOpen}
            className={cn(BUTTON, taskOpen ? QUIET : PRIMARY, 'w-full')}
            data-testid="live-chat-action-task"
            onClick={() => setTaskOpen((open) => !open)}
            type="button"
          >
            <ListChecks aria-hidden="true" />
            {copy.actions.createTask}
          </button>
        )}
      </div>
      {isTask && taskOpen && !filed ? (
        <TaskForm action={action} actionKey={actionKey} brandId={brandId} onFiled={setFiled} />
      ) : null}
    </li>
  );
}

export function ChatActions({
  actions,
  brandId,
  turnKey,
  onAsk,
}: {
  actions: readonly ChatAction[];
  brandId: string;
  /** The turn's own id: with the row's place it is the key a click files once. */
  turnKey: string;
  /** Sends the row's "prepare this change" to Jaina; without it a change row cannot ask. */
  onAsk?: AskFromChat;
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
          onAsk={onAsk}
        />
      ))}
    </ul>
  );
}
