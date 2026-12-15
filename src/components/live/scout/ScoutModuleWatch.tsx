'use client';

// "Avisame si esto cambia" on a Live module.
//
//   ScoutWatchMenuItem  one line in the module's "…" menu: it asks the module's frame to open the
//                       form (a window event), so the form outlives the menu closing.
//   ScoutModuleWatch    in the frame: "Scout vigila esto" when a rule was made from this module
//                       (with a way to remove it), and the small form, prefilled from the module
//                       (metric, account / campaign, window) with a threshold and a channel.
//
// Creating goes through POST /api/live/scout/watches, which calls Scout's own createPaidRule as
// the person (a notify rule; Scout never changes anything by itself). Removing is the paid rule's
// own DELETE. Read-only surfaces (the gallery, a shared view) draw nothing.

import type {
  LiveModule,
  LiveWatchScopeOption,
  PaidWatchMetric,
  PaidWatchOp,
  PaidWatchWindow,
  ScoutModuleWatch as ScoutModuleWatchRecord,
  ScoutWatchChannel,
} from '@continuum/contracts';
import { BellPlus, Eye, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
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
import { cn } from '@/lib/utils';
import { useOptionalLiveContext } from '../shell/LiveContext';
import { useWatchScopes } from '../watchman/api';
import { useWatchmanCopy } from '../watchman/copy';
import { ruleSentence } from '../watchman/format';
import { useCreateScoutWatch, useRemoveScoutWatch, useScoutWatches } from './api';
import { type ScoutCopy, useScoutCopy, useScoutLocale } from './copy';
import { draftFromModule, matchScope, SCOUT_METRICS } from './prefill';

export const SCOUT_WATCH_EVENT = 'continuum:scout-watch-module';

type WatchEventDetail = { moduleId: string };

/** Asks the frame of `moduleId` to open its "Avisame si esto cambia" form. */
export function requestModuleWatch(moduleId: string): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent<WatchEventDetail>(SCOUT_WATCH_EVENT, { detail: { moduleId } }),
  );
}

/** Whether Scout's pieces may read and write here (a live brand page, not a gallery or a share). */
function useScoutWritable(): string | null {
  const context = useOptionalLiveContext();
  if (!context || context.offline || !context.brandId) return null;
  return context.brandId;
}

export function ScoutWatchMenuItem({
  module,
  className,
  onChosen,
}: {
  module: Pick<LiveModule, 'id'>;
  className?: string;
  onChosen?: () => void;
}) {
  const copy = useScoutCopy();
  if (!useScoutWritable()) return null;
  return (
    <button
      type="button"
      className={className}
      data-testid="scout-watch-menu-item"
      onClick={() => {
        onChosen?.();
        requestModuleWatch(module.id);
      }}
    >
      <BellPlus />
      {copy.watchItem}
    </button>
  );
}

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

function WatchForm({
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

function WatchBadge({
  brandId,
  watch,
}: {
  brandId: string;
  watch: ScoutModuleWatchRecord;
}) {
  const copy = useScoutCopy();
  const locale = useScoutLocale();
  const remove = useRemoveScoutWatch(brandId);
  const sentence = ruleSentence(watch.rule, locale);
  return (
    <span
      className="inline-flex min-w-0 max-w-full items-center gap-1.5 self-start rounded-full bg-[color-mix(in_oklab,var(--live-primary)_10%,transparent)] py-0.5 pr-1 pl-2 text-[11px] text-[var(--live-primary)]"
      title={copy.watchingDetail(sentence)}
      data-testid="scout-watch-badge"
      data-rule-id={watch.rule.id}
    >
      <Eye aria-hidden="true" className="size-3 shrink-0" />
      <span className="truncate">{copy.watching}</span>
      <span className="sr-only">: {sentence}</span>
      <button
        type="button"
        className="inline-flex size-4 shrink-0 items-center justify-center rounded-full hover:bg-[color-mix(in_oklab,var(--live-primary)_18%,transparent)] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50"
        aria-label={remove.isPending ? copy.stopping : copy.stopWatching}
        title={copy.stopWatching}
        disabled={remove.isPending}
        data-testid="scout-watch-remove"
        onClick={() => remove.mutate(watch.rule.id)}
      >
        <X aria-hidden="true" className="size-3" />
      </button>
    </span>
  );
}

/** The module's Scout line and its form; nothing at all for a module Scout does not watch. */
export function ScoutModuleWatch({ module, className }: { module: LiveModule; className?: string }) {
  const brandId = useScoutWritable();
  const copy = useScoutCopy();
  const [open, setOpen] = useState(false);
  const watches = useScoutWatches(brandId ?? '', Boolean(brandId));

  useEffect(() => {
    if (!brandId) return;
    const onRequest = (event: Event) => {
      const detail = (event as CustomEvent<WatchEventDetail>).detail;
      if (detail?.moduleId === module.id) setOpen(true);
    };
    window.addEventListener(SCOUT_WATCH_EVENT, onRequest);
    return () => window.removeEventListener(SCOUT_WATCH_EVENT, onRequest);
  }, [brandId, module.id]);

  if (!brandId) return null;
  const mine = (watches.data?.watches ?? []).filter((watch) => watch.moduleId === module.id);
  return (
    <>
      {mine.length > 0 ? (
        <span className={cn('flex min-w-0 flex-wrap gap-1', className)}>
          {mine.map((watch) => (
            <WatchBadge key={watch.rule.id} brandId={brandId} watch={watch} />
          ))}
        </span>
      ) : null}
      <Dialog open={open} onOpenChange={setOpen}>
        {open ? (
          <DialogContent data-testid="scout-watch-dialog">
            <DialogHeader>
              <DialogTitle>{copy.watchTitle}</DialogTitle>
              <DialogDescription>{copy.watchHint}</DialogDescription>
            </DialogHeader>
            <WatchForm
              brandId={brandId}
              module={module}
              onDone={() => setOpen(false)}
              onCancel={() => setOpen(false)}
            />
          </DialogContent>
        ) : null}
      </Dialog>
    </>
  );
}
