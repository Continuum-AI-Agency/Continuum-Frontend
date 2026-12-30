'use client';

// L4 — how long the brand keeps its calls' words, and what goes when they expire. Before saving,
// it lists what tonight's run (04:20 in Mexico City) would delete under the new choice, and a
// change that deletes anything waits for «Entiendo…». The brand's owner and admins change it; an
// operator or a reader sees it and cannot.

import {
  type CallExpireScope,
  type CallLibraryRow,
  type CallRetention,
  type CallWordsRetainDays,
  callRetentionLabel,
  callRetentionNextRun,
  callsDueNextRun,
} from '@continuum/contracts';
import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CircleCheck,
  CircleX,
  Clock,
  Database,
  ListChecks,
  ShieldCheck,
} from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { RadioGroup } from '@/components/ui/radio-group';
import { cn } from '@/lib/utils';
import type { CallsCopy } from './copy';
import { type CallsLang, dayLabel, shortDate } from './format';
import { CALLS_SCRIM, ChoiceCard } from './parts';

const DAYS: readonly CallWordsRetainDays[] = [14, 90, 365, null];

export type CallRetentionDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  retention: CallRetention;
  canChange: boolean;
  calls: readonly CallLibraryRow[];
  brandName: string;
  copy: CallsCopy;
  lang: CallsLang;
  now: () => Date;
  onSave: (next: { retainDays: CallWordsRetainDays; scope: CallExpireScope }) => void;
  saving?: boolean;
  failed?: boolean;
  /** The harness opens it on a choice not yet saved (L4: 3 months → 2 weeks). */
  initialChoice?: { retainDays: CallWordsRetainDays; scope: CallExpireScope; understood?: boolean };
};

export function CallRetentionDialog({
  open,
  onOpenChange,
  retention,
  canChange,
  calls,
  brandName,
  copy,
  lang,
  now,
  onSave,
  saving = false,
  failed = false,
  initialChoice,
}: CallRetentionDialogProps) {
  const [days, setDays] = useState<CallWordsRetainDays>(
    initialChoice?.retainDays ?? retention.retainDays,
  );
  const [scope, setScope] = useState<CallExpireScope>(initialChoice?.scope ?? retention.scope);
  const [understood, setUnderstood] = useState(initialChoice?.understood ?? false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset to the saved setting each time it opens
  useEffect(() => {
    if (!open) return;
    setDays(initialChoice?.retainDays ?? retention.retainDays);
    setScope(initialChoice?.scope ?? retention.scope);
    setUnderstood(initialChoice?.understood ?? false);
  }, [open]);

  const at = now();
  const due = useMemo(
    () => callsDueNextRun(calls, { retainDays: days, scope }, at),
    [calls, days, scope, at],
  );
  const cutoff =
    days === null
      ? null
      : new Date(callRetentionNextRun(at).getTime() - days * 86_400_000).toISOString();
  const changed = days !== retention.retainDays || scope !== retention.scope;
  const blocked = due.length > 0 && !understood;
  const all = scope === 'all';

  const option = (value: CallWordsRetainDays) => {
    const title =
      value === null ? copy.options.foreverTitle : capital(callRetentionLabel(value, lang));
    const hint =
      value === 14
        ? copy.options.d14
        : value === 90
          ? copy.options.d90
          : value === 365
            ? copy.options.d365
            : copy.options.forever;
    return (
      <ChoiceCard
        key={dayKey(value)}
        value={dayKey(value)}
        title={title}
        badge={retention.retainDays === value ? copy.now : null}
      >
        {hint}
      </ChoiceCard>
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        overlayClassName={CALLS_SCRIM}
        className="gap-0 rounded-2xl p-0 sm:max-w-[860px]"
        data-testid="retention-dialog"
      >
        <div className="border-b border-[var(--live-chrome-line)] px-6 pt-5 pb-3.5">
          <DialogTitle className="flex items-center gap-2 text-lg font-[650]">
            <Clock aria-hidden="true" className="size-[18px] text-[var(--live-chrome-accent)]" />
            {copy.retentionTitle}
          </DialogTitle>
          <DialogDescription className="mt-1 text-[13px] text-[var(--live-chrome-ink-muted)]">
            {copy.retentionWho(brandName)}
          </DialogDescription>
        </div>
        <div className="flex flex-col gap-4 px-6 py-4">
          <div>
            <h5 className="mb-2 text-[13.5px] font-[650]">{copy.howLong}</h5>
            <RadioGroup
              aria-label={copy.howLong}
              value={dayKey(days)}
              onValueChange={(value) => setDays(dayOf(value))}
              disabled={!canChange}
              className="grid-cols-4 gap-2.5"
            >
              {DAYS.map(option)}
            </RadioGroup>
          </div>
          <div>
            <h5 className="mb-2 text-[13.5px] font-[650]">{copy.whatGoes}</h5>
            <RadioGroup
              aria-label={copy.whatGoes}
              value={scope}
              onValueChange={(value) => setScope(value === 'all' ? 'all' : 'words')}
              disabled={!canChange}
              className="grid-cols-2 gap-2.5"
            >
              <ChoiceCard value="words" title={copy.scopeWords}>
                <List items={copy.wordsList} />
              </ChoiceCard>
              <ChoiceCard value="all" title={copy.scopeAll}>
                <List items={copy.allList} />
              </ChoiceCard>
            </RadioGroup>
          </div>
          {canChange && changed && due.length > 0 && cutoff ? (
            <div
              className="rounded-xl border border-[color-mix(in_srgb,var(--live-chrome-warn)_30%,transparent)] bg-[var(--live-chrome-warn-soft)] px-3.5 py-3 text-[12.5px] leading-normal text-[color-mix(in_oklab,var(--live-warn-ink)_45%,var(--live-ink))] [&_b]:text-[color-mix(in_oklab,var(--live-warn-ink)_30%,var(--live-ink))]"
              data-testid="retention-impact"
            >
              {(() => {
                const [a, b, c] = copy.impact(due.length, all, shortDate(cutoff, lang));
                return (
                  <>
                    {a}
                    <b>{b}</b>
                    {c}
                  </>
                );
              })()}
              <ul className="mt-1.5 ml-[18px] list-disc">
                {due.slice(0, 8).map((call) => (
                  <li key={call.id}>
                    {call.title} · {dayLabel(call.occurredAt, lang)}
                  </li>
                ))}
              </ul>
              {copy.impactAfter(all)}
              <label className="mt-2 flex cursor-pointer items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={understood}
                  onChange={(event) => setUnderstood(event.target.checked)}
                  className="peer sr-only"
                />
                <span
                  aria-hidden="true"
                  className={cn(
                    'grid size-4 place-items-center rounded-[4px] border border-[var(--live-chrome-line)] bg-[var(--live-raised)] peer-focus-visible:ring-2 peer-focus-visible:ring-ring',
                    understood &&
                      'border-[var(--live-chrome-accent)] bg-[var(--live-chrome-accent)]',
                  )}
                >
                  {understood ? (
                    <Check className="size-[11px] stroke-[3] text-[var(--live-chrome-on-accent)]" />
                  ) : null}
                </span>
                {copy.understand(all)}
              </label>
            </div>
          ) : null}
          <div className="grid grid-cols-3 gap-2.5">
            {copy.facts.map(([lead, rest], index) => {
              const Icon = index === 0 ? ShieldCheck : index === 1 ? Database : ListChecks;
              return (
                <div
                  key={lead}
                  className="flex gap-2 text-xs leading-[1.45] text-[var(--live-chrome-ink-muted)]"
                >
                  <Icon aria-hidden="true" className="mt-px size-[15px] shrink-0" />
                  <div>
                    <b className="font-semibold text-[var(--live-chrome-ink)]">{lead}</b>
                    {rest}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        <div className="flex items-center gap-2.5 border-t border-[var(--live-chrome-line)] px-6 py-3.5">
          <small className="text-xs text-[var(--live-chrome-ink-muted)]">
            {failed ? (
              <span className="text-[var(--live-bad-ink)]">{copy.saveFailed}</span>
            ) : canChange ? (
              copy.appliesTonight
            ) : (
              copy.onlyAdmins
            )}
          </small>
          <span className="flex-1" />
          {canChange ? (
            <>
              <Button variant="ghost" onClick={() => onOpenChange(false)}>
                {copy.cancel}
              </Button>
              <Button
                variant="cta"
                disabled={!changed || blocked || saving}
                aria-busy={saving || undefined}
                onClick={() => onSave({ retainDays: days, scope })}
                data-testid="retention-save"
              >
                {saving ? copy.saving : copy.saveAs(days, all)}
              </Button>
            </>
          ) : (
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              {copy.close}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** The radio value of a choice: «no vencen» has none of its own. */
const dayKey = (days: CallWordsRetainDays) => (days === null ? 'forever' : String(days));
const dayOf = (key: unknown): CallWordsRetainDays =>
  DAYS.find((days) => dayKey(days) === key) ?? null;

function List({ items }: { items: readonly (readonly [string, string])[] | readonly string[][] }) {
  return (
    <div className="mt-1.5 grid gap-[3px]">
      {items.map(([kind, text]) => (
        <span key={text} className="flex items-start gap-1.5">
          {kind === 'y' ? (
            <CircleCheck
              aria-hidden="true"
              className="mt-px size-[13px] shrink-0 text-[var(--live-chrome-good)]"
            />
          ) : (
            <CircleX
              aria-hidden="true"
              className="mt-px size-[13px] shrink-0 text-[var(--live-chrome-bad)]"
            />
          )}
          {text}
        </span>
      ))}
    </div>
  );
}
