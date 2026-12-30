'use client';

// The grey cards Live proposes during a call (screens 3a to 6) and the section that holds them.
// A card quotes the call's exact words, who said them and the minute; it shows in grey what it
// would add or change, and it has two actions: the main one (Agregar / Cambiar / Aplicar en Meta)
// and «Descartar». What it says after a tap follows the re-read rule: «Agregado» only once the
// module read, «Aplicado en Meta» only once Meta was read back; a failure says what happened.
// «Agregar todas» approves board cards only: a change on Meta never goes in «todas».

import {
  type CallCard,
  type CallCardQuote,
  callCardBudgetWords,
  callCardsForApproveAll,
  callClockOf,
} from '@continuum/contracts';
import type { ReactNode } from 'react';
import {
  ArrowRight,
  ChartLine,
  Check,
  CircleAlert,
  Coins,
  FileText,
  ListChecks,
  Pause,
  Plus,
  RotateCcw,
  Spinner,
  SquareArrowOutUpRight,
  Trash2,
  TriangleAlert,
  Undo2,
} from '@/components/icons';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { CallCardButton } from './api';
import type { CallLiveCopy, CallLiveLocale } from './copy';

export type CallCardActions = {
  approve(card: CallCard): void;
  approveAll(): void;
  press(button: CallCardButton, card: CallCard): void;
  openExecute?(executionId: string): void;
};

export type CallCardsView = {
  copy: CallLiveCopy;
  locale: CallLiveLocale;
  /** The signed-in person, so their own approval reads «Lo aprobaste tú». */
  me: string | null;
  canApproveBoard: boolean;
  canApprovePlatform: boolean;
  /** Cards whose button is on its way (the tap is answered). */
  busy: ReadonlySet<string>;
  phone?: boolean;
};

const BOX = 'rounded-[var(--live-radius-lg)] border p-4';
const GREY_CARD = cn(BOX, 'border-dashed border-[var(--live-line)] bg-[var(--live-surface)]');

/** The one filled button of a call screen (Agregar, Agregar todas, Empezar, Conservar…), in Live's primary. */
export const CALL_PRIMARY =
  'border-transparent bg-[var(--live-primary)] text-[var(--live-on-primary)] [--btn-fill:color-mix(in_oklab,var(--live-primary),black_12%)] hover:text-[var(--live-on-primary)]';
/** «Detener»: filled red, only on the computer that shares. */
export const CALL_STOP =
  'border-transparent bg-[var(--live-bad)] text-[var(--live-on-primary)] [--btn-fill:color-mix(in_oklab,var(--live-bad),black_12%)] hover:text-[var(--live-on-primary)]';
const SETTLED_CARD = cn(BOX, 'border-[var(--live-line)] bg-[var(--live-surface)]');
const KIND_LABEL = 'flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-[var(--live-ink-muted)]';

type Tone = 'good' | 'busy' | 'bad' | 'quiet';

const TONE: Record<Tone, string> = {
  good: 'bg-[color-mix(in_oklab,var(--live-good)_14%,transparent)] text-[var(--live-good-ink)]',
  busy: 'bg-[color-mix(in_oklab,var(--live-primary)_10%,transparent)] text-[var(--live-primary)]',
  bad: 'bg-[color-mix(in_oklab,var(--live-bad)_12%,transparent)] text-[var(--live-bad-ink)]',
  quiet: 'bg-[var(--live-sunken)] text-[var(--live-ink-muted)]',
};

export function CallPill({ tone, children, testId }: { tone: Tone; children: ReactNode; testId?: string }) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap',
        TONE[tone],
      )}
      data-testid={testId ?? 'call-pill'}
      data-tone={tone}
    >
      {tone === 'good' ? <Check className="size-3" aria-hidden="true" /> : null}
      {tone === 'busy' ? (
        <Spinner className="size-3 animate-spin motion-reduce:animate-none" aria-hidden="true" />
      ) : null}
      {tone === 'bad' ? <CircleAlert className="size-3" aria-hidden="true" /> : null}
      {children}
    </span>
  );
}

/** «Diego» from the transcript's own speaker mark; the side's name when only the side is known. */
export function speakerOf(quote: CallCardQuote, copy: CallLiveCopy): string {
  if (quote.speaker && quote.speaker !== 'Cliente' && quote.speaker !== 'Agencia') return quote.speaker;
  if (quote.side === 'agency') return copy.locale === 'es' ? 'Agencia' : 'Agency';
  return copy.locale === 'es' ? 'Cliente' : 'Client';
}

/** The quote block: the exact words, then who and when (and what a «lo» pointed to). */
export function CallQuote({
  card,
  copy,
  inline = false,
}: {
  card: Pick<CallCard, 'quote' | 'resolves'>;
  copy: CallLiveCopy;
  inline?: boolean;
}) {
  const who = speakerOf(card.quote, copy);
  const clock = card.quote.atSeconds === null ? null : callClockOf(card.quote.atSeconds);
  const text = copy.locale === 'es' ? `«${card.quote.text}»` : `“${card.quote.text}”`;
  if (inline) {
    return (
      <p className="flex min-w-0 items-center gap-1 text-[11px] text-[var(--live-ink-muted)]" data-testid="call-quote">
        <span aria-hidden="true">❝</span>
        <span className="truncate">
          {text} · {clock ? copy.quoteInline(who, clock) : who}
        </span>
      </p>
    );
  }
  return (
    <blockquote
      className="flex flex-col gap-0.5 border-l-2 border-[var(--live-line)] pl-3"
      data-testid="call-quote"
    >
      <p className="text-sm text-[var(--live-ink)]">{text}</p>
      <p className="text-[11px] text-[var(--live-ink-muted)]">
        {clock ? copy.quoteBy(who, clock) : who}
        {card.resolves ? ` · ${card.resolves}` : ''}
      </p>
    </blockquote>
  );
}

/** «Lo aprobó Marco, desde su celular · min 08:31», or «Lo aprobaste tú…». */
export function approvalLine(card: CallCard, copy: CallLiveCopy, me: string | null): string | null {
  const approval = card.approval;
  if (!approval) return null;
  const clock = approval.atSeconds === null ? null : callClockOf(approval.atSeconds);
  if (me && approval.userId === me) return copy.approvedByYou(clock, approval.via === 'phone');
  return approval.via === 'phone'
    ? copy.approvedByPhone(approval.name, clock)
    : copy.approvedBy(approval.name, clock);
}

function Initials({ name }: { name: string }) {
  const letters = name
    .split(/\s+/)
    .map((part) => part[0] ?? '')
    .join('')
    .slice(0, 2)
    .toUpperCase();
  return (
    <span
      aria-hidden="true"
      className="inline-flex size-4 shrink-0 items-center justify-center rounded-full bg-[var(--live-primary)] text-[8px] font-semibold text-[var(--live-on-primary)]"
    >
      {letters}
    </span>
  );
}

export function ApprovalLine({ card, copy, me, extra }: { card: CallCard; copy: CallLiveCopy; me: string | null; extra?: string }) {
  const line = approvalLine(card, copy, me);
  if (!line || !card.approval) return null;
  return (
    <p className="flex min-w-0 items-center gap-1.5 text-[11px] text-[var(--live-ink-muted)]" data-testid="call-approval">
      <Initials name={card.approval.name} />
      <span className="truncate">
        {line}
        {extra ? ` · ${extra}` : ''}
      </span>
    </p>
  );
}

const PLATFORM_WORDS = /(Meta|Google|TikTok|Instagram|Facebook|LinkedIn|YouTube)/g;

/** The grey rows of what a new module would add, named by the platforms it reads. */
function WouldAdd({ card, copy }: { card: CallCard; copy: CallLiveCopy }) {
  const reads = card.target.kind === 'new_module' ? (card.target.reads ?? '') : '';
  const names = [...new Set(reads.match(PLATFORM_WORDS) ?? [])].slice(0, 3);
  const rows = names.length > 0 ? names : ['', ''];
  return (
    <div className="flex flex-col gap-2 rounded-[var(--live-radius-md)] bg-[var(--live-surface)] p-3">
      <p className="text-[10px] uppercase tracking-wide text-[var(--live-ink-faint)]">{copy.wouldAdd}</p>
      {card.target.kind === 'note' ? (
        <p className="text-sm text-[var(--live-ink)]">{card.target.text}</p>
      ) : (
        rows.map((name, index) => (
          <div className="flex items-center gap-3 text-[11px] text-[var(--live-ink-muted)]" key={`${name}-${index}`}>
            <span className="w-14 shrink-0">{name}</span>
            <span
              aria-hidden="true"
              className="h-2 rounded-full bg-[var(--live-line)]"
              style={{ width: `${70 - index * 28}%` }}
            />
          </div>
        ))
      )}
    </div>
  );
}

function paramsLine(params: Record<string, string | number | boolean>): string {
  return Object.entries(params)
    .map(([key, value]) => `${key}: ${String(value)}`)
    .join(' · ');
}

/** «Ahora» and «Con el cambio» side by side; what the change adds waits dashed, not read yet. */
function BeforeAfter({ card, copy }: { card: CallCard; copy: CallLiveCopy }) {
  if (card.target.kind !== 'change_module') return null;
  const { before, after, adds, moduleTitle } = card.target;
  return (
    <div className="grid grid-cols-1 items-center gap-3 sm:grid-cols-[1fr_auto_1fr]">
      <div className="flex flex-col gap-1 rounded-[var(--live-radius-md)] bg-[var(--live-surface)] p-3">
        <p className="text-[10px] uppercase tracking-wide text-[var(--live-ink-faint)]">{copy.now}</p>
        <p className="text-sm text-[var(--live-ink)]">{moduleTitle}</p>
        <p className="text-[11px] text-[var(--live-ink-muted)]">{paramsLine(before.params)}</p>
      </div>
      <ArrowRight className="mx-auto size-4 text-[var(--live-ink-faint)] max-sm:rotate-90" aria-hidden="true" />
      <div className="flex flex-col gap-1 rounded-[var(--live-radius-md)] border border-[var(--live-primary)] bg-[var(--live-surface)] p-3">
        <p className="text-[10px] uppercase tracking-wide text-[var(--live-primary)]">{copy.withChange}</p>
        <p className="text-sm text-[var(--live-ink)]">{moduleTitle}</p>
        <p className="text-[11px] text-[var(--live-ink-muted)]">{paramsLine(after.params)}</p>
        {adds ? (
          <p className="inline-flex items-center gap-1.5 self-start rounded-full border border-dashed border-[var(--live-ink-faint)] px-2 py-0.5 text-[11px] text-[var(--live-ink-muted)]">
            + {adds}
          </p>
        ) : null}
      </div>
    </div>
  );
}

function statusWord(copy: CallLiveCopy, value: string | number | null): string {
  if (value === null) return '—';
  return typeof value === 'string' ? (copy.statusWord[value] ?? value) : String(value);
}

/** The ad and the field: «Estado Activo → Pausado», «Presupuesto diario $500 MXN → $5000 MXN». */
function PlatformDiff({ card, copy }: { card: CallCard; copy: CallLiveCopy }) {
  if (card.target.kind !== 'platform_change') return null;
  const { entityName, field } = card.target;
  const label = field === 'status' ? copy.status : copy.budget;
  // A budget is in the platform's minor units: said in the account's money, as the title says it.
  const money = callCardBudgetWords(card.target, copy.locale);
  const before = money ? money.before : statusWord(copy, card.target.before);
  const after = money ? money.after : statusWord(copy, card.target.after);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-3 rounded-[var(--live-radius-md)] border border-[var(--live-line-soft)] bg-[var(--live-surface)] px-3 py-2.5">
        <span
          aria-hidden="true"
          className="flex size-9 shrink-0 items-center justify-center rounded-[var(--live-radius-sm)] bg-[var(--live-sunken)] text-[var(--live-ink-muted)]"
        >
          {field === 'status' ? <Pause className="size-4" /> : <Coins className="size-4" />}
        </span>
        <p className="min-w-0 truncate text-sm font-medium text-[var(--live-ink)]">{entityName}</p>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-[var(--live-radius-md)] border border-[var(--live-line-soft)] bg-[var(--live-surface)] px-3 py-2.5 text-sm">
        <span className="w-28 text-[12px] text-[var(--live-ink-muted)]">{label}</span>
        <span className="text-[var(--live-ink-muted)] line-through">{before}</span>
        <ArrowRight className="size-3.5 text-[var(--live-ink-faint)]" aria-hidden="true" />
        <span className="font-semibold text-[var(--live-ink)]">{after}</span>
      </div>
    </div>
  );
}

function PlatformChip() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--live-platform-meta-soft)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--live-platform-meta-ink)] normal-case tracking-normal">
      <span aria-hidden="true" className="size-1.5 rounded-full bg-[var(--live-platform-meta)]" />
      Meta
    </span>
  );
}

function kindHeader(card: CallCard, copy: CallLiveCopy): ReactNode {
  switch (card.target.kind) {
    case 'new_module':
      return (
        <>
          <Plus className="size-3" aria-hidden="true" />
          {copy.kindNew}
        </>
      );
    case 'change_module':
      return (
        <>
          <ChartLine className="size-3" aria-hidden="true" />
          {copy.kindChange}
        </>
      );
    case 'note':
      return (
        <>
          <FileText className="size-3" aria-hidden="true" />
          {copy.kindNote}
        </>
      );
    case 'platform_change':
      return (
        <>
          {copy.kindPlatform}
          <PlatformChip />
        </>
      );
  }
}

function pillOf(card: CallCard, copy: CallLiveCopy): ReactNode {
  const words = (es: string, en: string) => (copy.locale === 'es' ? es : en);
  switch (card.status) {
    case 'proposed':
      return card.target.kind === 'platform_change' ? (
        <CallPill tone="quiet">{words('Por aprobar', 'To approve')}</CallPill>
      ) : (
        <span className="text-[11px] text-[var(--live-ink-muted)]">{copy.byJaina}</span>
      );
    case 'applying':
      return (
        <CallPill tone="busy">
          {card.target.kind === 'platform_change'
            ? words('Aplicando…', 'Applying…')
            : card.target.kind === 'change_module'
              ? words('Cambiando…', 'Changing…')
              : words('Agregando…', 'Adding…')}
        </CallPill>
      );
    case 'added':
      return <CallPill tone="good">{card.target.kind === 'note' ? words('Agregada', 'Added') : words('Agregado', 'Added')}</CallPill>;
    case 'changed':
      return <CallPill tone="good">{words('Cambiado', 'Changed')}</CallPill>;
    case 'applied':
      return <CallPill tone="good">{words('Aplicado en Meta', 'Applied on Meta')}</CallPill>;
    case 'read_failed':
      return <CallPill tone="bad">{copy.notRead}</CallPill>;
    case 'not_applied':
      return <CallPill tone="bad">{words('No se aplicó', 'Not applied')}</CallPill>;
    case 'discarded':
      return <CallPill tone="quiet">{words('Descartado', 'Discarded')}</CallPill>;
    case 'undone':
      return <CallPill tone="quiet">{words('Deshecho', 'Undone')}</CallPill>;
  }
}

function mainLabel(card: CallCard, copy: CallLiveCopy): string {
  if (card.target.kind === 'platform_change') return copy.applyMeta;
  if (card.target.kind === 'change_module') return copy.change;
  return copy.add;
}

function footNote(card: CallCard, copy: CallLiveCopy): string {
  switch (card.target.kind) {
    case 'note':
      return copy.noMetaChange;
    case 'new_module':
      return card.target.reads ? copy.reads(card.target.reads) : '';
    case 'change_module':
      return card.target.reads ? copy.readsChange(card.target.reads) : '';
    case 'platform_change':
      return '';
  }
}

/**
 * The red box of a failure: what happened, in the card's language, first words in bold. `detail`
 * (a module's raw reason, when the box says it in other words) rides as its tooltip and marks the
 * box as the module's reason.
 */
export function FailureBox({ text, detail }: { text: string; detail?: string }) {
  const [first, ...rest] = text.split(/(?<=\.)\s/);
  return (
    <p
      className="flex items-start gap-2 rounded-[var(--live-radius-md)] bg-[color-mix(in_oklab,var(--live-bad)_10%,transparent)] px-3 py-2.5 text-[13px] text-[var(--live-bad-ink)]"
      data-testid="call-failure"
      role="status"
      {...(detail === undefined ? {} : { 'data-envelope-reason': '', title: detail })}
    >
      <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span>
        <strong className="font-semibold">{first}</strong>
        {rest.length > 0 ? ` ${rest.join(' ')}` : ''}
      </span>
    </p>
  );
}

function PlatformSteps({ card, copy }: { card: CallCard; copy: CallLiveCopy }) {
  const approver = card.approval?.name ?? '';
  const clock = card.approval?.atSeconds == null ? null : callClockOf(card.approval.atSeconds);
  const done = [copy.stepApproved(approver) + (clock ? ` · min ${clock}` : ''), copy.stepPreview, copy.stepSent];
  return (
    <ol className="flex flex-col gap-1.5 text-[13px]" data-testid="call-platform-steps">
      {done.map((line) => (
        <li className="flex items-center gap-2 text-[var(--live-ink)]" key={line}>
          <Check className="size-3.5 text-[var(--live-good-ink)]" aria-hidden="true" />
          {line}
        </li>
      ))}
      <li className="flex items-center gap-2 font-medium text-[var(--live-primary)]">
        <Spinner className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
        {card.outcome?.reason ? card.outcome.reason[copy.locale] : copy.stepRereading}
      </li>
    </ol>
  );
}

export function CallCardView({
  card,
  view,
  actions,
}: {
  card: CallCard;
  view: CallCardsView;
  actions: CallCardActions;
}) {
  const { copy, phone } = view;
  const busy = view.busy.has(card.id);
  const isPlatform = card.target.kind === 'platform_change';
  const canApprove = isPlatform ? view.canApprovePlatform : view.canApproveBoard;
  const proposed = card.status === 'proposed';
  const executionId = card.target.kind === 'platform_change' ? card.target.executionId : null;
  const size = phone ? 'lg' : 'sm';
  const seeExecute =
    executionId && actions.openExecute ? (
      <Button
        className="ml-auto"
        size="sm"
        variant="link"
        onClick={() => actions.openExecute?.(executionId)}
        data-testid="call-card-execute"
      >
        {copy.seeInExecute}
        <SquareArrowOutUpRight aria-hidden="true" />
      </Button>
    ) : null;
  const reason = card.outcome?.reason?.[copy.locale] ?? null;

  return (
    <article
      className={cn(proposed ? GREY_CARD : SETTLED_CARD, 'flex min-w-0 flex-col gap-3')}
      data-testid="call-card"
      data-card-id={card.id}
      data-kind={card.target.kind}
      data-status={card.status}
      aria-label={card.title}
    >
      <header className="flex min-w-0 items-center justify-between gap-2">
        <p className={KIND_LABEL}>{kindHeader(card, copy)}</p>
        {pillOf(card, copy)}
      </header>
      <h3 className={cn('font-semibold text-[var(--live-ink)]', phone ? 'text-lg' : 'text-[15px]')}>
        {card.title}
      </h3>
      {card.status !== 'applying' || !isPlatform ? <CallQuote card={card} copy={copy} /> : null}

      {card.target.kind === 'new_module' || card.target.kind === 'note' ? (
        proposed ? (
          <WouldAdd card={card} copy={copy} />
        ) : card.target.kind === 'note' ? (
          <p className="text-sm text-[var(--live-ink)]">{card.target.text}</p>
        ) : null
      ) : null}
      {card.target.kind === 'change_module' && proposed ? <BeforeAfter card={card} copy={copy} /> : null}
      {isPlatform ? <PlatformDiff card={card} copy={copy} /> : null}

      {isPlatform && proposed && card.target.kind === 'platform_change' ? (
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-[var(--live-line-soft)] pb-3 text-[11px] text-[var(--live-ink-muted)]">
          <span className="inline-flex items-center gap-1">
            <ListChecks className="size-3" aria-hidden="true" />
            {copy.viaExecute}
          </span>
          {card.target.credits !== null ? (
            <span className="inline-flex items-center gap-1">
              <Coins className="size-3" aria-hidden="true" />
              {copy.credits(card.target.credits)}
            </span>
          ) : null}
          {card.target.undoable ? (
            <span className="inline-flex items-center gap-1">
              <Undo2 className="size-3" aria-hidden="true" />
              {copy.undoable}
            </span>
          ) : null}
        </p>
      ) : null}

      {isPlatform && card.status === 'applying' ? <PlatformSteps card={card} copy={copy} /> : null}
      {card.status === 'not_applied' || (card.status === 'read_failed' && !card.moduleId) ? (
        reason ? <FailureBox text={reason} /> : null
      ) : null}
      {card.status === 'applied' ? (
        <p className="flex items-center gap-1.5 text-[12px] text-[var(--live-good-ink)]">
          <Check className="size-3.5" aria-hidden="true" />
          {copy.confirmedOnRead}
        </p>
      ) : null}
      {card.approval && !proposed && (card.status !== 'applying' || !isPlatform) ? (
        <ApprovalLine card={card} copy={copy} me={view.me} />
      ) : null}

      {proposed ? (
        <footer className="flex flex-wrap items-center gap-2 pt-1">
          {canApprove ? (
            <Button
              size={size}
              disabled={busy}
              onClick={() => actions.approve(card)}
              data-testid="call-card-approve"
              variant="cta"
              className={cn(CALL_PRIMARY, phone && 'h-12 px-6 text-base')}
            >
              {isPlatform ? <Pause aria-hidden="true" /> : card.target.kind === 'change_module' ? <Check aria-hidden="true" /> : <Plus aria-hidden="true" />}
              {mainLabel(card, copy)}
            </Button>
          ) : null}
          <Button
            size={size}
            variant={phone ? 'outline' : 'ghost'}
            disabled={busy || !canApprove}
            onClick={() => actions.press('discard', card)}
            data-testid="call-card-discard"
            className={phone ? 'h-12 px-6 text-base' : undefined}
          >
            {copy.discard}
          </Button>
          {footNote(card, copy) ? (
            <span className="ml-auto text-[11px] text-[var(--live-ink-muted)]">{footNote(card, copy)}</span>
          ) : null}
        </footer>
      ) : null}

      {isPlatform && card.status === 'applying' ? (
        <footer className="flex flex-wrap items-center gap-2 border-t border-[var(--live-line-soft)] pt-3">
          <span className="text-[12px] text-[var(--live-ink-muted)]">{copy.notYetApplied}</span>
          {seeExecute}
        </footer>
      ) : null}
      {card.status === 'applied' || card.status === 'changed' ? (
        <footer className="flex flex-wrap items-center gap-2 border-t border-[var(--live-line-soft)] pt-3">
          {card.target.kind === 'platform_change' && !card.target.undoable ? null : (
            <Button size="sm" variant="outline" disabled={busy} onClick={() => actions.press('undo', card)} data-testid="call-card-undo">
              <Undo2 aria-hidden="true" />
              {copy.undo}
            </Button>
          )}
          {seeExecute}
        </footer>
      ) : null}
      {card.status === 'not_applied' ? (
        <footer className="flex flex-wrap items-center gap-2 border-t border-[var(--live-line-soft)] pt-3">
          <Button size="sm" variant="outline" disabled={busy} onClick={() => actions.press('retry', card)} data-testid="call-card-retry">
            <RotateCcw aria-hidden="true" />
            {copy.retry}
          </Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => actions.press('discard', card)}>
            {copy.discard}
          </Button>
          {seeExecute}
        </footer>
      ) : null}
      {card.status === 'read_failed' && !card.moduleId ? (
        <footer className="flex flex-wrap items-center gap-2 pt-1">
          <Button size="sm" variant="outline" disabled={busy} onClick={() => actions.press('retry', card)}>
            <RotateCcw aria-hidden="true" />
            {copy.readAgain}
          </Button>
        </footer>
      ) : null}
    </article>
  );
}

/** What a module placed from a card says on the board: its pill, its quote, who approved it. */
export function callModuleCardMark({
  card,
  view,
  actions,
}: {
  card: CallCard;
  view: CallCardsView;
  actions: CallCardActions;
}): { pill: ReactNode; under: ReactNode; outline: 'dashed' | null; failed?: boolean } {
  const { copy } = view;
  const busy = view.busy.has(card.id);
  if (card.target.kind === 'change_module' && card.status === 'proposed') {
    return { pill: <CallPill tone="quiet">{copy.proposedChange}</CallPill>, under: null, outline: 'dashed' };
  }
  const pill = pillOf(card, copy);
  const reading = card.status === 'applying';
  const reason = card.outcome?.reason?.[copy.locale] ?? null;
  const under = (
    <>
      <CallQuote card={card} copy={copy} inline />
      {card.status === 'read_failed' ? (
        <div className="flex flex-col gap-2 pt-1">
          {reason ? <FailureBox text={reason} /> : null}
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" disabled={busy} onClick={() => actions.press('retry', card)} data-testid="call-module-retry">
              <RotateCcw aria-hidden="true" />
              {copy.readAgain}
            </Button>
            {card.target.kind === 'new_module' ? (
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => actions.press('remove', card)} data-testid="call-module-remove">
                <Trash2 aria-hidden="true" />
                {copy.removeFromBoard}
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
      <ApprovalLine card={card} copy={copy} me={view.me} extra={reading ? copy.readingMeta : undefined} />
      {card.status === 'changed' ? (
        <div>
          <Button size="xs" variant="ghost" disabled={busy} onClick={() => actions.press('undo', card)} data-testid="call-module-undo">
            <Undo2 aria-hidden="true" />
            {copy.undo}
          </Button>
        </div>
      ) : null}
    </>
  );
  return { pill, under, outline: null, failed: card.status === 'read_failed' };
}

/** The cards that show in the proposals section: everything not living on a module of the board. */
export function cardsInSection(cards: readonly CallCard[]): CallCard[] {
  return cards.filter((card) => {
    if (card.status === 'discarded' || card.status === 'undone') return false;
    if (card.target.kind === 'platform_change') return true;
    if (card.status === 'proposed') return true;
    if (card.target.kind === 'note') return card.status === 'added';
    // A module card lives on its module once one is placed.
    return !card.moduleId;
  });
}

export function CallProposals({
  cards,
  view,
  actions,
  emptyHint = true,
  approveAllHere = true,
  beside,
}: {
  cards: readonly CallCard[];
  view: CallCardsView;
  actions: CallCardActions;
  emptyHint?: boolean;
  /** False when the board's header already offers «Agregar todas» (a kept board during a call). */
  approveAllHere?: boolean;
  /** Cards drawn beside the module they are about (screen 12): counted here, drawn there. */
  beside?: ReadonlySet<string>;
}) {
  const { copy, phone } = view;
  const inSection = cardsInSection(cards);
  const shown = beside?.size ? inSection.filter((card) => !beside.has(card.id)) : inSection;
  const waiting = cards.filter((card) => card.status === 'proposed').length;
  const all = callCardsForApproveAll(cards);
  const approveAll =
    approveAllHere && all.length > 0 && view.canApproveBoard ? (
      <Button size="sm" variant="cta" className={CALL_PRIMARY} onClick={actions.approveAll} data-testid="call-approve-all">
        <ListChecks aria-hidden="true" />
        {copy.approveAll(all.length)}
      </Button>
    ) : null;

  // Every card is drawn beside its module and the board's header already offers «Agregar todas».
  if (inSection.length > 0 && shown.length === 0 && !approveAll && !phone) return null;
  if (inSection.length === 0) {
    return emptyHint ? (
      <div
        className="flex items-start gap-3 rounded-[var(--live-radius-lg)] border border-dashed border-[var(--live-line)] p-5"
        data-testid="call-proposals-empty"
      >
        <span aria-hidden="true" className="text-[var(--live-primary)]">✦</span>
        <div className="flex flex-col gap-1">
          <p className="text-sm font-semibold text-[var(--live-ink)]">{copy.emptyTitle}</p>
          <p className="text-sm text-[var(--live-ink-muted)]">{copy.emptyBody}</p>
        </div>
      </div>
    ) : null;
  }

  return (
    <section className="flex min-w-0 flex-col gap-4" aria-label={copy.proposals} data-testid="call-proposals">
      {phone ? (
        <p className="text-sm text-[var(--live-ink-muted)]">
          {copy.phoneToApprove(waiting)}
          {all.length > 0 && view.canApproveBoard ? (
            <>
              {' · '}
              <button
                type="button"
                className="font-semibold text-[var(--live-primary)]"
                onClick={actions.approveAll}
                data-testid="call-approve-all"
              >
                {copy.approveAllShort}
              </button>
            </>
          ) : null}
        </p>
      ) : (
        <header className="flex items-center gap-3">
          <h2 className="text-xl font-semibold text-[var(--live-ink)]">{copy.proposals}</h2>
          {waiting > 0 ? <span className="text-sm text-[var(--live-ink-muted)]">{copy.toApprove(waiting)}</span> : null}
          <span className="ml-auto">{approveAll}</span>
        </header>
      )}
      {shown.length > 0 ? (
      <div className="grid grid-cols-1 gap-4 @3xl/live-canvas:grid-cols-2 @6xl/live-canvas:grid-cols-3">
        {shown.map((card) => (
          <div
            className={card.target.kind === 'platform_change' ? '@6xl/live-canvas:col-span-2' : undefined}
            key={card.id}
          >
            <CallCardView card={card} view={view} actions={actions} />
          </div>
        ))}
      </div>
      ) : null}
    </section>
  );
}
