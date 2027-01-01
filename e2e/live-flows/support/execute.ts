import type { Execution, ExecutionListView, ExecutionStep } from '@continuum/contracts';
import {
  execution,
  listResponse,
  step,
} from '../../../src/components/live/execute/__fixtures__/executions';
import type { LiveFlow } from '../fixtures';
import type { ExecuteViews } from '../mock/scenarios';

// The Backend's Ejecutar routes for one test, with state: a plan approved here reads back approved,
// an undone one reads back undone, in the list views and in the one-Execution read the chat card
// polls. A test decides what «Aplicar» answers (`onApprove`) and may hold it (`gate`), so each state
// of the card can be looked at before the next one lands. Invented data only.

const ACCESS = { canApprove: true, canPropose: true };
const EXECUTIONS = '/api/live/execute/executions';

const at = () => new Date().toISOString();

/** A one-step plan on Meta: the prospecting campaign's daily budget from $400.00 to $500.00. */
export function budgetPlan(id: string, brandId: string): Execution {
  return {
    ...execution({
      id,
      brandId,
      title: 'Subir el presupuesto de prospección a $500 por día',
      summary: 'Un paso, en la campaña de prospección.',
      language: 'es',
      steps: [
        step({
          id: `${id.slice(0, -4)}5e01`,
          title: 'Subir el presupuesto diario',
          changeClass: 'reversible',
          undo: { available: true, reason: null },
          diff: {
            target: {
              platform: 'meta',
              level: 'campaign',
              id: 'c-1',
              name: 'DEMO_PROSPECCION',
              currency: 'MXN',
            },
            rows: [{ field: 'daily_budget', label: 'daily_budget', before: 40_000, after: 50_000 }],
          },
        }),
      ],
      expectedImpact: { text: '+12 resultados por semana', metric: 'results', better: 'up' },
    }),
    brandId,
  };
}

/** Approved and running: the write is on its way to Meta. */
export function runningOf(plan: Execution): Execution {
  return {
    ...plan,
    status: 'running',
    executedAt: at(),
    steps: plan.steps.map((s): ExecutionStep => ({ ...s, status: 'running', startedAt: at() })),
  };
}

/** Meta answered the write; the read-back has not landed yet. */
export function writtenOf(plan: Execution): Execution {
  return {
    ...plan,
    status: 'running',
    steps: plan.steps.map(
      (s): ExecutionStep => ({
        ...s,
        status: 'done',
        attempts: 1,
        result: { summary: 'Aplicado.', platformRef: 'c-1', at: at() },
        finishedAt: at(),
      }),
    ),
  };
}

/** Done and read back on Meta: the value Meta holds is the one asked for. */
export function appliedOf(plan: Execution): Execution {
  const now = at();
  return {
    ...plan,
    status: 'done',
    steps: plan.steps.map(
      (s): ExecutionStep => ({
        ...s,
        status: 'done',
        attempts: 1,
        result: {
          summary: 'Aplicado.',
          platformRef: 'c-1',
          at: now,
          verified: {
            at: now,
            method: 'platform_read',
            matched: true,
            rows: [
              { field: 'daily_budget', label: 'daily_budget', expected: 50_000, actual: 50_000 },
            ],
          },
        },
        finishedAt: now,
      }),
    ),
  };
}

/** Done as the write says, but the read-back does not confirm it (or never came). */
export function unconfirmedOf(plan: Execution, matched: false | null): Execution {
  const now = at();
  return {
    ...plan,
    status: 'done',
    steps: plan.steps.map(
      (s): ExecutionStep => ({
        ...s,
        status: 'done',
        attempts: 1,
        result: {
          summary: 'Aplicado.',
          platformRef: 'c-1',
          at: now,
          ...(matched === false
            ? {
                verified: {
                  at: now,
                  method: 'platform_read' as const,
                  matched: false,
                  rows: [
                    {
                      field: 'daily_budget',
                      label: 'daily_budget',
                      expected: 50_000,
                      actual: 40_000,
                    },
                  ],
                },
              }
            : {}),
        },
        finishedAt: now,
      }),
    ),
  };
}

/** Undone; with `reread`, Meta was read again and holds the old value (what «Deshecho» needs). */
export function undoneOf(plan: Execution, reread = true): Execution {
  const now = at();
  return {
    ...plan,
    status: 'undone',
    steps: plan.steps.map(
      (s): ExecutionStep => ({
        ...s,
        status: 'undone',
        result: {
          summary: 'Deshecho.',
          platformRef: 'c-1',
          at: now,
          ...(s.result?.verified ? { verified: s.result.verified } : {}),
          ...(reread
            ? {
                undoVerified: {
                  at: now,
                  method: 'platform_read' as const,
                  matched: true,
                  rows: [
                    {
                      field: 'daily_budget',
                      label: 'daily_budget',
                      expected: 40_000,
                      actual: 40_000,
                    },
                  ],
                },
              }
            : {}),
        },
      }),
    ),
  };
}

/** A promise a test opens when it wants the next answer to land. */
export class Gate {
  private opened!: () => void;
  readonly promise = new Promise<void>((resolve) => {
    this.opened = resolve;
  });
  open() {
    this.opened();
  }
}

type Change = (current: Execution, body: Record<string, unknown>) => Execution;

export class ExecuteBackend {
  private readonly byId = new Map<string, Execution>();
  private readonly views: Record<ExecutionListView, string[]>;
  /** What «Aplicar» / «Aprobar y ejecutar» answers; the default is applied and read back. */
  onApprove: Change = (current, body) =>
    body.execute === false ? { ...current, status: 'scheduled' } : appliedOf(current);
  /** What the one-Execution read answers while it is polled; the default is the current state. */
  onRead: (current: Execution) => Execution = (current) => current;
  onUndo: Change = (current) => undoneOf(current);
  /** Held until a test opens it (the card's «Aplicando…» while the write runs). */
  approveGate: Gate | null = null;
  readonly approvals: Array<{ id: string; body: Record<string, unknown> }> = [];
  readonly undos: string[] = [];
  readonly completions: string[] = [];

  constructor(live: LiveFlow, views: Partial<ExecuteViews> = {}, extra: Execution[] = []) {
    this.views = { active: [], history: [], week: [], blockers: [] };
    for (const [view, list] of Object.entries(views) as Array<[ExecutionListView, Execution[]]>) {
      this.views[view] = list.map((one) => one.id);
      for (const one of list) this.byId.set(one.id, one);
    }
    for (const one of extra) this.byId.set(one.id, one);
    this.install(live);
  }

  get(id: string): Execution {
    const found = this.byId.get(id);
    if (!found) throw new Error(`live-flows: no execution ${id}`);
    return found;
  }

  set(next: Execution) {
    this.byId.set(next.id, next);
  }

  private reply(execution: Execution) {
    return { execution, events: [], access: ACCESS };
  }

  private install(live: LiveFlow) {
    live.answer({
      method: 'GET',
      path: EXECUTIONS,
      answer: (request) => {
        const view = (request.url.searchParams.get('view') ?? 'active') as ExecutionListView;
        return listResponse(
          view,
          this.views[view].map((id) => this.get(id)),
          ACCESS,
        );
      },
    });
    live.answer({
      method: 'GET',
      path: /^\/api\/live\/execute\/executions\/(?!team)[^/?]+(\?|$)/,
      answer: (request) => {
        const id = request.url.pathname.split('/').pop() ?? '';
        const next = this.onRead(this.get(id));
        this.set(next);
        return this.reply(next);
      },
    });
    live.answer({
      method: 'POST',
      path: /^\/api\/live\/execute\/executions\/[^/]+\/approve(\?|$)/,
      answer: async (request, body) => {
        const id = request.url.pathname.split('/').at(-2) ?? '';
        this.approvals.push({ id, body });
        if (this.approveGate) await this.approveGate.promise;
        const next = this.onApprove(this.get(id), body);
        this.set(next);
        return this.reply(next);
      },
    });
    live.answer({
      method: 'POST',
      path: /^\/api\/live\/execute\/executions\/[^/]+\/undo(\?|$)/,
      answer: (request, body) => {
        const id = request.url.pathname.split('/').at(-2) ?? '';
        this.undos.push(id);
        const next = this.onUndo(this.get(id), body);
        this.set(next);
        return this.reply(next);
      },
    });
    live.answer({
      method: 'POST',
      path: /^\/api\/live\/execute\/executions\/[^/]+\/steps\/[^/]+\/complete(\?|$)/,
      answer: (request) => {
        const parts = request.url.pathname.split('/');
        const id = parts.at(-4) ?? '';
        const stepId = parts.at(-2) ?? '';
        this.completions.push(stepId);
        const current = this.get(id);
        const steps = current.steps.map(
          (s): ExecutionStep => (s.id === stepId ? { ...s, status: 'done', finishedAt: at() } : s),
        );
        const next: Execution = {
          ...current,
          steps,
          status: steps.every((s) => s.status === 'done') ? 'done' : current.status,
        };
        this.set(next);
        return this.reply(next);
      },
    });
  }
}
