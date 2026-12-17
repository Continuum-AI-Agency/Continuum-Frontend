'use client';

import {
  type AgentPlanStep,
  type AgentSpendMode,
  type AgentTurnPlan,
  CANVAS_RUN_CONFIRM_THRESHOLD_MINOR,
  type CanvasRunStartResponse,
} from '@continuum/contracts';
import { useTranslations as useUiTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';
import { CircleAlert, PenLine, Play, Plus } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { agentRunDecision } from '@/StudioCanvas/components/agent/agentPanel';
import { QuoteBreakdown, useBilledMoney } from '@/StudioCanvas/components/publish/QuoteBreakdown';
import { quoteCanvasRun, useCanvasRun } from '@/StudioCanvas/hooks/useCanvasRun';
import { useAgentPanelStore } from '@/StudioCanvas/stores/useAgentPanelStore';
import type { ComposerRunRequest } from './useCanvasComposer';

// The agent panel inside the composer (plan 073, 3f): the turn's plan, the Assist/Auto spend
// mode, and the pending card for a run the agent asked for. The agent never spends: the card
// prices its nodes with the canvas-run quote, and the mode decides who says yes.

type Quoted = Extract<CanvasRunStartResponse, { status: 'quoted' }>;

const STEP_ICON: Record<AgentPlanStep['action'], typeof Plus> = {
  add: Plus,
  change: PenLine,
  run: Play,
};

export function AgentPlan({ plan }: { plan: AgentTurnPlan | null }) {
  const translateUi = useUiTranslations('studio');
  if (!plan) return null;
  const actionLabel: Record<AgentPlanStep['action'], string> = {
    add: translateUi('agentPlanAdd'),
    change: translateUi('agentPlanChange'),
    run: translateUi('agentPlanRun'),
  };

  return (
    <section
      aria-label={translateUi('agentPlanTitle')}
      data-testid="agent-plan"
      className="grid gap-1"
    >
      <p className="text-xs font-medium text-muted-foreground">{translateUi('agentPlanTitle')}</p>
      <ol className="grid gap-0.5">
        {plan.steps.map((step, index) => {
          const Icon = STEP_ICON[step.action];
          return (
            // biome-ignore lint/suspicious/noArrayIndexKey: a plan's steps never reorder.
            <li key={index} className="flex items-start gap-2 text-xs">
              <Icon className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden />
              <span className="sr-only">{actionLabel[step.action]}: </span>
              <span className="min-w-0 flex-1 text-foreground">{step.label}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export function AgentModeToggle() {
  const translateUi = useUiTranslations('studio');
  const money = useBilledMoney();
  const mode = useAgentPanelStore((state) => state.mode);
  const setMode = useAgentPanelStore((state) => state.setMode);
  const options: Array<{ value: AgentSpendMode; label: string; hint: string }> = [
    {
      value: 'assist',
      label: translateUi('agentModeAssist'),
      hint: translateUi('agentModeAssistHint'),
    },
    {
      value: 'auto',
      label: translateUi('agentModeAuto'),
      hint: translateUi('agentModeAutoHint', {
        threshold: money(CANVAS_RUN_CONFIRM_THRESHOLD_MINOR),
      }),
    },
  ];

  return (
    <div
      role="radiogroup"
      aria-label={translateUi('agentModeLabel')}
      data-testid="agent-mode"
      className="flex h-8 shrink-0 items-center rounded-md border p-0.5"
    >
      {options.map((option) => (
        // biome-ignore lint/a11y/useSemanticElements: a two-option segmented control, styled as buttons.
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={mode === option.value}
          title={option.hint}
          onClick={() => setMode(option.value)}
          className={cn(
            'h-full rounded-[5px] px-2 text-xs transition-colors focus-visible:outline-2 focus-visible:outline-ring',
            mode === option.value
              ? 'bg-secondary text-foreground'
              : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

type CardState =
  | { kind: 'pricing' }
  | { kind: 'pending'; quoted: Quoted; confirmToken?: string }
  | { kind: 'failed' };

/**
 * The run the agent asked for. Priced on mount; Auto starts what needs no confirm, everything
 * else waits here for ⌘Enter (approve) or Esc (cancel). `onResolve` records the outcome on the
 * turn, so the card prices and starts a run at most once.
 */
export function AgentRunCard({
  request,
  onResolve,
}: {
  request: ComposerRunRequest;
  onResolve: (outcome: NonNullable<ComposerRunRequest['outcome']>) => void;
}) {
  const translateUi = useUiTranslations('studio');
  const money = useBilledMoney();
  const { start } = useCanvasRun();
  const [state, setState] = useState<CardState>({ kind: 'pricing' });
  const [busy, setBusy] = useState(false);
  const { nodeIds, outcome } = request;
  // The parent passes a fresh closure every render; pricing must not restart for it.
  const resolveRef = useRef(onResolve);
  resolveRef.current = onResolve;
  const resolve = useCallback(
    (next: NonNullable<ComposerRunRequest['outcome']>) => resolveRef.current(next),
    [],
  );

  useEffect(() => {
    if (outcome) return;
    let cancelled = false;
    quoteCanvasRun({ nodeIds })
      .then(async (quoted) => {
        if (cancelled) return;
        const decision = agentRunDecision(useAgentPanelStore.getState().mode, quoted);
        if (decision.kind === 'nothing') return resolve('cancelled');
        if (decision.kind === 'start') {
          await start({ nodeIds });
          return resolve('started');
        }
        setState({
          kind: 'pending',
          quoted: quoted as Quoted,
          ...(decision.confirmToken ? { confirmToken: decision.confirmToken } : {}),
        });
      })
      .catch(() => {
        if (!cancelled) setState({ kind: 'failed' });
      });
    return () => {
      cancelled = true;
    };
  }, [nodeIds, outcome, resolve, start]);

  const approve = useCallback(async () => {
    if (state.kind !== 'pending' || busy) return;
    setBusy(true);
    try {
      await start({ nodeIds, ...(state.confirmToken ? { confirmToken: state.confirmToken } : {}) });
      resolve('started');
    } finally {
      setBusy(false);
    }
  }, [busy, nodeIds, resolve, start, state]);

  const pending = !outcome && state.kind === 'pending';
  useEffect(() => {
    if (!pending) return;
    // Capture phase: the prompt box submits on Enter and other surfaces close on Esc, and
    // while a spend waits on the person these two keys belong to it.
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        event.stopPropagation();
        void approve();
      } else if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        resolve('cancelled');
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [pending, approve, resolve]);

  if (outcome) {
    return (
      <p className="text-xs text-muted-foreground" data-testid="agent-run-settled">
        {outcome === 'started' ? translateUi('agentRunStarted') : translateUi('agentRunCancelled')}
      </p>
    );
  }
  if (state.kind === 'pricing') {
    return (
      <p className="text-xs text-muted-foreground" data-testid="agent-run-pricing">
        {translateUi('agentRunPricing')}
      </p>
    );
  }
  if (state.kind === 'failed') {
    return (
      <p
        className="flex items-center gap-1.5 text-xs text-destructive"
        data-testid="agent-run-failed"
      >
        <CircleAlert className="size-3.5" aria-hidden />
        {translateUi('agentRunFailed')}
      </p>
    );
  }

  const { quote } = state.quoted;
  return (
    <section
      aria-label={translateUi('agentRunPendingTitle', { count: nodeIds.length })}
      data-testid="agent-run-pending"
      className="grid gap-2 rounded-lg border bg-background p-2.5"
    >
      <div className="grid gap-0.5">
        <p className="text-sm font-medium text-foreground">
          {translateUi('agentRunPendingTitle', { count: nodeIds.length })}
        </p>
        <p className="text-xs text-muted-foreground">
          {state.confirmToken
            ? translateUi('agentRunWhyOver', {
                threshold: money(CANVAS_RUN_CONFIRM_THRESHOLD_MINOR),
              })
            : translateUi('agentRunWhyAssist')}
        </p>
      </div>
      <QuoteBreakdown quote={quote} />
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="ghost" type="button" onClick={() => resolve('cancelled')}>
          {translateUi('agentRunCancel')}
          <kbd className="ml-1.5 font-sans text-[10px] text-muted-foreground">Esc</kbd>
        </Button>
        <Button
          size="sm"
          type="button"
          disabled={busy}
          onClick={() => void approve()}
          data-testid="agent-run-approve"
        >
          {translateUi('agentRunApprove', { amount: money(quote.worst_case_minor) })}
          <kbd className="ml-1.5 font-sans text-[10px] opacity-80">⌘↵</kbd>
        </Button>
      </div>
    </section>
  );
}
