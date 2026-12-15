'use client';

// The "Avisame si esto cambia" form (ScoutModuleWatch opens it in a dialog), a chunk of its own: its
// selects and toggles load only when someone reaches for the form, never with the canvas.

import type {
  LiveModule,
  LiveWatchScopeOption,
  PaidWatchMetric,
  PaidWatchOp,
  PaidWatchWindow,
  ScoutWatchChannel,
} from '@continuum/contracts';
import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { ApiError } from '@/lib/api/errors';
import { useWatchScopes } from '../watchman/api';
import { useWatchmanCopy } from '../watchman/copy';
import { useCreateScoutWatch } from './api';
import { type ScoutCopy, useScoutCopy } from './copy';
import { draftFromModule, matchScope, SCOUT_METRICS } from './prefill';

const OPS: readonly PaidWatchOp[] = ['change_up_pct', 'change_down_pct', 'above', 'below'];
const WINDOWS: readonly PaidWatchWindow[] = ['d1', 'd3', 'd7', 'd14'];
const CHANNELS: readonly ScoutWatchChannel[] = ['live', 'email', 'slack'];

const opLabel = (copy: ScoutCopy, op: PaidWatchOp): string =>
  ({
    change_up_pct: copy.whenUp,
    change_down_pct: copy.whenDown,
    above: copy.whenAbove,
    below: copy.whenBelow,
  })[op];

const scopeKey = (scope: { level: string; id: string }) => `${scope.level}:${scope.id}`;

export function WatchForm({
  brandId,
  module,
  onDone,
  onCancel,
}: {
  brandId: string;
  module: LiveModule;
  onDone: () => void;
  onCancel: () => void;
}) {
  const copy = useScoutCopy();
  const watchman = useWatchmanCopy();
  const draft = useMemo(() => draftFromModule(module), [module]);
  const scopes = useWatchScopes(brandId, true);
  const create = useCreateScoutWatch(brandId);
  const options: readonly LiveWatchScopeOption[] = scopes.data?.scopes ?? [];
  const prefilled = matchScope(options, draft.scope);

  const [scope, setScope] = useState<string>('');
  const [metric, setMetric] = useState<PaidWatchMetric>(draft.metric);
  const [op, setOp] = useState<PaidWatchOp>(draft.op);
  const [threshold, setThreshold] = useState(String(draft.threshold));
  const [ruleWindow, setRuleWindow] = useState<PaidWatchWindow>(draft.window);
  const [channels, setChannels] = useState<ScoutWatchChannel[]>(['live']);

  // The scope list arrives after the form opens: the module's own scope is chosen once it does.
  useEffect(() => {
    if (!scope && prefilled) setScope(scopeKey(prefilled));
  }, [prefilled, scope]);

  const byKey = useMemo(() => new Map(options.map((o) => [scopeKey(o), o])), [options]);
  const chosen = byKey.get(scope);
  const changeOp = op === 'change_up_pct' || op === 'change_down_pct';
  const value = Number(threshold.replace(',', '.'));
  const valid =
    Boolean(chosen) &&
    threshold.trim() !== '' &&
    Number.isFinite(value) &&
    (!changeOp || value > 0) &&
    channels.length > 0 &&
    !(chosen?.level === 'portfolio' && ruleWindow === 'd1');
  const error = create.error;
  const errorText = error
    ? error instanceof ApiError
      ? ((error.payload as { message?: string } | undefined)?.message ?? copy.failed)
      : copy.failed
    : null;

  const submit = async () => {
    if (!valid || !chosen) return;
    await create.mutateAsync({
      moduleId: module.id,
      metric,
      scopeLevel: chosen.level,
      scopeId: chosen.id,
      scopeName: chosen.name,
      op,
      threshold: value,
      window: ruleWindow,
      channels,
      ...(draft.adAccountId && chosen.level !== 'account' && chosen.level !== 'portfolio'
        ? { adAccountId: draft.adAccountId }
        : {}),
    });
    onDone();
  };

  const scopeItems = Object.fromEntries(options.map((o) => [scopeKey(o), o.name]));
  const metricItems = Object.fromEntries(SCOUT_METRICS.map((m) => [m, watchman.metric[m]]));
  const opItems = Object.fromEntries(OPS.map((item) => [item, opLabel(copy, item)]));
  const windowItems = Object.fromEntries(WINDOWS.map((w) => [w, watchman.window[w]]));

  return (
    <form
      className="space-y-4"
      data-testid="scout-watch-form"
      onSubmit={(event) => {
        event.preventDefault();
        void submit().catch(() => undefined);
      }}
    >
      <div className="space-y-1.5">
        <Label htmlFor="scout-watch-scope">{copy.fieldScope}</Label>
        <Select value={scope} onValueChange={(next) => setScope(String(next ?? ''))}>
          <SelectTrigger id="scout-watch-scope" className="w-full" data-testid="scout-watch-scope">
            <SelectValue
              placeholder={scopes.isLoading ? watchman.scopesLoading : copy.fieldScopeNone}
              items={scopeItems}
            />
          </SelectTrigger>
          <SelectContent>
            {options.map((option) => (
              <SelectItem key={scopeKey(option)} value={scopeKey(option)}>
                <span className="truncate">
                  {watchman.level[option.level]} · {option.name}
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="scout-watch-metric">{watchman.fieldMetric}</Label>
          <Select value={metric} onValueChange={(next) => setMetric(next as PaidWatchMetric)}>
            <SelectTrigger id="scout-watch-metric" className="w-full">
              <SelectValue items={metricItems} />
            </SelectTrigger>
            <SelectContent>
              {SCOUT_METRICS.map((item) => (
                <SelectItem key={item} value={item}>
                  {watchman.metric[item]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="scout-watch-window">{watchman.fieldWindow}</Label>
          <Select
            value={ruleWindow}
            onValueChange={(next) => setRuleWindow(next as PaidWatchWindow)}
          >
            <SelectTrigger id="scout-watch-window" className="w-full">
              <SelectValue items={windowItems} />
            </SelectTrigger>
            <SelectContent>
              {WINDOWS.map((item) => (
                <SelectItem
                  key={item}
                  value={item}
                  disabled={item === 'd1' && chosen?.level === 'portfolio'}
                >
                  {watchman.window[item]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="scout-watch-op">{copy.fieldWhen}</Label>
          <Select value={op} onValueChange={(next) => setOp(next as PaidWatchOp)}>
            <SelectTrigger id="scout-watch-op" className="w-full">
              <SelectValue items={opItems} />
            </SelectTrigger>
            <SelectContent>
              {OPS.map((item) => (
                <SelectItem key={item} value={item}>
                  {opLabel(copy, item)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="scout-watch-threshold">
            {changeOp ? copy.fieldThresholdPct : copy.fieldThreshold}
          </Label>
          <Input
            id="scout-watch-threshold"
            inputMode="decimal"
            value={threshold}
            onChange={(event) => setThreshold(event.target.value)}
            data-testid="scout-watch-threshold"
            className="tabular-nums"
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label>{copy.fieldChannels}</Label>
        <ToggleGroup
          type="multiple"
          variant="outline"
          size="sm"
          value={channels}
          onValueChange={(next) => setChannels(next as unknown as ScoutWatchChannel[])}
        >
          {CHANNELS.map((channel) => (
            <ToggleGroupItem
              key={channel}
              value={channel}
              aria-label={copy.channel[channel]}
              data-testid={`scout-watch-channel-${channel}`}
            >
              {copy.channel[channel]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>

      {errorText ? (
        <p className="text-sm text-destructive" role="alert">
          {errorText}
        </p>
      ) : null}

      <DialogFooter>
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          {copy.cancel}
        </Button>
        <Button
          type="submit"
          size="sm"
          disabled={!valid || create.isPending}
          data-testid="scout-watch-submit"
        >
          {create.isPending ? copy.creating : copy.create}
        </Button>
      </DialogFooter>
    </form>
  );
}
