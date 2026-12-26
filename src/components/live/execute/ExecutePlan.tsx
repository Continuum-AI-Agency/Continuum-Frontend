'use client';

// 2 · Plan de la semana: every task of the week with its owner (agency or client), its date and
// where it came from. The client's own rows are tinted. "+ Tarea" files a task (a one-step plan
// whose step is a human task) straight into the plan.

import type { Execution, ExecutionProposal } from '@continuum/contracts';
import { type FormEvent, useState } from 'react';
import { Calendar, CalendarCheck, CornerDownRight, Plus } from '@/components/icons';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useToastContext } from '@/components/ui/ToastProvider';
import { executeErrorOf, useCreateExecution } from './api';
import { useExecuteCopy, useExecuteLocale } from './copy';
import { shortDay } from './format';
import { type Audience, dueOf, isLate, taskOf, weekTasks } from './model';
import { InternalChip, Person, refusalText, SideBadge, StatusPill } from './parts';
import {
  EX_EMPTY,
  EX_LINK,
  EX_MOD,
  EX_SEC,
  EX_SH,
  EX_SH_COUNT,
  EX_SH_RIGHT,
  EX_SH_SUB,
  EX_SH_TITLE,
  EX_TABLE_HEAD,
  EX_TASK_GRID,
  exButton,
  exSectionIcon,
} from './styles';

const ROW_PHONE =
  '@max-[600px]/execute:grid-cols-[auto_minmax(0,1fr)_auto] @max-[600px]/execute:[grid-template-areas:"av_tt_st"_"av_due_due"]';

function TaskRow({
  execution,
  now,
  onOpen,
  onJump,
}: {
  execution: Execution;
  now: Date;
  onOpen: (id: string) => void;
  onJump: (section: string) => void;
}) {
  const copy = useExecuteCopy();
  const locale = useExecuteLocale();
  const task = taskOf(execution);
  const side = task?.owner.side ?? 'team';
  const owner = task?.owner.name ?? copy.origin[execution.source];
  const late = isLate(execution, now);
  const due = shortDay(dueOf(execution), locale);
  const done = execution.status === 'done';
  const where = execution.category === 'client_blocker' ? 'execute-falta' : 'execute-acciones';
  return (
    <div
      className={`${EX_TASK_GRID} ${ROW_PHONE} border-t border-[var(--live-chrome-line)] px-[12px] py-[10px] first:border-t-0 ${
        side === 'client'
          ? 'bg-[linear-gradient(90deg,var(--live-chrome-teal-soft),transparent_40%)]'
          : ''
      }`}
      data-testid="execute-task"
      data-side={side}
      data-execution-id={execution.id}
    >
      <span className="inline-flex w-[96px] min-w-0 items-center gap-[6px] whitespace-nowrap @max-[600px]/execute:w-auto @max-[600px]/execute:self-start @max-[600px]/execute:[grid-area:av]">
        <Person name={owner} side={side} small={false} />
        <span className="@max-[600px]/execute:hidden">
          <SideBadge side={side} />
        </span>
      </span>
      <div className="grid min-w-0 gap-[2px] @max-[600px]/execute:[grid-area:tt]">
        <button
          type="button"
          className={`cursor-pointer truncate border-0 bg-transparent p-0 text-left leading-[1.35] font-semibold ${
            done ? 'text-[var(--live-chrome-ink-muted)]' : 'text-[var(--live-chrome-ink)]'
          } hover:underline`}
          onClick={() => onOpen(execution.id)}
          data-testid="execute-task-open"
        >
          {execution.title}
        </button>
        <span className="flex min-w-0 flex-wrap items-center gap-x-[8px] gap-y-[4px] text-[11px] text-[var(--live-chrome-ink-muted)]">
          {task?.owner.name ?? null}
          <InternalChip execution={execution} />
          <button
            type="button"
            className={`${EX_LINK} whitespace-normal`}
            onClick={() => onJump(where)}
          >
            <CornerDownRight aria-hidden="true" />
            {copy.cameFrom(copy.origin[execution.source])}
          </button>
        </span>
      </div>
      <span
        className={`inline-flex items-center gap-[4px] whitespace-nowrap text-[11.5px] tabular-nums [&_svg]:size-[13px] [&_svg]:stroke-[1.75] @max-[600px]/execute:[grid-area:due] ${
          late
            ? 'font-semibold text-[var(--live-chrome-bad)]'
            : 'text-[var(--live-chrome-ink-muted)]'
        }`}
      >
        <Calendar aria-hidden="true" />
        {late ? copy.late(due) : due}
      </span>
      <span className="justify-self-end @max-[600px]/execute:self-start @max-[600px]/execute:[grid-area:st]">
        <StatusPill
          status={execution.status}
          {...(execution.status === 'failed' || (late && execution.status !== 'done')
            ? { label: copy.blocked, status: 'failed' as const }
            : {})}
        />
      </span>
    </div>
  );
}

function NewTaskDialog({
  brandId,
  open,
  onOpenChange,
}: {
  brandId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const copy = useExecuteCopy();
  const toast = useToastContext();
  const create = useCreateExecution(brandId);
  const [title, setTitle] = useState('');
  const [owner, setOwner] = useState('');
  const [side, setSide] = useState<'team' | 'client'>('team');
  const [due, setDue] = useState('');
  const [detail, setDetail] = useState('');
  const field =
    'h-[32px] w-full rounded-[7px] border border-[var(--live-chrome-line)] bg-[var(--live-chrome-app)] px-[9px] text-[12.5px] text-[var(--live-chrome-ink)] outline-none focus-visible:border-[var(--live-chrome-accent)]';
  const ready = title.trim() && owner.trim() && due && detail.trim();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!ready) return;
    const dueAt = new Date(`${due}T12:00:00`).toISOString();
    const proposal: ExecutionProposal = {
      title: title.trim(),
      source: 'manual',
      category: side === 'client' ? 'client_blocker' : 'weekly_task',
      steps: [
        {
          title: title.trim(),
          params: {
            kind: 'human_task',
            owner: { userId: null, name: owner.trim(), side },
            dueAt,
            instructions: detail.trim(),
          },
        },
      ],
      idempotencyKey: crypto.randomUUID(),
    };
    create.mutate(proposal, {
      onSuccess: () => {
        toast?.show({ title: copy.done.taskCreated, variant: 'success' });
        setTitle('');
        setOwner('');
        setDue('');
        setDetail('');
        onOpenChange(false);
      },
      onError: (error) =>
        toast?.show({ title: refusalText(executeErrorOf(error), error, copy), variant: 'error' }),
    });
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md" data-testid="execute-new-task">
        <DialogHeader>
          <DialogTitle>{copy.newTask.title}</DialogTitle>
          <DialogDescription>{copy.planSub}</DialogDescription>
        </DialogHeader>
        <form className="grid gap-[10px] text-[12.5px]" onSubmit={submit}>
          <label className="grid gap-[4px]">
            {copy.newTask.name}
            <input
              className={field}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={200}
            />
          </label>
          <label className="grid gap-[4px]">
            {copy.newTask.owner}
            <input
              className={field}
              value={owner}
              onChange={(e) => setOwner(e.target.value)}
              maxLength={120}
            />
          </label>
          <fieldset className="grid gap-[4px]">
            <legend className="mb-[4px]">{copy.newTask.side}</legend>
            <div className="flex gap-[6px]">
              {(['team', 'client'] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={side === value}
                  className={exButton(side === value ? 'soft' : 'plain')}
                  onClick={() => setSide(value)}
                >
                  {value === 'client' ? copy.sideClient : copy.sideTeam}
                </button>
              ))}
            </div>
          </fieldset>
          <label className="grid gap-[4px]">
            {copy.newTask.due}
            <input
              className={field}
              type="date"
              value={due}
              onChange={(e) => setDue(e.target.value)}
            />
          </label>
          <label className="grid gap-[4px]">
            {copy.newTask.instructions}
            <textarea
              className={`${field} h-[72px] py-[6px]`}
              value={detail}
              onChange={(e) => setDetail(e.target.value)}
              maxLength={2000}
            />
          </label>
          <div className="flex justify-end gap-[6px]">
            <button type="button" className={exButton('quiet')} onClick={() => onOpenChange(false)}>
              {copy.cancel}
            </button>
            <button type="submit" className={exButton('pri')} disabled={!ready || create.isPending}>
              {copy.newTask.create}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function ExecutePlan({
  brandId,
  executions,
  audience,
  canPropose,
  now,
  onOpen,
  onJump,
}: {
  brandId: string;
  executions: readonly Execution[];
  audience: Audience;
  canPropose: boolean;
  now: Date;
  onOpen: (id: string) => void;
  onJump: (section: string) => void;
}) {
  const copy = useExecuteCopy();
  const [adding, setAdding] = useState(false);
  const tasks = weekTasks(executions, audience);
  return (
    <section className={EX_SEC} id="execute-plan" data-testid="execute-plan">
      <div className={EX_SH}>
        <h3 className={EX_SH_TITLE}>
          <span className={exSectionIcon()}>
            <CalendarCheck aria-hidden="true" />
          </span>
          {copy.plan}
        </h3>
        <span className={EX_SH_COUNT}>{tasks.length}</span>
        <span className={EX_SH_SUB}>{copy.planSub}</span>
        {canPropose ? (
          <div className={EX_SH_RIGHT}>
            <button
              type="button"
              className={exButton('plain')}
              onClick={() => setAdding(true)}
              data-testid="execute-add-task"
            >
              <Plus aria-hidden="true" />
              {copy.addTask}
            </button>
          </div>
        ) : null}
      </div>
      <div className={EX_MOD}>
        <div
          className={`${EX_TASK_GRID} ${EX_TABLE_HEAD} gap-[10px] px-[12px] py-[7px] @max-[600px]/execute:hidden`}
        >
          <span className="w-[96px]">{copy.planOwner}</span>
          <span>{copy.planTask}</span>
          <span>{copy.planDate}</span>
          <span className="w-[78px]">{copy.planStatus}</span>
        </div>
        {tasks.length === 0 ? (
          <p className={EX_EMPTY}>{copy.planEmpty}</p>
        ) : (
          tasks.map((execution) => (
            <TaskRow
              key={execution.id}
              execution={execution}
              now={now}
              onOpen={onOpen}
              onJump={onJump}
            />
          ))
        )}
      </div>
      {canPropose ? (
        <NewTaskDialog brandId={brandId} open={adding} onOpenChange={setAdding} />
      ) : null}
    </section>
  );
}
