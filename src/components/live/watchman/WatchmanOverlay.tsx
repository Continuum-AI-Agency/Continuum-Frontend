'use client';

// Watchman's settings, opened from the Live header: every paid rule with where it came from
// (your chat, Jaina, the Optimizer), what it does when it fires and where it tells you; the
// alerts it fired; what is pinned; and, plainly, what Watchman may do on its own. Rules are
// created, edited, paused and removed here — or from any chat, through the same Backend seam.

import type { PaidWatchAlert, PaidWatchRule, WatchPin } from '@continuum/contracts';
import { EyeIcon, PauseIcon, PencilIcon, PinOffIcon, PlusIcon, Trash2Icon } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ApiError } from '@/lib/api/errors';
import { formatRelativeTime } from '@/lib/time/relativeTime';
import {
  useRemovePin,
  useRemoveRule,
  useUpdateRule,
  useWatchAlerts,
  useWatchPins,
  useWatchRules,
} from './api';
import { useWatchmanCopy, useWatchmanLocale } from './copy';
import { alertLine, ruleSentence } from './format';
import { RuleForm } from './RuleForm';

export type WatchmanOverlayTab = 'rules' | 'alerts' | 'pins';

type Editing = { mode: 'create' } | { mode: 'edit'; rule: PaidWatchRule } | null;

const isNotEnabled = (error: unknown) => error instanceof ApiError && error.status === 403;

function StateLine({ children, testId }: { children: React.ReactNode; testId?: string }) {
  return (
    <p className="py-6 text-center text-sm text-muted-foreground" data-testid={testId}>
      {children}
    </p>
  );
}

function RuleRow({
  brandId,
  rule,
  lastAlert,
  onEdit,
}: {
  brandId: string;
  rule: PaidWatchRule;
  lastAlert?: PaidWatchAlert;
  onEdit: () => void;
}) {
  const copy = useWatchmanCopy();
  const locale = useWatchmanLocale();
  const update = useUpdateRule(brandId);
  const remove = useRemoveRule(brandId);
  const [confirming, setConfirming] = useState(false);

  return (
    <li
      className="space-y-2 rounded-lg border border-border/70 bg-card px-3 py-3"
      data-testid="watchman-rule"
      data-rule-id={rule.id}
      data-enabled={rule.enabled}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <p
            className={
              rule.enabled
                ? 'text-sm font-medium text-foreground'
                : 'text-sm font-medium text-muted-foreground'
            }
          >
            {ruleSentence(rule, locale)}
          </p>
          <p className="text-xs text-muted-foreground">
            <span className="font-medium text-foreground/80">{copy.thenLabel}:</span>{' '}
            {copy.actionDetail[rule.action]}
          </p>
        </div>
        <Switch
          checked={rule.enabled}
          disabled={update.isPending}
          onCheckedChange={(checked) =>
            update.mutate({ ruleId: rule.id, patch: { enabled: checked } })
          }
          aria-label={rule.enabled ? copy.enabled : copy.paused}
        />
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge variant="secondary">{copy.origin[rule.origin]}</Badge>
        <Badge variant="outline">{copy.level[rule.scope.level]}</Badge>
        <span className="text-xs text-muted-foreground">{copy.viaLabel}</span>
        {rule.channels.map((channel) => (
          <Badge key={channel} variant="outline">
            {copy.channel[channel]}
          </Badge>
        ))}
        {!rule.enabled ? (
          <Badge variant="outline" className="gap-1">
            <PauseIcon className="size-3" />
            {copy.paused}
          </Badge>
        ) : null}
      </div>
      {lastAlert ? (
        <p className="text-xs text-muted-foreground">
          {copy.firedAt(formatRelativeTime(lastAlert.firedAt, undefined, locale))} ·{' '}
          {alertLine(lastAlert, rule, locale)}
        </p>
      ) : null}
      <div className="flex items-center justify-end gap-1">
        {confirming ? (
          <>
            <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>
              {copy.cancel}
            </Button>
            <Button
              size="sm"
              variant="destructive"
              disabled={remove.isPending}
              onClick={() => remove.mutate(rule.id)}
              data-testid="watchman-rule-remove-confirm"
            >
              {copy.confirmRemove}
            </Button>
          </>
        ) : (
          <>
            <Button size="sm" variant="ghost" onClick={onEdit}>
              <PencilIcon className="size-3.5" />
              {copy.edit}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirming(true)}>
              <Trash2Icon className="size-3.5" />
              {copy.remove}
            </Button>
          </>
        )}
      </div>
    </li>
  );
}

function RulesTab({ brandId, open }: { brandId: string; open: boolean }) {
  const copy = useWatchmanCopy();
  const rules = useWatchRules(brandId, open);
  const alerts = useWatchAlerts(brandId, open);
  const [editing, setEditing] = useState<Editing>(null);

  if (editing) {
    return (
      <div className="space-y-3">
        <h3 className="text-sm font-semibold">
          {editing.mode === 'edit' ? copy.editRule : copy.newRule}
        </h3>
        <RuleForm
          brandId={brandId}
          rule={editing.mode === 'edit' ? editing.rule : undefined}
          onDone={() => setEditing(null)}
          onCancel={() => setEditing(null)}
        />
      </div>
    );
  }

  const lastAlertOf = (ruleId: string) =>
    alerts.data?.alerts.find((alert) => alert.ruleId === ruleId);
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">{copy.fromChat}</p>
        <Button
          size="sm"
          onClick={() => setEditing({ mode: 'create' })}
          data-testid="watchman-new-rule"
          disabled={isNotEnabled(rules.error)}
        >
          <PlusIcon className="size-3.5" />
          {copy.newRule}
        </Button>
      </div>
      {rules.isLoading ? (
        <StateLine>{copy.loading}</StateLine>
      ) : rules.error ? (
        <div className="space-y-2 text-center">
          <StateLine testId="watchman-error">
            {isNotEnabled(rules.error) ? copy.notEnabled : copy.failed}
          </StateLine>
          {!isNotEnabled(rules.error) ? (
            <Button size="sm" variant="outline" onClick={() => void rules.refetch()}>
              {copy.retry}
            </Button>
          ) : null}
        </div>
      ) : (rules.data?.rules.length ?? 0) === 0 ? (
        <div className="space-y-1 py-4 text-center" data-testid="watchman-empty">
          <p className="text-sm text-foreground">{copy.emptyRules}</p>
          <p className="text-xs text-muted-foreground">{copy.emptyRulesHint}</p>
        </div>
      ) : (
        <ul className="space-y-2">
          {rules.data?.rules.map((rule) => (
            <RuleRow
              key={rule.id}
              brandId={brandId}
              rule={rule}
              lastAlert={lastAlertOf(rule.id)}
              onEdit={() => setEditing({ mode: 'edit', rule })}
            />
          ))}
        </ul>
      )}
      <section className="space-y-2 rounded-lg bg-muted/40 px-3 py-3" data-testid="watchman-alone">
        <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          <EyeIcon className="size-3.5" />
          {copy.aloneTitle}
        </h3>
        <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">
          {copy.aloneItems.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
        <p className="text-xs font-medium text-foreground/80">{copy.aloneNever}</p>
      </section>
    </div>
  );
}

function AlertsTab({ brandId, open }: { brandId: string; open: boolean }) {
  const copy = useWatchmanCopy();
  const locale = useWatchmanLocale();
  const alerts = useWatchAlerts(brandId, open);
  const rules = useWatchRules(brandId, open);
  if (alerts.isLoading) return <StateLine>{copy.loading}</StateLine>;
  if (alerts.error)
    return <StateLine>{isNotEnabled(alerts.error) ? copy.notEnabled : copy.failed}</StateLine>;
  const list = alerts.data?.alerts ?? [];
  if (list.length === 0)
    return <StateLine testId="watchman-alerts-empty">{copy.emptyAlerts}</StateLine>;
  const ruleOf = (id: string) => rules.data?.rules.find((rule) => rule.id === id);
  return (
    <ul className="space-y-2">
      {list.map((alert) => {
        const rule = ruleOf(alert.ruleId);
        return (
          <li
            key={alert.id}
            className="space-y-1 rounded-lg border border-border/70 px-3 py-2.5"
            data-testid="watchman-alert"
          >
            <div className="flex items-start justify-between gap-2">
              <p className="text-sm font-medium text-foreground">
                {rule
                  ? ruleSentence(rule, locale)
                  : `${copy.level[alert.entity.level]} · ${alert.entity.name}`}
              </p>
              <span className="shrink-0 text-xs text-muted-foreground">
                {formatRelativeTime(alert.firedAt, undefined, locale)}
              </span>
            </div>
            <p className="text-xs tabular-nums text-muted-foreground">
              {alertLine(alert, rule, locale)}
            </p>
            <div className="flex flex-wrap items-center gap-1">
              <span className="text-xs text-muted-foreground">{copy.deliveredTo}</span>
              {alert.delivered.map((channel) => (
                <Badge key={channel} variant="outline">
                  {copy.channel[channel]}
                </Badge>
              ))}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function PinsTab({ brandId, open }: { brandId: string; open: boolean }) {
  const copy = useWatchmanCopy();
  const locale = useWatchmanLocale();
  const pins = useWatchPins(brandId, open);
  const remove = useRemovePin(brandId);
  if (pins.isLoading) return <StateLine>{copy.loading}</StateLine>;
  if (pins.error)
    return <StateLine>{isNotEnabled(pins.error) ? copy.notEnabled : copy.failed}</StateLine>;
  const list: WatchPin[] = pins.data?.pins ?? [];
  if (list.length === 0) {
    return (
      <div className="space-y-1 py-4 text-center" data-testid="watchman-pins-empty">
        <p className="text-sm text-foreground">{copy.emptyPins}</p>
        <p className="text-xs text-muted-foreground">{copy.emptyPinsHint}</p>
      </div>
    );
  }
  return (
    <ul className="space-y-2">
      {list.map((pin) => (
        <li
          key={pin.id}
          className="flex items-center justify-between gap-2 rounded-lg border border-border/70 px-3 py-2"
          data-testid="watchman-pin"
        >
          <div className="min-w-0">
            <p className="truncate text-sm text-foreground">{pin.label}</p>
            <p className="text-xs text-muted-foreground">
              {copy.pinKind[pin.kind]} · {copy.origin[pin.origin]} ·{' '}
              {formatRelativeTime(pin.createdAt, undefined, locale)}
            </p>
          </div>
          <Button
            size="sm"
            variant="ghost"
            disabled={remove.isPending}
            onClick={() => remove.mutate(pin.id)}
          >
            <PinOffIcon className="size-3.5" />
            {copy.unpin}
          </Button>
        </li>
      ))}
    </ul>
  );
}

export function WatchmanOverlay({
  brandId,
  open,
  onOpenChange,
  initialTab = 'rules',
}: {
  brandId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialTab?: WatchmanOverlayTab;
}) {
  const copy = useWatchmanCopy();
  const [tab, setTab] = useState<WatchmanOverlayTab>(initialTab);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full gap-0 data-[side=right]:sm:max-w-lg"
        data-testid="watchman-overlay"
      >
        <SheetHeader className="border-b border-border/60">
          <SheetTitle className="flex items-center gap-2">
            <EyeIcon className="size-4" />
            {copy.title}
          </SheetTitle>
          <SheetDescription>{copy.description}</SheetDescription>
        </SheetHeader>
        <Tabs
          value={tab}
          onValueChange={(value) => setTab(value as WatchmanOverlayTab)}
          className="min-h-0 flex-1 gap-0"
        >
          <TabsList variant="line" className="mx-4 mt-2">
            <TabsTrigger value="rules">{copy.tabRules}</TabsTrigger>
            <TabsTrigger value="alerts">{copy.tabAlerts}</TabsTrigger>
            <TabsTrigger value="pins">{copy.tabPins}</TabsTrigger>
          </TabsList>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
            <TabsContent value="rules">
              <RulesTab brandId={brandId} open={open && tab === 'rules'} />
            </TabsContent>
            <TabsContent value="alerts">
              <AlertsTab brandId={brandId} open={open && tab === 'alerts'} />
            </TabsContent>
            <TabsContent value="pins">
              <PinsTab brandId={brandId} open={open && tab === 'pins'} />
            </TabsContent>
          </div>
        </Tabs>
      </SheetContent>
    </Sheet>
  );
}
