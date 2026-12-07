'use client';

// F43 — a spoken rule drawn as a flow: WHEN (all / any) → each condition → THEN → each action. Every
// node is editable in place (metric, comparison, threshold, window; action kind and its value); the
// scope is the one the Backend resolved against the brand's own accounts and is shown, not typed.

import type {
  PaidWatchMetric,
  PaidWatchOp,
  PaidWatchWindow,
  SpokenRule,
  SpokenRuleAction,
  SpokenRuleActionKind,
  SpokenRuleCondition,
} from '@continuum/contracts';
import { ArrowDown, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useAgencyCopy } from './copy';

const METRICS: readonly PaidWatchMetric[] = [
  'cpl',
  'cpa',
  'cost_per_result',
  'cpc',
  'cpm',
  'ctr',
  'frequency',
  'spend',
  'roas',
  'results',
];
const OPS: readonly PaidWatchOp[] = ['above', 'below', 'change_up_pct', 'change_down_pct'];
const WINDOWS: readonly PaidWatchWindow[] = ['d1', 'd3', 'd7', 'd14'];
const ACTIONS: readonly SpokenRuleActionKind[] = [
  'notify',
  'recommend',
  'pause',
  'budget_change',
  'run_cycle',
  'report',
];

export type RuleDiagramProps = {
  rule: SpokenRule;
  onChange: (rule: SpokenRule) => void;
  disabled?: boolean;
};

function Arrow() {
  return (
    <div className="flex justify-center py-1 text-muted-foreground" aria-hidden>
      <ArrowDown className="size-4" />
    </div>
  );
}

export function RuleDiagram({ rule, onChange, disabled = false }: RuleDiagramProps) {
  const copy = useAgencyCopy();
  const setCondition = (index: number, patch: Partial<SpokenRuleCondition>) =>
    onChange({
      ...rule,
      conditions: rule.conditions.map((c, i) => (i === index ? { ...c, ...patch } : c)),
    });
  const setAction = (index: number, patch: Partial<SpokenRuleAction>) =>
    onChange({
      ...rule,
      actions: rule.actions.map((a, i) => (i === index ? { ...a, ...patch } : a)),
    });

  return (
    <figure className="flex flex-col" aria-label={copy.rulesTitle} data-testid="rule-diagram">
      <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-sm">
        <span className="font-medium">{copy.rulesWhen}</span>
        <ToggleGroup
          type="single"
          size="sm"
          variant="outline"
          value={rule.match}
          disabled={disabled}
          onValueChange={(value: string) => {
            if (value === 'all') onChange({ ...rule, match: 'all' });
            if (value === 'any') onChange({ ...rule, match: 'any' });
          }}
        >
          <ToggleGroupItem value="all">{copy.rulesAll}</ToggleGroupItem>
          <ToggleGroupItem value="any">{copy.rulesAny}</ToggleGroupItem>
        </ToggleGroup>
      </div>
      <Arrow />
      <ul className="flex flex-col gap-2">
        {rule.conditions.map((condition, index) => (
          <li
            key={`${condition.metric}-${index}`}
            data-testid="rule-condition"
            className="flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-sm"
          >
            <Select
              value={condition.metric}
              disabled={disabled}
              onValueChange={(value) => setCondition(index, { metric: value as PaidWatchMetric })}
            >
              <SelectTrigger size="sm" className="w-40" aria-label={copy.metric[condition.metric]}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {METRICS.map((metric) => (
                  <SelectItem key={metric} value={metric}>
                    {copy.metric[metric]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={condition.op}
              disabled={disabled}
              onValueChange={(value) => setCondition(index, { op: value as PaidWatchOp })}
            >
              <SelectTrigger size="sm" className="w-28" aria-label={copy.op[condition.op]}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {OPS.map((op) => (
                  <SelectItem key={op} value={op}>
                    {copy.op[op]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input
              type="number"
              inputMode="decimal"
              className="h-8 w-24"
              aria-label={copy.thresholdAria(copy.metric[condition.metric])}
              value={String(condition.threshold)}
              disabled={disabled}
              onChange={(event) => {
                const value = Number(event.target.value);
                if (Number.isFinite(value)) setCondition(index, { threshold: value });
              }}
            />
            <Select
              value={condition.window}
              disabled={disabled}
              onValueChange={(value) => setCondition(index, { window: value as PaidWatchWindow })}
            >
              <SelectTrigger size="sm" className="w-24" aria-label={copy.window[condition.window]}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {WINDOWS.map((window) => (
                  <SelectItem key={window} value={window}>
                    {copy.window[window]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <span className="min-w-0 truncate text-muted-foreground">
              {copy.rulesOn} {condition.scopeName}
            </span>
            {rule.conditions.length > 1 ? (
              <Button
                size="icon"
                variant="ghost"
                className="ml-auto size-7"
                aria-label={copy.rulesRemoveCondition}
                disabled={disabled}
                onClick={() =>
                  onChange({ ...rule, conditions: rule.conditions.filter((_, i) => i !== index) })
                }
              >
                <X className="size-3.5" />
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      <Arrow />
      <div className="rounded-lg border bg-muted/40 px-3 py-2 text-sm font-medium">
        {copy.rulesThen}
      </div>
      <Arrow />
      <ul className="flex flex-col gap-2">
        {rule.actions.map((action, index) => (
          <li
            key={`${action.kind}-${index}`}
            data-testid="rule-action"
            className="flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-sm"
          >
            <Select
              value={action.kind}
              disabled={disabled}
              onValueChange={(value) => setAction(index, { kind: value as SpokenRuleActionKind })}
            >
              <SelectTrigger size="sm" className="w-56" aria-label={copy.action[action.kind]}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ACTIONS.map((kind) => (
                  <SelectItem key={kind} value={kind}>
                    {copy.action[kind]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {action.kind === 'budget_change' ? (
              <Input
                className="h-8 w-28"
                aria-label={copy.action.budget_change}
                value={action.value ?? ''}
                maxLength={60}
                disabled={disabled}
                onChange={(event) => setAction(index, { value: event.target.value })}
              />
            ) : null}
            {action.channels.length > 0 ? (
              <span className="text-muted-foreground">{action.channels.join(' · ')}</span>
            ) : null}
            {rule.actions.length > 1 ? (
              <Button
                size="icon"
                variant="ghost"
                className="ml-auto size-7"
                aria-label={copy.rulesRemoveAction}
                disabled={disabled}
                onClick={() =>
                  onChange({ ...rule, actions: rule.actions.filter((_, i) => i !== index) })
                }
              >
                <X className="size-3.5" />
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      {rule.unresolved.length > 0 ? (
        <figcaption className="mt-2 text-xs text-amber-700 dark:text-amber-400">
          {copy.rulesUnresolved} {rule.unresolved.join(' · ')}
        </figcaption>
      ) : null}
    </figure>
  );
}
