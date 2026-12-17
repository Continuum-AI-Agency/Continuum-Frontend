'use client';

// Where a module came from (stage 5, "trust"): who brought it and when, the question that brought
// it, what it reads (the source, the account, the days) and when that read is from, with a link to
// the conversation. It sits in the module's "…" menu, closed until asked for. Every line comes from
// the module itself; a line with nothing to say is left out, never shown empty.
//
// AddedByAgent is the card's one-line receipt for a module an agent placed on the latest turn
// ("Added by Jaina · Undo"): Undo takes that module off the canvas. A module the turn only re-read
// or transformed is not new and gets no Undo here (the chat's turn Undo restores those exactly).

import { type LiveModule, liveTouchedByLatestTurn } from '@continuum/contracts';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { RotateCcwClock, Undo2 } from '@/components/icons';
import { useToastContext } from '@/components/ui/ToastProvider';
import { useLiveOp } from '@/lib/live/api';
import { useLiveContext } from '../shell/LiveContext';

export type HistoryKey = 'brought' | 'asked' | 'reads' | 'account' | 'window' | 'read_at';
export type HistoryLine = { key: HistoryKey; value: string };

const ACCOUNT_KEYS = [
  'ad_account_id',
  'adAccountId',
  'account_id',
  'accountId',
  'customer_id',
  'customerId',
  'portfolioId',
];
const WINDOW_KEYS = ['range', 'window', 'preset', 'date_range'];
/** A module created this long before its latest write was already on the canvas: not new. */
const NEW_WITHIN_MS = 5 * 60_000;

const textOf = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null;

function windowOf(module: LiveModule): string | null {
  if (module.spec.range) return module.spec.range;
  const params = module.params as Record<string, unknown>;
  for (const key of WINDOW_KEYS) {
    const value = textOf(params[key]);
    if (value) return value;
  }
  const since = textOf(params.since);
  const until = textOf(params.until);
  if (since && until) return `${since}..${until}`;
  const days =
    textOf(params.days) ?? (typeof params.days === 'number' ? String(params.days) : null);
  return days ? `${days}d` : null;
}

function accountOf(module: LiveModule): string | null {
  const params = module.params as Record<string, unknown>;
  for (const key of ACCOUNT_KEYS) {
    const value = textOf(params[key]);
    if (value) return value;
  }
  const args = module.spec.args;
  for (const key of ACCOUNT_KEYS) {
    const value = textOf(args[key]);
    if (value) return value;
  }
  return null;
}

/** What the module reads: the tool and its action, as the module records them. */
function sourceOf(module: LiveModule): string {
  return module.spec.action ? `${module.spec.tool} · ${module.spec.action}` : module.spec.tool;
}

function when(iso: string | undefined, locale: string): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

/** The module's history as lines, in reading order; keys are message keys' suffixes. */
export function moduleHistoryOf(
  module: LiveModule,
  locale: string,
  originLabel: string,
): HistoryLine[] {
  const lines: HistoryLine[] = [];
  const placed = when(module.createdAt, locale);
  lines.push({ key: 'brought', value: placed ? `${originLabel} · ${placed}` : originLabel });
  if (module.spec.asked) lines.push({ key: 'asked', value: module.spec.asked });
  lines.push({ key: 'reads', value: sourceOf(module) });
  const account = accountOf(module);
  if (account) lines.push({ key: 'account', value: account });
  const window = windowOf(module);
  if (window) lines.push({ key: 'window', value: window });
  const readAt = when(module.envelope.asOf, locale);
  if (readAt) lines.push({ key: 'read_at', value: readAt });
  return lines;
}

/** True for a module an agent placed on the canvas's latest turn (not one it only re-read). */
export function isNewFromAgent(module: LiveModule, canvasTurn: number | undefined): boolean {
  if (canvasTurn === undefined || !liveTouchedByLatestTurn(module, canvasTurn)) return false;
  if (module.spec.morphedFrom) return false;
  const created = Date.parse(module.createdAt);
  const updated = Date.parse(module.updatedAt);
  return Number.isFinite(created) && Number.isFinite(updated) && updated - created < NEW_WITHIN_MS;
}

export function ModuleHistory({ module }: { module: LiveModule }) {
  const t = useTranslations('dashboard');
  const locale = useLocale();
  const { onOpenSession } = useLiveContext();
  const [open, setOpen] = useState(false);
  const lines = moduleHistoryOf(module, locale, t(`live_origin_${module.origin}`));
  const sessionRef = module.sessionRef;
  return (
    <div className="flex flex-col" data-testid="live-module-history">
      <button
        type="button"
        aria-expanded={open}
        className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm outline-none hover:bg-muted focus-visible:bg-muted [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground"
        onClick={() => setOpen((value) => !value)}
      >
        <RotateCcwClock />
        {t('live_module_history')}
      </button>
      {open ? (
        <dl className="mx-2 mb-1 grid grid-cols-[auto_1fr] gap-x-2 gap-y-1 rounded-md bg-muted/50 px-2 py-1.5 text-[11.5px]">
          {lines.map((line) => (
            <div className="contents" key={line.key}>
              <dt className="text-muted-foreground">{t(`live_module_history_${line.key}`)}</dt>
              <dd
                className={line.key === 'reads' ? 'break-all font-mono text-[11px]' : 'break-words'}
                data-history={line.key}
              >
                {line.value}
              </dd>
            </div>
          ))}
          {sessionRef && onOpenSession ? (
            <div className="col-span-2 pt-0.5">
              <button
                type="button"
                className="text-primary underline-offset-4 hover:underline"
                onClick={() => onOpenSession(sessionRef)}
              >
                {t('live_module_history_conversation')}
              </button>
            </div>
          ) : null}
        </dl>
      ) : null}
    </div>
  );
}

export function AddedByAgent({ module }: { module: LiveModule }) {
  const t = useTranslations('dashboard');
  const { brandId, canvasId, canvasTurn, canvasLocked } = useLiveContext();
  const op = useLiveOp(brandId);
  const toast = useToastContext();
  if (!isNewFromAgent(module, canvasTurn)) return null;
  const undo = () =>
    op.mutate(
      { canvasId, op: { op: 'remove', moduleId: module.id } },
      { onError: () => toast?.show({ title: t('live_module_failed'), variant: 'error' }) },
    );
  return (
    <span
      className="inline-flex shrink-0 items-center gap-1 text-[11px] text-muted-foreground"
      data-testid="live-module-added-by"
    >
      {t('live_module_added_by', { who: t(`live_origin_${module.origin}`) })}
      {canvasLocked || module.locked ? null : (
        <>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            className="inline-flex items-center gap-0.5 text-primary underline-offset-4 hover:underline disabled:opacity-50"
            disabled={op.isPending}
            onClick={undo}
            data-testid="live-module-added-undo"
          >
            <Undo2 aria-hidden="true" className="size-3" />
            {t('live_module_added_undo')}
          </button>
        </>
      )}
    </span>
  );
}
