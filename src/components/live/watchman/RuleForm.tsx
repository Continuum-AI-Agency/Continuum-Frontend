'use client';

// Create or edit one Watchman paid rule: what to watch (a scope the brand really has, from the
// Backend's scope list), the metric, a ceiling / floor / % change, the window, what happens when it
// fires, and where it tells you. Editing keeps the scope and metric (a different statement is a
// new rule) and changes everything else.

import type {
  LiveWatchScopeOption,
  PaidWatchAction,
  PaidWatchChannel,
  PaidWatchLevel,
  PaidWatchMetric,
  PaidWatchOp,
  PaidWatchRule,
  PaidWatchWindow,
} from '@continuum/contracts';
import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { ApiError } from '@/lib/api/errors';
import { useCreateRule, useUpdateRule, useWatchScopes } from './api';
import { useWatchmanCopy, WATCHABLE_METRICS } from './copy';

const LEVELS: readonly PaidWatchLevel[] = ['account', 'portfolio', 'campaign', 'adset'];
const OPS: readonly PaidWatchOp[] = ['above', 'below', 'change_up_pct', 'change_down_pct'];
const WINDOWS: readonly PaidWatchWindow[] = ['d1', 'd3', 'd7', 'd14'];
const ACTIONS: readonly PaidWatchAction[] = ['notify', 'recommend', 'run_cycle', 'report'];
const CHANNELS: readonly PaidWatchChannel[] = ['live', 'bell', 'slack', 'email'];

const scopeKey = (scope: Pick<LiveWatchScopeOption, 'level' | 'id'>) =>
  `${scope.level}:${scope.id}`;

type RuleFormProps = {
  brandId: string;
  /** The rule being edited; absent to create one. */
  rule?: PaidWatchRule;
  onDone: () => void;
  onCancel: () => void;
};

export function RuleForm({ brandId, rule, onDone, onCancel }: RuleFormProps) {
  const copy = useWatchmanCopy();
  const editing = Boolean(rule);
  const scopes = useWatchScopes(brandId, !editing);
  const create = useCreateRule(brandId);
  const update = useUpdateRule(brandId);

  const [scope, setScope] = useState<string>(rule ? scopeKey(rule.scope) : '');
  const [metric, setMetric] = useState<PaidWatchMetric>(rule?.metric ?? 'cpl');
  const [op, setOp] = useState<PaidWatchOp>(rule?.op ?? 'above');
  const [threshold, setThreshold] = useState<string>(rule ? String(rule.threshold) : '');
  const [ruleWindow, setRuleWindow] = useState<PaidWatchWindow>(rule?.window ?? 'd1');
  const [action, setAction] = useState<PaidWatchAction>(rule?.action ?? 'notify');
  const [channels, setChannels] = useState<PaidWatchChannel[]>(rule?.channels ?? ['live', 'bell']);

  const options = scopes.data?.scopes ?? [];
  const byKey = useMemo(
    () => new Map(options.map((option) => [scopeKey(option), option])),
    [options],
  );
  const chosen = byKey.get(scope);
  const changeOp = op === 'change_up_pct' || op === 'change_down_pct';
  const value = Number(threshold.replace(',', '.'));
  const valid =
    threshold.trim() !== '' &&
    Number.isFinite(value) &&
    (!changeOp || value > 0) &&
    channels.length > 0 &&
    (editing || Boolean(chosen)) &&
    !(chosen?.level === 'portfolio' && ruleWindow === 'd1');
  const pending = create.isPending || update.isPending;
  const error = create.error ?? update.error;
  const errorText =
    error instanceof ApiError
      ? ((error.payload as { message?: string } | undefined)?.message ?? error.message)
      : error?.message;

  const submit = async () => {
    if (!valid) return;
    if (rule) {
      await update.mutateAsync({
        ruleId: rule.id,
        patch: { threshold: value, op, window: ruleWindow, action, channels },
      });
    } else if (chosen) {
      await create.mutateAsync({
        metric,
        scopeLevel: chosen.level,
        scopeId: chosen.id,
        scopeName: chosen.name,
        op,
        threshold: value,
        window: ruleWindow,
        action,
        channels,
      });
    }
    onDone();
  };

  const opItems = Object.fromEntries(OPS.map((item) => [item, copy.op[item]]));
  const metricItems = Object.fromEntries(
    WATCHABLE_METRICS.map((item) => [item, copy.metric[item]]),
  );
  const windowItems = Object.fromEntries(WINDOWS.map((item) => [item, copy.window[item]]));
  const actionItems = Object.fromEntries(ACTIONS.map((item) => [item, copy.action[item]]));
  const scopeItems = Object.fromEntries(options.map((option) => [scopeKey(option), option.name]));

  return (
    <form
      className="space-y-4"
      data-testid="watchman-rule-form"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <div className="space-y-1.5">
        <Label htmlFor="watchman-scope">{copy.fieldScope}</Label>
        {editing && rule ? (
          <p className="text-sm text-foreground">
            {copy.level[rule.scope.level]} · {rule.scope.name}
          </p>
        ) : (
          <Select value={scope} onValueChange={setScope}>
            <SelectTrigger id="watchman-scope" className="w-full" data-testid="watchman-scope">
              <SelectValue
                placeholder={scopes.isLoading ? copy.scopesLoading : copy.fieldScopePlaceholder}
                items={scopeItems}
              />
            </SelectTrigger>
            <SelectContent>
              {LEVELS.map((level) => {
                const group = options.filter((option) => option.level === level);
                if (group.length === 0) return null;
                return (
                  <SelectGroup key={level}>
                    <SelectLabel>{copy.level[level]}</SelectLabel>
                    {group.map((option) => (
                      <SelectItem key={scopeKey(option)} value={scopeKey(option)}>
                        <span className="truncate">{option.name}</span>
                        {option.parentName ? (
                          <span className="ml-1 truncate text-muted-foreground">
                            · {option.parentName}
                          </span>
                        ) : null}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                );
              })}
            </SelectContent>
          </Select>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="watchman-metric">{copy.fieldMetric}</Label>
          {editing && rule ? (
            <p className="text-sm text-foreground">{copy.metric[rule.metric]}</p>
          ) : (
            <Select value={metric} onValueChange={(next) => setMetric(next as PaidWatchMetric)}>
              <SelectTrigger id="watchman-metric" className="w-full">
                <SelectValue items={metricItems} />
              </SelectTrigger>
              <SelectContent>
                {WATCHABLE_METRICS.map((item) => (
                  <SelectItem key={item} value={item}>
                    {copy.metric[item]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="watchman-op">{copy.fieldOp}</Label>
          <Select value={op} onValueChange={(next) => setOp(next as PaidWatchOp)}>
            <SelectTrigger id="watchman-op" className="w-full">
              <SelectValue items={opItems} />
            </SelectTrigger>
            <SelectContent>
              {OPS.map((item) => (
                <SelectItem key={item} value={item}>
                  {copy.op[item]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="watchman-threshold">
            {changeOp ? copy.fieldThresholdPct : copy.fieldThreshold}
          </Label>
          <Input
            id="watchman-threshold"
            inputMode="decimal"
            value={threshold}
            onChange={(event) => setThreshold(event.target.value)}
            data-testid="watchman-threshold"
            className="tabular-nums"
          />
          <p className="text-xs text-muted-foreground">
            {changeOp ? copy.fieldThresholdPctHint : copy.fieldThresholdHint}
          </p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="watchman-window">{copy.fieldWindow}</Label>
          <Select
            value={ruleWindow}
            onValueChange={(next) => setRuleWindow(next as PaidWatchWindow)}
          >
            <SelectTrigger id="watchman-window" className="w-full">
              <SelectValue items={windowItems} />
            </SelectTrigger>
            <SelectContent>
              {WINDOWS.map((item) => (
                <SelectItem
                  key={item}
                  value={item}
                  disabled={item === 'd1' && chosen?.level === 'portfolio'}
                >
                  {copy.window[item]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="watchman-action">{copy.fieldAction}</Label>
        <Select value={action} onValueChange={(next) => setAction(next as PaidWatchAction)}>
          <SelectTrigger id="watchman-action" className="w-full">
            <SelectValue items={actionItems} />
          </SelectTrigger>
          <SelectContent>
            {ACTIONS.map((item) => (
              <SelectItem key={item} value={item}>
                {copy.action[item]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">{copy.actionDetail[action]}</p>
      </div>

      <div className="space-y-1.5">
        <Label>{copy.fieldChannels}</Label>
        <ToggleGroup
          type="multiple"
          variant="outline"
          size="sm"
          value={channels}
          onValueChange={(next) => setChannels(next as unknown as PaidWatchChannel[])}
        >
          {CHANNELS.map((channel) => (
            <ToggleGroupItem key={channel} value={channel} aria-label={copy.channel[channel]}>
              {copy.channel[channel]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        {channels.length === 0 ? (
          <p className="text-xs text-destructive">{copy.fieldChannelsHint}</p>
        ) : null}
      </div>

      {errorText ? (
        <p className="text-sm text-destructive" role="alert">
          {errorText}
        </p>
      ) : null}

      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          {copy.cancel}
        </Button>
        <Button
          type="submit"
          size="sm"
          disabled={!valid || pending}
          data-testid="watchman-rule-submit"
        >
          {pending ? copy.saving : editing ? copy.save : copy.create}
        </Button>
      </div>
    </form>
  );
}
