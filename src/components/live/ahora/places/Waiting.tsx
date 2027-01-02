'use client';

// «Lo que espera de ti» on Ahora, as the approved S1/S5 draw it: one card, one row per thing waiting
// on the reader (waitingRows.ts), each with where it comes from, one line of why and its own
// button. The first five show; the rest are summed up in one line with «Ver las N».
//
// Every button keeps the concept's rules. «Aplicar en Meta» approves the Action through the inbox
// (the source applies it and the Backend reads it back); the row says «Aplicado» only when the
// executed receipt says the platform was read back (QE-03), «Enviado · sin confirmar» when it ran
// and nothing confirmed it, and the queue is read again. A change with a way back offers
// «Deshacer»: the reverse Action is filed and approved in one step, as the inbox's «Aplicadas» do. «Reprogramar» is the planner's
// own window (FailedPostsAlert's): «Reprogramada» only once the Backend read the post back
// scheduled. «Preguntar por qué» asks Jaina; «Revisar» opens the approval queue. While the brand
// waits to pay, the paid buttons say «En pausa»; reconnecting a network stays.

import {
  type AlertData,
  type LiveActionDecisionResponse,
  type LiveInboxAction,
  type LiveLocale,
  type LiveModule,
  parseArchetypeData,
} from '@continuum/contracts';
import { useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  Eye,
  Play,
  Plug,
  RotateCcw,
  Sparkles,
  SquareArrowOutUpRight,
} from '@/components/icons';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import { useArchetypeAction, useHasActionHandler } from '../../archetypes/actions';
import { liveErrorText } from '../../errorCopy';
import { prelaunchTargetOfAction } from '../../inbox/ActionCard';
import { useApproveAction, useInboxList, useRevertAction } from '../../inbox/api';
import { inboxCopyFor } from '../../inbox/copy';
import { canDecide, formatFigure } from '../../inbox/format';
import { LIVE_OPEN_INBOX_EVENT } from '../../organic/api';
import {
  liveDayLabel,
  liveTimeLabel,
  RescheduleWindow,
  useRefreshSoon,
  useRescheduleFailedPost,
} from '../../organic/FailedPostsAlert';
import { usePlannerLiveCopy } from '../../organic/plannerLiveCopy';
import { useOptionalLiveContext } from '../../shell/LiveContext';
import { LiveShimmer } from '../../states/LiveStates';
import { useLivePaused } from '../paused';
import { type AhoraPlaceCopy, ahoraPlaceCopy } from './copy';
import { ahoraDayOf } from './day';
import {
  PLACE_CARD,
  PLACE_QUIET,
  PlaceButton,
  PlaceHead,
  PlaceMark,
  PlacePausedButton,
  placeButtonClass,
} from './kit';
import {
  type WaitingImpact,
  type WaitingRow,
  type WaitingWhy,
  waitingMore,
  waitingRows,
} from './waitingRows';

/** The rows a card shows before «N más». */
export const WAITING_SHOWN = 5;

type Decided = {
  action: LiveInboxAction;
  /**
   * `sent`: the source ran it and nothing read the platform back (QE-03). `scheduled`: it only put
   * a draft on the planner's clock, and the planner read back says so (RR2).
   */
  state: 'applying' | 'applied' | 'scheduled' | 'sent' | 'approved' | 'failed';
  error?: string;
  /** The executed receipt left a way back. */
  undoable?: boolean;
  undo?: 'undoing' | 'undone' | 'undo_sent' | 'undo_approved';
  undoError?: string;
};

/** What the approve route answered, as the row says it. */
function decidedOf(
  action: LiveInboxAction,
  answer: LiveActionDecisionResponse,
): Pick<Decided, 'state' | 'error' | 'undoable'> {
  if (!answer.outcome.ok)
    return { state: 'failed', error: answer.outcome.error ?? answer.outcome.code };
  const receipt = answer.action.status === 'executed' ? answer.action.receipt : null;
  if (!receipt) return { state: 'approved' };
  // A draft put on the planner's clock is «Programado», never «Aplicado»: nothing went out yet.
  if (receipt.scheduledFor) return { state: 'scheduled', undoable: receipt.revertPayload !== null };
  // «Aplicado» only over a confirming re-read; a change off the networks has nothing to read.
  const confirmed = receipt.verified === true || !action.writesPlatform;
  return { state: confirmed ? 'applied' : 'sent', undoable: receipt.revertPayload !== null };
}

const alertOf = (module: LiveModule): AlertData | null => {
  if (module.envelope.status !== 'ready') return null;
  const parsed = parseArchetypeData('alert', module.envelope.data);
  return parsed.ok ? parsed.data : null;
};

/**
 * The signed figure of an Action's own estimate, and what it counts when it says so briefly. The
 * sign is «−» (U+2212) and stays with its amount: «−$11.00 MXN» is drawn nowrap (Why), because a
 * line may otherwise break between «−» and «$», both prefix marks.
 */
function impactOf(action: LiveInboxAction, locale: LiveLocale): WaitingImpact | undefined {
  const figure = action.projectedImpact?.figures[0];
  if (!figure) return undefined;
  const sign = figure.value > 0 ? '+' : figure.value < 0 ? '−' : '';
  const value = `${sign}${formatFigure({ ...figure, value: Math.abs(figure.value) }, locale, inboxCopyFor(locale))}`;
  const label = figure.label.length <= 24 ? figure.label : undefined;
  return { value, ...(label ? { label } : {}), tone: 'good' };
}

function Why({ why, source }: { why: WaitingWhy; source: string }) {
  return (
    <>
      <em className="font-semibold text-[var(--live-ink)] not-italic">{source}</em>
      {why.change ? (
        <>
          {' · '}
          <span className="inline-flex items-baseline gap-[5px]" data-testid="live-ahora-change">
            <span className={why.change.words ? 'font-medium' : 'tabular-nums'}>
              {why.change.before}
            </span>
            <span className="text-[var(--live-ink-faint)]">→</span>
            <b
              className={cn(
                'text-[var(--live-ink)]',
                why.change.words ? 'font-semibold' : 'font-bold tabular-nums',
              )}
            >
              {why.change.after}
            </b>
          </span>
          {why.change.per ? ` ${why.change.per}` : null}
        </>
      ) : why.text ? (
        ` · ${why.text}`
      ) : null}
      {why.impact ? (
        <>
          {' · '}
          <span
            className={cn(
              'whitespace-nowrap font-semibold',
              why.impact.tone === 'good' && 'text-[var(--live-good-ink)]',
              why.impact.tone === 'bad' && 'text-[var(--live-bad-ink)]',
            )}
            data-testid="live-ahora-impact"
          >
            {why.impact.value}
          </span>
          {why.impact.label ? ` ${why.impact.label}` : null}
        </>
      ) : null}
    </>
  );
}

function HrefButton({
  module,
  label,
  href,
  look,
  icon,
}: {
  module: LiveModule | undefined;
  label: string;
  href: string;
  look: 'fix' | 'check' | 'plain';
  icon: 'plug' | 'open' | 'calendar';
}) {
  const handled = useHasActionHandler();
  const run = useArchetypeAction(module ?? ({ id: 'ahora-waiting' } as LiveModule));
  const Icon = icon === 'plug' ? Plug : icon === 'calendar' ? Calendar : SquareArrowOutUpRight;
  if (handled && module)
    return (
      <PlaceButton look={look} onClick={() => run({ label, kind: 'href', value: href })}>
        <Icon aria-hidden="true" />
        {label}
      </PlaceButton>
    );
  return (
    <Link className={placeButtonClass(look)} href={href}>
      <Icon aria-hidden="true" />
      {label}
    </Link>
  );
}

function PostRow({
  row,
  copy,
  children,
}: {
  row: WaitingRow;
  copy: AhoraPlaceCopy['waiting'];
  children: (button: React.ReactNode, why: React.ReactNode) => React.ReactNode;
}) {
  const planner = usePlannerLiveCopy();
  const live = useOptionalLiveContext();
  const canWrite = Boolean(live && !live.offline);
  const paused = useLivePaused();
  const refreshSoon = useRefreshSoon(row.module ?? ({ id: 'ahora-waiting' } as LiveModule));
  const item = row.item as NonNullable<WaitingRow['item']>;
  const post = useRescheduleFailedPost(item, planner, canWrite, refreshSoon);
  const dateLocale = copy.dateLocale;
  if (post.done) {
    const when = `${liveDayLabel(post.done.dayId, dateLocale)} · ${liveTimeLabel(post.done.time, dateLocale)}`;
    return children(
      null,
      <span className="text-[var(--live-good-ink)]" data-rescheduled="" role="status">
        <em className="font-semibold not-italic">{planner.rescheduled}</em> ·{' '}
        {planner.goesOut(when)}
        {post.done.rereadTime
          ? ` ${planner.confirmedOnReread(liveTimeLabel(post.done.rereadTime, dateLocale))}`
          : null}
      </span>,
    );
  }
  const button = row.button;
  let node: React.ReactNode = null;
  if (button.kind === 'reschedule') {
    node =
      paused && row.paid ? (
        <PlacePausedButton label={button.label} tag={copy.paused} />
      ) : post.reschedulable ? (
        <Popover onOpenChange={(next) => !post.busy && post.setOpen(next)} open={post.open}>
          <PopoverTrigger
            render={
              <PlaceButton data-action-kind="reschedule" look="fix">
                <Calendar aria-hidden="true" />
                {button.label}
              </PlaceButton>
            }
          />
          <PopoverContent align="end" className="w-auto p-3">
            <RescheduleWindow
              busy={post.busy}
              copy={planner}
              item={item}
              locale={dateLocale}
              onCancel={() => post.setOpen(false)}
              onConfirm={(dayId, time) => void post.confirm(dayId, time)}
            />
          </PopoverContent>
        </Popover>
      ) : (
        <HrefButton
          href={item.href ?? '/organic?tab=planner'}
          icon="calendar"
          label={button.label}
          look="fix"
          module={row.module}
        />
      );
  } else if (button.kind === 'href') {
    node = (
      <HrefButton
        href={button.href}
        icon={button.icon}
        label={button.label}
        look={button.tone === 'bad' ? 'fix' : button.tone === 'warn' ? 'check' : 'plain'}
        module={row.module}
      />
    );
  }
  return children(
    node,
    <>
      <Why source={row.source} why={row.why} />
      {post.refusal ? (
        <span className="block text-[var(--live-bad-ink)]" data-refusal="" role="alert">
          {post.refusal}
        </span>
      ) : null}
    </>,
  );
}

function AskButton({ row, module }: { row: WaitingRow; module: LiveModule }) {
  const run = useArchetypeAction(module);
  const button = row.button;
  if (button.kind !== 'ask') return null;
  return (
    <PlaceButton
      look="plain"
      onClick={() => run({ label: button.label, kind: 'ask', value: button.question })}
    >
      <Sparkles aria-hidden="true" />
      {button.label}
    </PlaceButton>
  );
}

function RowShell({
  row,
  why,
  button,
}: {
  row: WaitingRow;
  why: React.ReactNode;
  button: React.ReactNode;
}) {
  return (
    <div
      className="grid grid-cols-[22px_minmax(0,1fr)] items-center gap-x-2.5 gap-y-1.5 border-[var(--live-line-soft)] border-t py-[9px] first:border-t-0 @md/place:grid-cols-[22px_minmax(0,1fr)_auto]"
      data-row={row.key}
      data-testid="live-ahora-waiting-row"
    >
      <PlaceMark mark={row.mark} />
      <div className="min-w-0">
        <p className="font-semibold text-[13.5px] text-[var(--live-ink)] leading-snug">
          {row.title}
        </p>
        <p className={cn(PLACE_QUIET, 'mt-0.5', row.warn && 'text-[var(--live-warn-ink)]')}>
          {why}
        </p>
      </div>
      {button ? (
        <div className="col-start-2 justify-self-start @md/place:col-start-3 @md/place:justify-self-auto">
          {button}
        </div>
      ) : null}
    </div>
  );
}

function Row({
  row,
  copy,
  decided,
  onApply,
  onUndo,
}: {
  row: WaitingRow;
  copy: AhoraPlaceCopy['waiting'];
  decided: Decided | undefined;
  onApply: (action: LiveInboxAction) => void;
  onUndo: (action: LiveInboxAction) => void;
}) {
  const paused = useLivePaused();
  if (row.item)
    return (
      <PostRow copy={copy} row={row}>
        {(button, why) => <RowShell button={button} row={row} why={why} />}
      </PostRow>
    );
  const why = (
    <>
      <Why source={row.source} why={row.why} />
      {decided?.state === 'failed' ? (
        <span className="block text-[var(--live-bad-ink)]" role="alert">
          {decided.error ?? copy.failed}
        </span>
      ) : decided?.undoError ? (
        <span className="block text-[var(--live-bad-ink)]" role="alert">
          {decided.undoError}
        </span>
      ) : null}
    </>
  );
  const button = row.button;
  let node: React.ReactNode;
  if (row.paid && paused && button.kind !== 'review') {
    node = <PlacePausedButton label={button.label} tag={copy.paused} />;
  } else if (button.kind === 'ask' && row.module) {
    node = <AskButton module={row.module} row={row} />;
  } else if (button.kind === 'apply' && row.action) {
    const action = row.action;
    const undone =
      decided?.undo === 'undone'
        ? copy.undone
        : decided?.undo === 'undo_sent'
          ? copy.undoSent
          : decided?.undo === 'undo_approved'
            ? copy.undoApproved
            : null;
    node = undone ? (
      <span
        className={
          decided?.undo === 'undo_sent'
            ? 'font-semibold text-[12.5px] text-[var(--live-warn-ink)]'
            : PLACE_QUIET
        }
        data-state={decided?.undo}
        data-testid="live-ahora-undone"
        role="status"
      >
        {undone}
      </span>
    ) : decided?.state === 'applied' ||
      decided?.state === 'scheduled' ||
      decided?.state === 'sent' ? (
      <span className="inline-flex flex-wrap items-center gap-2">
        {decided.state === 'scheduled' ? (
          <span
            className="font-semibold text-[12.5px] text-[var(--live-good-ink)]"
            data-testid="live-ahora-scheduled"
            role="status"
          >
            {copy.scheduled}
          </span>
        ) : decided.state === 'applied' ? (
          <span
            className="inline-flex items-center gap-1 font-semibold text-[12.5px] text-[var(--live-good-ink)]"
            data-testid="live-ahora-applied"
            role="status"
          >
            <Check aria-hidden="true" className="size-3.5" />
            {button.platform ? copy.applied(button.platform) : copy.done}
          </span>
        ) : (
          <span
            className="font-semibold text-[12.5px] text-[var(--live-warn-ink)]"
            data-testid="live-ahora-sent"
            role="status"
          >
            {copy.sent}
          </span>
        )}
        {decided.undoable ? (
          <PlaceButton
            data-testid="live-ahora-undo"
            disabled={decided.undo === 'undoing'}
            look="plain"
            onClick={() => onUndo(action)}
          >
            <RotateCcw aria-hidden="true" />
            {decided.undo === 'undoing' ? copy.undoing : copy.undo}
          </PlaceButton>
        ) : null}
      </span>
    ) : decided?.state === 'approved' ? (
      <span className={PLACE_QUIET} role="status">
        {copy.approvedOnly}
      </span>
    ) : (
      <PlaceButton
        data-testid="live-ahora-apply"
        disabled={decided?.state === 'applying'}
        look="apply"
        onClick={() => onApply(action)}
      >
        <Play aria-hidden="true" />
        {decided?.state === 'applying' ? copy.applying : button.label}
      </PlaceButton>
    );
  } else {
    node = (
      <PlaceButton
        data-testid="live-ahora-review"
        look="plain"
        onClick={() => window.dispatchEvent(new Event(LIVE_OPEN_INBOX_EVENT))}
      >
        <Eye aria-hidden="true" />
        {button.label}
      </PlaceButton>
    );
  }
  return <RowShell button={node} row={row} why={why} />;
}

export function AhoraWaiting({
  title,
  members,
  locale,
  today,
  timeZone,
  tools,
}: {
  title: string;
  members: readonly LiveModule[];
  locale: LiveLocale;
  today: string | null;
  /** The brand's time zone: what «hoy» is when counting what was done today. */
  timeZone: string | null;
  tools?: React.ReactNode;
}) {
  const copy = ahoraPlaceCopy(locale).waiting;
  const live = useOptionalLiveContext();
  const brandId = live?.brandId ?? '';
  const paused = useLivePaused();
  const list = useInboxList(brandId, 'pending', Boolean(brandId));
  const approve = useApproveAction(brandId);
  const revert = useRevertAction(brandId);
  const [decided, setDecided] = useState<Record<string, Decided>>({});
  const [all, setAll] = useState(false);

  const posts = useMemo(() => {
    const module = members.find((member) => member.type === 'publish-failed-alert');
    const data = module ? alertOf(module) : null;
    return module && data?.items?.length ? { module, data } : null;
  }, [members]);
  const scouts = useMemo(
    () =>
      members.flatMap((module) => {
        if (module.type !== 'watchman-paid-alert') return [];
        const data = alertOf(module);
        return data ? [{ module, data }] : [];
      }),
    [members],
  );
  const access = list.data?.access;
  const pending = list.data?.actions;
  const actions = useMemo(() => {
    const held = pending ?? [];
    const ids = new Set(held.map((action) => action.id));
    // An Action decided here stays on its row with its result after the queue drops it.
    const kept = Object.values(decided)
      .filter((entry) => !ids.has(entry.action.id))
      .map((entry) => entry.action);
    return [...held, ...kept];
  }, [pending, decided]);
  const rows = useMemo(
    () =>
      waitingRows({
        posts,
        scouts,
        actions,
        decidable: (action) =>
          Boolean(access) &&
          prelaunchTargetOfAction(action) === null &&
          (canDecide(action, access as NonNullable<typeof access>) || action.id in decided),
        impactOf: (action) => impactOf(action, locale),
        locale,
        today,
      }),
    [posts, scouts, actions, access, decided, locale, today],
  );

  const apply = async (action: LiveInboxAction) => {
    setDecided((held) => ({ ...held, [action.id]: { action, state: 'applying' } }));
    try {
      const answer = await approve.mutateAsync({ id: action.id });
      setDecided((held) => ({ ...held, [action.id]: { action, ...decidedOf(action, answer) } }));
    } catch (error) {
      setDecided((held) => ({
        ...held,
        [action.id]: { action, state: 'failed', error: liveErrorText(error, locale, copy.failed) },
      }));
    }
  };

  /** «Deshacer»: the reverse Action is the person's decision, filed and approved in one step. */
  const undo = async (action: LiveInboxAction) => {
    const settle = (next: Partial<Decided>) =>
      setDecided((held) => {
        const entry = held[action.id];
        return entry ? { ...held, [action.id]: { ...entry, ...next } } : held;
      });
    settle({ undo: 'undoing', undoError: undefined });
    try {
      const reverse = await revert.mutateAsync(action.id);
      const answer = await approve.mutateAsync({ id: reverse.action.id });
      const back = decidedOf(reverse.action, answer);
      if (back.state === 'failed')
        settle({ undo: undefined, undoError: back.error ?? copy.failed });
      else
        settle({
          undo:
            back.state === 'applied'
              ? 'undone'
              : back.state === 'sent' || back.state === 'scheduled'
                ? 'undo_sent'
                : 'undo_approved',
        });
    } catch (error) {
      settle({ undo: undefined, undoError: liveErrorText(error, locale, copy.failed) });
    }
  };

  const shown = all ? rows : rows.slice(0, WAITING_SHOWN);
  const rest = rows.slice(shown.length);
  // With nothing summed up, the footer says how much of today's queue is done (the inbox's history:
  // what was approved today, by this reader when the shell knows who reads).
  const history = useInboxList(
    brandId,
    'history',
    Boolean(brandId) && Boolean(today && timeZone) && rows.length <= WAITING_SHOWN,
  );
  const reader = live?.readerId ?? null;
  const doneToday =
    today && timeZone
      ? (history.data?.actions ?? []).filter(
          (action) =>
            action.decidedAt !== null &&
            action.status === 'executed' &&
            (reader === null || action.decidedBy === reader) &&
            ahoraDayOf(action.decidedAt, timeZone) === today,
        ).length
      : 0;
  const open = rows.filter((row) => !row.action || !(row.action.id in decided)).length;
  return (
    <div
      className={cn(PLACE_CARD, 'group/place @container/place px-4 pt-3.5 pb-1.5')}
      data-testid="live-ahora-waiting"
    >
      <PlaceHead
        aside={paused ? copy.subPaused : copy.sub}
        count={rows.length}
        title={title}
        tools={tools}
      />
      <div className="mt-2 flex flex-col">
        {rows.length === 0 && list.isLoading ? (
          <div className="flex flex-col gap-2 py-2">
            <LiveShimmer className="h-10" />
            <LiveShimmer className="h-10" />
          </div>
        ) : rows.length === 0 ? (
          <p className={cn(PLACE_QUIET, 'py-[9px]')}>{copy.empty}</p>
        ) : (
          shown.map((row) => (
            <Row
              copy={copy}
              decided={row.action ? decided[row.action.id] : undefined}
              key={row.key}
              onApply={(action) => void apply(action)}
              onUndo={(action) => void undo(action)}
              row={row}
            />
          ))
        )}
      </div>
      {rest.length > 0 ? (
        <div
          className="flex items-center gap-1.5 border-[var(--live-line-soft)] border-t pt-[9px] pb-2 text-[12.5px] text-[var(--live-ink-muted)]"
          data-testid="live-ahora-waiting-more"
        >
          <span>{copy.more(rest.length, waitingMore(rest, locale))}</span>
          <button
            className="ml-auto whitespace-nowrap font-semibold text-[var(--live-primary)] hover:underline"
            onClick={() => setAll(true)}
            type="button"
          >
            {copy.seeAll(rows.length)}
          </button>
        </div>
      ) : doneToday > 0 ? (
        <p
          className="border-[var(--live-line-soft)] border-t pt-[9px] pb-2 text-[12.5px] text-[var(--live-ink-muted)]"
          data-testid="live-ahora-waiting-done"
        >
          {copy.doneToday(doneToday, doneToday + open)}
        </p>
      ) : null}
    </div>
  );
}
