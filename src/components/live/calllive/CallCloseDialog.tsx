'use client';

// «La llamada terminó» (screens 7 and 9). Left: what is on the board now — modules added and
// changed, dated notes, what could not be read, what was discarded — and what went to Meta through
// Ejecutar, each with what confirmed it. Right: the requests that got no card, each a task for
// Ejecutar with an owner and a day the person can change (a client's task goes to «Qué falta del
// cliente»). Below: keep the board for the next call (pre-selected, with its name) or archive it.
// Nothing is saved or created until the button, whose words say exactly what it will do.

import {
  type CallCard,
  type CallLiveCloseResponse,
  type CallRequest,
  type CallTaskDraft,
  type CallTaskOwner,
  type CallViewer,
  callClockOf,
  callSummaryOf,
} from '@continuum/contracts';
import { type ReactNode, useEffect, useId, useMemo, useState } from 'react';
import {
  Archive,
  Bookmark,
  CalendarDays,
  ChartLine,
  Check,
  ChevronDown,
  CircleAlert,
  FileText,
  Pause,
  Pencil,
  TriangleAlert,
  X,
} from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { CALL_PRIMARY, CallPill, speakerOf } from './CallCards';
import { type CallLiveCopy, callDayOf, callHourOf } from './copy';

export type CallCloseDecision = {
  tasks: CallTaskDraft[];
  board: { action: 'keep'; name: string } | { action: 'archive' };
};

export type CallCloseDialogProps = {
  copy: CallLiveCopy;
  open: boolean;
  closed: CallLiveCloseResponse;
  /** The board's name now (a kept board's name, or the call's title). */
  boardName: string;
  /** People who can own a task besides the suggested ones (who was on the call). */
  people: readonly CallViewer[];
  saving: boolean;
  problem: string | null;
  onDecide(decision: CallCloseDecision): void;
  onNotNow(): void;
  onRetryRead?(card: CallCard): void;
};

const SECTION = 'text-[11px] font-semibold uppercase tracking-wider text-[var(--live-ink-muted)]';
const ROW = 'flex items-start gap-3 border-b border-[var(--live-line-soft)] py-2.5 last:border-b-0';

function SummaryRow({ icon, title, detail }: { icon: ReactNode; title: string; detail?: ReactNode }) {
  return (
    <li className={ROW} data-testid="call-summary-row">
      <span aria-hidden="true" className="mt-0.5 text-[var(--live-ink-muted)]">
        {icon}
      </span>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="text-sm text-[var(--live-ink)]">{title}</span>
        {detail ? <span className="text-[12px] text-[var(--live-ink-muted)]">{detail}</span> : null}
      </span>
    </li>
  );
}

const titleOf = (card: CallCard) =>
  card.target.kind === 'change_module'
    ? `«${card.target.moduleTitle}»${card.target.adds ? `: + ${card.target.adds}` : ''}`
    : card.target.kind === 'note'
      ? card.target.text
      : card.target.kind === 'new_module'
        ? card.target.title
        : card.title;

function instructionsOf(request: CallRequest, copy: CallLiveCopy): string {
  const who = speakerOf(request.quote, copy);
  const clock = request.quote.atSeconds === null ? '' : `, min ${callClockOf(request.quote.atSeconds)}`;
  return copy.locale === 'es'
    ? `En la llamada, ${who}${clock}: «${request.quote.text}»`
    : `On the call, ${who}${clock}: “${request.quote.text}”`;
}

type Draft = { checked: boolean; owner: CallTaskOwner; dueAt: string };

const ownerKey = (owner: CallTaskOwner) => `${owner.side}:${owner.userId ?? owner.name}`;

function Initials({ name, client }: { name: string; client: boolean }) {
  const letters = name
    .split(/\s+/)
    .map((part) => part[0] ?? '')
    .join('')
    .slice(0, 2)
    .toUpperCase();
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex size-5 shrink-0 items-center justify-center rounded-full text-[9px] font-semibold text-[var(--live-on-primary)]',
        client ? 'bg-[var(--live-bad)]' : 'bg-[var(--live-primary)]',
      )}
    >
      {letters}
    </span>
  );
}

export function CallCloseDialog(props: CallCloseDialogProps) {
  const { copy, closed } = props;
  const summary = useMemo(() => callSummaryOf(closed.cards), [closed.cards]);
  const requests = closed.requests;
  const [drafts, setDrafts] = useState<Draft[]>(() =>
    requests.map((request) => ({ checked: true, owner: request.owner, dueAt: request.dueAt })),
  );
  const [keep, setKeep] = useState(true);
  const radioName = useId();
  const [name, setName] = useState(props.boardName);
  useEffect(() => {
    setDrafts(requests.map((request) => ({ checked: true, owner: request.owner, dueAt: request.dueAt })));
  }, [requests]);
  useEffect(() => setName(props.boardName), [props.boardName]);

  const owners = useMemo(() => {
    const seen = new Map<string, CallTaskOwner>();
    for (const request of requests) seen.set(ownerKey(request.owner), request.owner);
    for (const person of props.people)
      seen.set(`team:${person.userId}`, { userId: person.userId, name: person.name, side: 'team' });
    return [...seen.values()];
  }, [requests, props.people]);

  const chosen = drafts.filter((draft) => draft.checked).length;
  const minutes = Math.max(
    1,
    Math.round(
      ((closed.stream.closedAt ? Date.parse(closed.stream.closedAt) : Date.now()) -
        Date.parse(closed.stream.startedAt)) /
        60_000,
    ),
  );
  const decide = () => {
    const tasks: CallTaskDraft[] = requests.flatMap((request, index) => {
      const draft = drafts[index];
      if (!draft?.checked) return [];
      return [
        {
          index: request.index,
          title: request.title,
          owner: draft.owner,
          dueAt: draft.dueAt,
          instructions: instructionsOf(request, copy),
        },
      ];
    });
    props.onDecide({
      tasks,
      board: keep ? { action: 'keep', name: name.trim() || props.boardName } : { action: 'archive' },
    });
  };
  const patch = (index: number, next: Partial<Draft>) =>
    setDrafts((held) => held.map((draft, at) => (at === index ? { ...draft, ...next } : draft)));

  return (
    <Dialog open={props.open} onOpenChange={(open) => (open ? undefined : props.onNotNow())}>
      <DialogContent className="gap-0 p-0 sm:max-w-[1020px]" data-testid="call-close-dialog" showCloseButton={false}>
        <header className="flex flex-col gap-1.5 border-b border-[var(--live-line-soft)] px-6 pt-5 pb-4">
          <DialogTitle className="flex items-center gap-2.5 text-lg font-semibold text-[var(--live-ink)]">
            <Check className="size-5 rounded-full border border-[var(--live-good)] p-0.5 text-[var(--live-good-ink)]" aria-hidden="true" />
            {copy.ended(closed.stream.title)}
          </DialogTitle>
          <DialogDescription className="text-[13px] text-[var(--live-ink-muted)]">
            {copy.endedMeta(
              minutes,
              callDayOf(closed.stream.startedAt, copy.locale),
              callHourOf(closed.stream.startedAt),
              callHourOf(closed.stream.closedAt ?? new Date().toISOString()),
            )}
          </DialogDescription>
        </header>
        <div className="grid min-w-0 grid-cols-1 md:grid-cols-2">
          <section className="flex min-w-0 flex-col gap-3 px-6 py-4" data-testid="call-summary">
            <p className={SECTION}>
              {copy.onBoard}
              <span className="font-medium normal-case tracking-normal"> · {copy.approvedCount(summary.approved)}</span>
            </p>
            <ul className="flex flex-col">
              {summary.added.length > 0 ? (
                <SummaryRow
                  icon={<Check className="size-4" />}
                  title={copy.addedModules(summary.added.length)}
                  detail={summary.added.map(titleOf).join(', ')}
                />
              ) : null}
              {summary.changed.length > 0 ? (
                <SummaryRow
                  icon={<ChartLine className="size-4" />}
                  title={copy.changedModules(summary.changed.length)}
                  detail={summary.changed.map(titleOf).join(', ')}
                />
              ) : null}
              {summary.notes.length > 0 ? (
                <SummaryRow
                  icon={<FileText className="size-4" />}
                  title={copy.datedNotes(summary.notes.length)}
                  detail={summary.notes.map(titleOf).join(' · ')}
                />
              ) : null}
              {summary.readFailed.length > 0 ? (
                <SummaryRow
                  icon={<CircleAlert className="size-4" />}
                  title={copy.unread(summary.readFailed.length)}
                  detail={
                    <>
                      {summary.readFailed.map(titleOf).join(', ')}
                      {props.onRetryRead ? (
                        <>
                          {' · '}
                          <button
                            type="button"
                            className="font-medium text-[var(--live-primary)]"
                            onClick={() => summary.readFailed.forEach((card) => props.onRetryRead?.(card))}
                          >
                            {copy.readAgain}
                          </button>
                        </>
                      ) : null}
                    </>
                  }
                />
              ) : null}
              {summary.discarded.length > 0 ? (
                <SummaryRow icon={<X className="size-4" />} title={copy.discarded(summary.discarded.length)} />
              ) : null}
            </ul>
            {summary.platform.length > 0 ? (
              <>
                <p className={SECTION}>
                  {copy.onMeta}
                  <span className="font-medium normal-case tracking-normal"> · {copy.byExecute}</span>
                </p>
                <ul className="flex flex-col">
                  {summary.platform.map((card) => {
                    const clock = card.approval?.atSeconds == null ? null : callClockOf(card.approval.atSeconds);
                    const applied = card.status === 'applied';
                    return (
                      <li className={cn(ROW, 'items-center')} data-testid="call-summary-platform" key={card.id}>
                        <span aria-hidden="true" className="text-[var(--live-ink-muted)]">
                          {applied ? <Pause className="size-4" /> : <TriangleAlert className="size-4" />}
                        </span>
                        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <span className="text-sm text-[var(--live-ink)]">{card.title}</span>
                          <span className="text-[12px] text-[var(--live-ink-muted)]">
                            {applied
                              ? `${copy.confirmedOnRead}${clock ? ` · min ${clock}` : ''}`
                              : (card.outcome?.reason?.[copy.locale] ?? '')}
                          </span>
                        </span>
                        {applied ? (
                          <CallPill tone="good">{copy.locale === 'es' ? 'Aplicado en Meta' : 'Applied on Meta'}</CallPill>
                        ) : card.status === 'not_applied' ? (
                          <CallPill tone="bad">{copy.locale === 'es' ? 'No se aplicó' : 'Not applied'}</CallPill>
                        ) : (
                          <CallPill tone="busy">{copy.locale === 'es' ? 'Aplicando…' : 'Applying…'}</CallPill>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </>
            ) : null}
            <p className="flex items-center gap-1.5 text-[12px] text-[var(--live-ink-muted)]">
              <FileText className="size-3.5" aria-hidden="true" />
              {closed.call ? copy.transcriptKept : copy.nothingSaid}
            </p>
          </section>
          <section
            className="flex min-w-0 flex-col gap-3 border-[var(--live-line-soft)] bg-[var(--live-sunken)] px-6 py-4 max-md:border-t md:border-l"
            data-testid="call-requests"
          >
            <p className={SECTION}>
              {copy.requests}
              {requests.length > 0 ? (
                <span className="font-medium normal-case tracking-normal"> · {copy.requestsCount(requests.length)}</span>
              ) : null}
            </p>
            <p className="text-[13px] text-[var(--live-ink-muted)]">{requests.length > 0 ? copy.requestsLead : copy.requestsNone}</p>
            {requests.map((request, index) => {
              const draft = drafts[index];
              if (!draft) return null;
              const client = draft.owner.side === 'client';
              const clock = request.quote.atSeconds === null ? null : callClockOf(request.quote.atSeconds);
              return (
                <article
                  className="flex flex-col gap-2.5 rounded-[var(--live-radius-lg)] border border-[var(--live-line)] bg-[var(--live-surface)] p-4"
                  data-testid="call-request"
                  key={request.index}
                >
                  <label className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      className="mt-0.5 size-4 accent-[var(--live-primary)]"
                      checked={draft.checked}
                      onChange={(event) => patch(index, { checked: event.target.checked })}
                      data-testid="call-request-check"
                    />
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <span className="text-sm font-semibold text-[var(--live-ink)]">{request.title}</span>
                      <span className="text-[12px] text-[var(--live-ink-muted)]">
                        {copy.locale === 'es' ? `«${request.quote.text}»` : `“${request.quote.text}”`} ·{' '}
                        {speakerOf(request.quote, copy)}
                        {clock ? `, min ${clock}` : ''}
                      </span>
                    </span>
                  </label>
                  <div className="flex flex-wrap items-center gap-2 pl-7">
                    <span
                      className={cn(
                        'relative inline-flex h-9 items-center gap-2 rounded-[var(--live-radius-md)] border bg-[var(--live-surface)] pr-8 pl-2.5 text-sm',
                        client ? 'border-[color-mix(in_oklab,var(--live-chrome-warn)_60%,transparent)]' : 'border-[var(--live-line)]',
                      )}
                    >
                      <Initials name={draft.owner.name} client={client} />
                      <span className="text-[var(--live-ink)]">{draft.owner.name}</span>
                      {client ? (
                        <span className="text-[11px] font-medium text-[var(--live-chrome-warn)]">{copy.clientOwner}</span>
                      ) : null}
                      <ChevronDown className="pointer-events-none absolute right-2 size-4 text-[var(--live-ink-muted)]" aria-hidden="true" />
                      <select
                        aria-label={copy.locale === 'es' ? 'Responsable' : 'Owner'}
                        className="absolute inset-0 cursor-pointer opacity-0"
                        value={ownerKey(draft.owner)}
                        onChange={(event) => {
                          const owner = owners.find((candidate) => ownerKey(candidate) === event.target.value);
                          if (owner) patch(index, { owner });
                        }}
                        data-testid="call-request-owner"
                      >
                        {owners.map((owner) => (
                          <option key={ownerKey(owner)} value={ownerKey(owner)}>
                            {owner.side === 'client' ? `${owner.name} (${copy.clientOwner})` : owner.name}
                          </option>
                        ))}
                      </select>
                    </span>
                    <span className="relative inline-flex h-9 items-center gap-2 rounded-[var(--live-radius-md)] border border-[var(--live-line)] bg-[var(--live-surface)] pr-8 pl-2.5 text-sm text-[var(--live-ink)]">
                      <CalendarDays className="size-4 text-[var(--live-ink-muted)]" aria-hidden="true" />
                      {callDayOf(draft.dueAt, copy.locale)}
                      <ChevronDown className="pointer-events-none absolute right-2 size-4 text-[var(--live-ink-muted)]" aria-hidden="true" />
                      <input
                        type="date"
                        aria-label={copy.locale === 'es' ? 'Fecha' : 'Due date'}
                        className="absolute inset-0 cursor-pointer opacity-0"
                        value={draft.dueAt}
                        onChange={(event) => (event.target.value ? patch(index, { dueAt: event.target.value }) : undefined)}
                        data-testid="call-request-date"
                      />
                    </span>
                    {client ? <span className="text-[12px] text-[var(--live-ink-muted)]">{copy.goesToClient}</span> : null}
                  </div>
                </article>
              );
            })}
          </section>
        </div>
        <section className="flex flex-col gap-3 border-t border-[var(--live-line-soft)] px-6 py-4" data-testid="call-keep">
          <p className={SECTION}>
            {copy.boardQuestion}
            <span className="font-medium normal-case tracking-normal"> · {copy.boardQuestionLead}</span>
          </p>
          <fieldset className="grid grid-cols-1 gap-3 md:grid-cols-[1.4fr_1fr]" aria-label={copy.boardQuestion}>
            <div
              className={cn(
                'flex flex-col gap-3 rounded-[var(--live-radius-lg)] border p-4',
                keep ? 'border-[var(--live-primary)]' : 'border-[var(--live-line)]',
              )}
            >
              <label className="flex cursor-pointer items-center gap-2.5 text-left" data-testid="call-keep-keep">
                <input
                  type="radio"
                  className="sr-only"
                  name={`${radioName}-board`}
                  checked={keep}
                  onChange={() => setKeep(true)}
                />
                <Radio on={keep} />
                <Bookmark className="size-4 text-[var(--live-ink)]" aria-hidden="true" />
                <span className="font-semibold text-[var(--live-ink)]">{copy.keepBoard}</span>
              </label>
              {keep ? (
                <>
                  <label className="flex items-center gap-3 pl-7">
                    <span className="text-sm font-semibold text-[var(--live-ink)]">{copy.name}</span>
                    <span className="relative flex-1">
                      <input
                        className="h-10 w-full rounded-[var(--live-radius-md)] border border-[var(--live-primary)] bg-[var(--live-surface)] pr-9 pl-3 text-sm text-[var(--live-ink)] outline-none"
                        value={name}
                        maxLength={120}
                        onChange={(event) => setName(event.target.value)}
                        data-testid="call-keep-name"
                      />
                      <Pencil className="pointer-events-none absolute top-3 right-3 size-4 text-[var(--live-ink-muted)]" aria-hidden="true" />
                    </span>
                  </label>
                  <p className="pl-7 text-[13px] font-semibold text-[var(--live-ink)]">{copy.keepMeans}</p>
                </>
              ) : null}
            </div>
            <label
              className={cn(
                'flex cursor-pointer flex-col gap-2 rounded-[var(--live-radius-lg)] border p-4 text-left',
                !keep ? 'border-[var(--live-primary)]' : 'border-[var(--live-line)]',
              )}
              data-testid="call-keep-archive"
            >
              <input
                type="radio"
                className="sr-only"
                name={`${radioName}-board`}
                checked={!keep}
                onChange={() => setKeep(false)}
              />
              <span className="flex items-center gap-2.5">
                <Radio on={!keep} />
                <Archive className="size-4 text-[var(--live-ink)]" aria-hidden="true" />
                <span className="font-semibold text-[var(--live-ink)]">{copy.archive}</span>
              </span>
              <span className="pl-7 text-[13px] text-[var(--live-ink-muted)]">{copy.archiveMeans}</span>
            </label>
          </fieldset>
        </section>
        <footer className="flex flex-wrap items-center gap-3 border-t border-[var(--live-line-soft)] px-6 py-4">
          <p className="min-w-0 flex-1 text-[12px] text-[var(--live-ink-muted)]">{props.problem ?? copy.nothingUntil}</p>
          <Button variant="ghost" onClick={props.onNotNow} disabled={props.saving} data-testid="call-close-not-now">
            {copy.notNow}
          </Button>
          <Button variant="cta" className={CALL_PRIMARY} onClick={decide} disabled={props.saving} data-testid="call-close-decide">
            {keep ? <Bookmark aria-hidden="true" /> : <Archive aria-hidden="true" />}
            {props.saving ? copy.saving : copy.closeButton(keep, chosen)}
          </Button>
        </footer>
      </DialogContent>
    </Dialog>
  );
}

function Radio({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex size-4 shrink-0 items-center justify-center rounded-full border',
        on ? 'border-[var(--live-primary)]' : 'border-[var(--live-ink-faint)]',
      )}
    >
      {on ? <span className="size-2 rounded-full bg-[var(--live-primary)]" /> : null}
    </span>
  );
}
