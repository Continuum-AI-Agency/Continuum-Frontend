// Ejecutar's sections, from the Backend's four views (active, history, week, blockers), as pure
// functions the tab, its count and the tests share:
//
//   Acciones          the brand's changes (category `change`) on a board: Pendiente (draft,
//                     pending approval), Programado, En curso (running, failed), Hecho (done,
//                     undone) — the history's read-only mirrors (decided Recommended actions, the
//                     Optimizer's automatic changes) land in Hecho.
//   Plan de la semana the week's tasks (weekly_task, client_blocker), each with its owner.
//   Lanzamientos      open launches with their preflight, one line per check; "Lanzar" only when
//                     no check is yellow or red.
//   Qué falta         the blockers view: what the client still owes.
//   ¿Funcionó?        done Executions with their 7- and 14-day measurements.
//
// The client view hides what is internal to the agency: the Optimizer's own changes.

import {
  EXECUTION_ACTIVE_STATUSES,
  type Execution,
  type ExecutionCheck,
  type ExecutionMeasurement,
  type ExecutionStep,
  executionSettledNoteOf,
  type HumanTaskParams,
  isPlannerFixStep,
} from '@continuum/contracts';
import type { ExecuteCopy, ExecuteLocale } from './copy';

export type BoardColumn = 'pending' | 'scheduled' | 'running' | 'done';
export const BOARD_COLUMNS: readonly BoardColumn[] = ['pending', 'scheduled', 'running', 'done'];

const DAY_MS = 86_400_000;

/** The Optimizer's own adjustments, which carry the «Interno» chip. */
export const isInternal = (execution: Pick<Execution, 'source'>) =>
  execution.source === 'optimizer';

type Listed = Pick<Execution, 'status'> & { approval?: Pick<Execution['approval'], 'discardedAt'> };

/** Still moving: an active status, and nobody set it aside (discarded, expired, replaced). */
export const isOpen = (execution: Listed) =>
  EXECUTION_ACTIVE_STATUSES.includes(execution.status) && !execution.approval?.discardedAt;

/** A plan set aside (history's `settled=1`: expired, replaced, no longer applies) lands in Hecho. */
export function boardColumnOf(execution: Listed): BoardColumn {
  if (execution.approval?.discardedAt) return 'done';
  switch (execution.status) {
    case 'draft':
    case 'pending_approval':
      return 'pending';
    case 'scheduled':
      return 'scheduled';
    case 'running':
    case 'failed':
      return 'running';
    default:
      return 'done';
  }
}

/** Each Execution once, the first read winning (active before history). */
export function uniqueById(...lists: ReadonlyArray<readonly Execution[] | undefined>): Execution[] {
  const seen = new Set<string>();
  const out: Execution[] = [];
  for (const list of lists)
    for (const execution of list ?? []) {
      if (seen.has(execution.id)) continue;
      seen.add(execution.id);
      out.push(execution);
    }
  return out;
}

/** Hecho keeps the week's done items, and at least the three most recent ones. */
export const DONE_ON_BOARD = 3;

export function boardOf(
  executions: readonly Execution[],
  now: Date = new Date(),
  source: Execution['source'] | null = null,
): Record<BoardColumn, Execution[]> {
  const board: Record<BoardColumn, Execution[]> = {
    pending: [],
    scheduled: [],
    running: [],
    done: [],
  };
  for (const execution of executions) {
    if (execution.category !== 'change') continue;
    if (source && execution.source !== source) continue;
    board[boardColumnOf(execution)].push(execution);
  }
  const doneAt = (e: Execution) => Date.parse(e.executedAt ?? e.updatedAt);
  const weekStart = weekOf(now).from.getTime();
  const done = [...board.done].sort((a, b) => doneAt(b) - doneAt(a));
  const thisWeek = done.filter((e) => doneAt(e) >= weekStart).length;
  board.done = done.slice(0, Math.max(DONE_ON_BOARD, thisWeek));
  return board;
}

/** The person a task is for (its first human task step), when it has one. */
export function taskOf(execution: Pick<Execution, 'steps'>): HumanTaskParams | null {
  for (const step of execution.steps) if (step.params.kind === 'human_task') return step.params;
  return null;
}

/**
 * A chat action filed before the card applied changes (spec 2026-12-25 §2): a lone task from the
 * chat with nobody's id on it. The rows stay as they are (owner, 2026-12-28: shown differently,
 * never rewritten); the board says what each one is. A task that reads as a platform change did
 * not happen — it asks Jaina again; any other one asks for its person.
 */
export type LegacyChatTask = 'asks_change' | 'needs_owner';

const CHANGE_WORDS =
  /(?<!\p{L})(pausar|pausa|pause|reactivar|activar|bajar|baja|subir|sube|aumentar|aumenta|reducir|reduce|recortar|presupuesto|puja|budget|bid|raise|lower|increase|decrease)(?!\p{L})/iu;

const OPEN_STATUSES: readonly Execution['status'][] = [
  'draft',
  'pending_approval',
  'scheduled',
  'running',
];

export function legacyChatTaskOf(
  execution: Pick<Execution, 'source' | 'status' | 'steps' | 'title'>,
): LegacyChatTask | null {
  if (execution.source !== 'live_chat' || !OPEN_STATUSES.includes(execution.status)) return null;
  const [only, ...more] = execution.steps;
  if (!only || more.length > 0 || only.params.kind !== 'human_task') return null;
  if (only.params.owner.userId !== null) return null;
  return CHANGE_WORDS.test(execution.title) ? 'asks_change' : 'needs_owner';
}

export function weekTasks(executions: readonly Execution[]): Execution[] {
  return executions
    .filter((e) => e.category === 'weekly_task' || e.category === 'client_blocker')
    .sort((a, b) => dueOf(a).localeCompare(dueOf(b)));
}

/** When a task is due: its owner's date, else when it is scheduled, else when it was filed. */
export function dueOf(execution: Execution): string {
  return taskOf(execution)?.dueAt ?? execution.scheduledFor ?? execution.createdAt;
}

export const isLate = (execution: Execution, now: Date) =>
  !['done', 'undone'].includes(execution.status) && Date.parse(dueOf(execution)) < now.getTime();

export function launchesOf(executions: readonly Execution[]): Execution[] {
  return executions.filter((e) => e.category === 'launch' && isOpen(e));
}

/** The preflight checks the launch card lists first, in the mockup's order. */
export const LAUNCH_CHECK_ORDER: readonly ExecutionCheck['key'][] = [
  'naming',
  'budget',
  'pixel',
  'utm',
  'dates',
  'voice',
  'format',
  'module_lock',
  'access',
  'credits',
];

const SEVERITY: Record<ExecutionCheck['status'], number> = {
  skipped: 0,
  green: 1,
  yellow: 2,
  red: 3,
};

/** One line per check key, the worst status across the plan's steps winning. */
export function launchChecks(execution: Pick<Execution, 'checks'>): ExecutionCheck[] {
  const byKey = new Map<ExecutionCheck['key'], ExecutionCheck>();
  for (const check of execution.checks) {
    const held = byKey.get(check.key);
    if (!held || SEVERITY[check.status] > SEVERITY[held.status]) byKey.set(check.key, check);
  }
  return LAUNCH_CHECK_ORDER.flatMap((key) => {
    const check = byKey.get(key);
    return check ? [check] : [];
  });
}

/** The checks still in the way of "Lanzar": every yellow or red one. */
export const missingChecks = (checks: readonly ExecutionCheck[]) =>
  checks.filter((check) => check.status === 'yellow' || check.status === 'red').length;

export function blockersOf(executions: readonly Execution[]): Execution[] {
  return executions.filter((e) => isOpen(e));
}

export type Measured = {
  execution: Execution;
  at7: ExecutionMeasurement | null;
  at14: ExecutionMeasurement | null;
  verdict: ExecutionMeasurement['verdict'];
  /** The figure before the change (either measurement holds it). */
  before: number | null;
};

export function measuredOf(executions: readonly Execution[]): Measured[] {
  return executions
    .filter((e) => e.status === 'done' && e.measurements.length > 0)
    .map((execution) => {
      const at7 = execution.measurements.find((m) => m.horizonDays === 7) ?? null;
      const at14 = execution.measurements.find((m) => m.horizonDays === 14) ?? null;
      return {
        execution,
        at7,
        at14,
        verdict: at14?.verdict ?? at7?.verdict ?? null,
        before: at7?.before ?? at14?.before ?? null,
      };
    });
}

/** Monday 00:00 to Sunday of the week `now` is in (UTC days, as the Backend's week view). */
export function weekOf(now: Date): { from: Date; to: Date } {
  const day = (now.getUTCDay() + 6) % 7;
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - day));
  return { from, to: new Date(from.getTime() + 6 * DAY_MS) };
}

export const daysSince = (iso: string, now: Date) =>
  Math.max(0, Math.floor((now.getTime() - Date.parse(iso)) / DAY_MS));

/** Whether a done Execution still has a step that can be taken back. */
export const canUndo = (execution: Pick<Execution, 'steps' | 'readOnly'>) =>
  !execution.readOnly &&
  execution.steps.some((step) => step.status === 'done' && step.undo.available);

export type ExecuteSummary = {
  /** Still to close: every open item. */
  open: number;
  /** Pending, scheduled or running. */
  todo: number;
  doneThisWeek: number;
  undoableThisWeek: number;
  waiting: number;
  oldestWaitingDays: number | null;
  worked: number;
  measured14: number;
};

export function summaryOf(
  reads: {
    active: readonly Execution[];
    history: readonly Execution[];
    blockers: readonly Execution[];
  },
  now: Date,
): ExecuteSummary {
  const active = reads.active.filter(isOpen);
  const history = reads.history;
  const blockers = blockersOf(reads.blockers);
  const { from } = weekOf(now);
  const doneThisWeek = history.filter(
    (e) => e.status === 'done' && Date.parse(e.executedAt ?? e.updatedAt) >= from.getTime(),
  );
  const measured = measuredOf(reads.history).filter((m) => m.at14?.verdict);
  const oldest = blockers.reduce<number | null>((max, e) => {
    const days = daysSince(e.createdAt, now);
    return max === null || days > max ? days : max;
  }, null);
  return {
    open: active.length,
    todo: active.filter((e) => e.status !== 'draft').length,
    doneThisWeek: doneThisWeek.length,
    undoableThisWeek: doneThisWeek.filter(canUndo).length,
    waiting: blockers.length,
    oldestWaitingDays: oldest,
    worked: measured.filter((m) => m.at14?.verdict === 'worked').length,
    measured14: measured.length,
  };
}

/** The tab's count: the open items. */
export function openCount(executions: readonly Execution[] | undefined) {
  return (executions ?? []).filter(isOpen).length;
}

/** Initials for an avatar: "Ana R." → "AR". */
export function initialsOf(name: string | null | undefined): string {
  const words = (name ?? '').trim().split(/\s+/).filter(Boolean);
  const letters = words
    .slice(0, 2)
    .map((word) => word[0] ?? '')
    .join('');
  return letters.toUpperCase() || '·';
}

/**
 * A person as the board names them: first name and the initial of the last, "Ana Rodríguez" →
 * "Ana R.". Null for an empty name or an address, which is never shown as a name.
 */
export function shortNameOf(name: string | null | undefined): string | null {
  const words = (name ?? '').trim().split(/\s+/).filter(Boolean);
  const [first] = words;
  if (!first || words.some((word) => word.includes('@'))) return null;
  const last = words.length > 1 ? words[words.length - 1] : undefined;
  const initial = last ? Array.from(last)[0]?.toLocaleUpperCase() : undefined;
  return initial ? `${first} ${initial}.` : first;
}

/**
 * Why a plan set aside left, in one line: «Venció…», «Reemplazada…» or «Ya no aplica…» when it left
 * by itself; «Descartado por Ana R.» when a person discarded it and the server names them; today's
 * «Este plan se descartó: no se aplica.» otherwise. Null for a plan still open.
 */
export function setAsideLineOf(
  execution: Pick<Execution, 'approval'>,
  locale: ExecuteLocale,
  copy: Pick<ExecuteCopy, 'discardedBy' | 'error'>,
): string | null {
  if (!execution.approval.discardedAt) return null;
  const settled = executionSettledNoteOf(execution, locale);
  if (settled) return settled;
  const who = shortNameOf(execution.approval.discardedByName);
  return who ? copy.discardedBy(who) : copy.error.discarded;
}

/** A change between two figures, as a signed percentage (null when it cannot be told). */
export function changePercent(before: number | null, after: number | null): number | null {
  if (before === null || after === null || before === 0) return null;
  return Math.round(((after - before) / Math.abs(before)) * 100);
}


/**
 * The check's name as a person reads it: a planner fix's `format` check is the planner's, except on
 * a fix that is itself a format choice, where `format` is the format.
 */
export function checkNameKeyOf(
  check: Pick<ExecutionCheck, 'key' | 'stepId'>,
  steps: readonly Pick<ExecutionStep, 'id' | 'params'>[],
): ExecutionCheck['key'] {
  if (check.key !== 'format' || !check.stepId) return check.key;
  const params = steps.find((step) => step.id === check.stepId)?.params;
  if (!params || !isPlannerFixStep(params)) return check.key;
  return params.kind === 'organic' && params.op === 'format_choice' ? 'format' : 'planner';
}
