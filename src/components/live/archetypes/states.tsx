'use client';

// The three envelope states that carry no payload, plus the one the Frontend adds when a ready
// payload does not match its archetype's schema. Each says, honestly, why there is nothing drawn:
//   pending      — the demo's skeleton (V3.1): shimmer lines shaped like the archetype it becomes,
//                  so nothing moves when it lands, and one friendly line (never a tool id); the
//                  frame around it adds the spinner
//   missing      — the read ran and the brand lacks something; the fix says how to get it
//   unavailable  — the read could not run; the reason says why
//   invalid      — a ready payload this view cannot draw (a seam bug, never hidden)
// None of them ever shows a figure. They draw with Live's one set of states (../states): this file
// only decides which one an envelope is and what it says.

import type { LiveArchetype, LiveEnvelope, LiveModule, LiveReasonCode } from '@continuum/contracts';
import { CloudOff, Plug, PlugZap, RotateCcw } from '@/components/icons';
import { Button, buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import { useActiveTurnProgress, useProgressClock, waitingPartFor } from '../progress/store';
import { partDoing, partWait } from '../progress/words';
import { LiveEmpty, LiveError, LiveLoading, LiveShimmer as Shimmer } from '../states/LiveStates';
import { CALL_PRIMARY, FailureBox } from '../calllive/CallCards';
import { fixToAction, useArchetypeAction, useHasActionHandler } from './actions';
import { useArchetypeCopy, useArchetypeLocale } from './copy';
import { type NotRead, notReadOf } from './notRead';
import { ActionButton } from './primitives';
import type { ArchetypeSize } from './types';

const CHART_SHAPED: ReadonlySet<LiveArchetype> = new Set([
  'timeseries',
  'gauge',
  'breakdown',
  'funnel',
  'sankey',
  'scenario',
  'retention',
  'bubble_map',
]);
const GRID_SHAPED: ReadonlySet<LiveArchetype> = new Set(['media_grid', 'calendar', 'board']);
const FIGURE_SHAPED: ReadonlySet<LiveArchetype> = new Set([
  'metric_hero',
  'kpi_strip',
  'comparison',
]);

const CHART_HEIGHT: Record<ArchetypeSize, string> = { S: 'h-20', M: 'h-32', L: 'h-48', XL: 'h-56' };
/** A grid tile's height: square tiles on a wide card ran past the card and scrolled it. */
const TILE_HEIGHT: Record<ArchetypeSize, string> = { S: 'h-16', M: 'h-16', L: 'h-20', XL: 'h-24' };
const ROWS_SHOWN: Record<ArchetypeSize, number> = { S: 2, M: 3, L: 5, XL: 6 };

function PendingShape({ archetype, size }: { archetype: LiveArchetype; size: ArchetypeSize }) {
  if (FIGURE_SHAPED.has(archetype)) {
    return (
      <div className="flex flex-col gap-2">
        <Shimmer className={cn('w-2/5', size === 'S' ? 'h-8' : 'h-11')} />
        <Shimmer className="h-3 w-3/5" />
        {archetype !== 'metric_hero' ? <Shimmer className="h-3 w-1/2" /> : null}
      </div>
    );
  }
  if (CHART_SHAPED.has(archetype)) {
    return (
      <div className="flex flex-col gap-2">
        <Shimmer className="h-6 w-1/3" />
        <Shimmer className={cn('w-full', CHART_HEIGHT[size])} />
      </div>
    );
  }
  if (GRID_SHAPED.has(archetype)) {
    return (
      <div className="grid @md/archetype:grid-cols-3 grid-cols-2 gap-2">
        {Array.from({ length: size === 'S' ? 2 : size === 'M' ? 4 : 6 }, (_, index) => (
          <Shimmer className={cn('w-full', TILE_HEIGHT[size])} key={index} />
        ))}
      </div>
    );
  }
  const rows = ROWS_SHOWN[size];
  return (
    <div className="flex flex-col gap-2.5">
      {Array.from({ length: rows }, (_, index) => (
        <Shimmer className={cn('h-2.5', index === rows - 1 ? 'w-[45%]' : 'w-4/5')} key={index} />
      ))}
    </div>
  );
}

/** A tool or route id ("get_top_adsets", "analytics_query · top_ads", "/api/home/reads/x"). */
const TOOL_ID = /\b[a-z0-9]+_[a-z0-9_]+\b|^\/\S+$/;

/**
 * The skeleton's one friendly line: what the Backend said it is preparing, or "Reading…". Never a
 * tool id — the person did not ask for get_top_adsets, they asked a question.
 */
export function readingLine(reason: string | undefined, fallback: string): string {
  const said = reason?.trim();
  if (!said || TOOL_ID.test(said) || MACHINE_REASON.test(said)) return fallback;
  return said;
}

export function PendingState({
  archetype,
  size,
  envelope,
  moduleType,
}: {
  archetype: LiveArchetype;
  size: ArchetypeSize;
  envelope: LiveEnvelope;
  /** The module's type: while it is a part of the answer on its way (5A), the line says what
   *  that part is doing and how long it should still take. */
  moduleType?: string;
}) {
  const copy = useArchetypeCopy();
  const locale = useArchetypeLocale();
  const active = useActiveTurnProgress();
  const part = moduleType ? waitingPartFor(active, moduleType) : null;
  const nowMs = useProgressClock(part ? active : null);
  const wait = part && nowMs !== null ? partWait(part, nowMs, locale) : null;
  const line = part
    ? `${partDoing(part, locale)}${wait ? ` · ${wait}` : ''}`
    : readingLine(envelope.reason, copy.reading);
  return (
    <LiveLoading
      data-envelope-state="pending"
      label={copy.readingAria}
      line={
        <span data-pending-line="" data-part={part?.id}>
          {line}
        </span>
      }
    >
      <PendingShape archetype={archetype} size={size} />
    </LiveLoading>
  );
}

/** The sentence that says why; a raw machine code behind it stays in its tooltip. */
function EnvelopeReason({ detail, children }: { detail?: string; children: string }) {
  return (
    <span data-envelope-reason="" title={detail}>
      {children}
    </span>
  );
}

/**
 * A machine code the Backend passed through as the reason ("edge_function_error:…:502"): one token,
 * no spaces. A person reads the sentence for its code instead; the code stays in the tooltip.
 */
const MACHINE_REASON = /^[\w.:/-]+$/;

/** Whether the read said why in a person's words (not empty, not a machine code). */
function ownWords(envelope: LiveEnvelope): boolean {
  const reason = envelope.reason?.trim();
  return Boolean(reason) && !MACHINE_REASON.test(reason ?? '');
}

function reasonOf(
  envelope: LiveEnvelope,
  fallback: string,
  reasons: Record<string, string>,
): string {
  const coded = envelope.reasonCode ? (reasons[envelope.reasonCode] ?? fallback) : fallback;
  if (envelope.reason && !MACHINE_REASON.test(envelope.reason.trim())) return envelope.reason;
  return coded;
}

/**
 * A read that did not land, drawn as the calls' board draws it (approved 2026-12-28): no figures,
 * the red box with why, then the way back — «Volver a conectar <plataforma>» for a broken
 * connection, and «Volver a leer» (owner 2026-12-29). The header says «No se pudo leer».
 */
function NotReadState({
  module,
  envelope,
  notRead,
}: {
  module: LiveModule;
  envelope: LiveEnvelope;
  notRead: NotRead;
}) {
  const copy = useArchetypeCopy();
  const run = useArchetypeAction(module);
  const handled = useHasActionHandler();
  const reconnect = notRead.kind === 'reconnect' ? notRead : null;
  const readAgain = !module.locked && (reconnect !== null || retryable(envelope));
  const reconnectLabel = reconnect ? copy.reconnect(reconnect.platform) : '';
  const reconnectClass = cn(buttonVariants({ size: 'sm', variant: 'cta' }), CALL_PRIMARY);
  // Another way out the read named (not a reconnect): it stays, after «Volver a leer».
  const otherFix = !reconnect && envelope.fix ? fixToAction(envelope.fix) : null;
  return (
    <div
      className="flex flex-col gap-2 py-1"
      data-envelope-state={envelope.status}
      data-not-read={notRead.kind}
    >
      <FailureBox
        detail={envelope.reason}
        text={
          reconnect && !ownWords(envelope)
            ? copy.reconnectReason(reconnect.platform)
            : reasonOf(envelope, copy.reasons.read_failed, copy.reasons)
        }
      />
      {reconnect || readAgain || otherFix ? (
        <div className="flex flex-wrap items-center gap-2">
          {reconnect && handled ? (
            <Button
              className={reconnectClass}
              data-action-kind="href"
              onClick={() => run({ label: reconnectLabel, kind: 'href', value: reconnect.href })}
              size="sm"
              type="button"
            >
              <PlugZap aria-hidden="true" />
              {reconnectLabel}
            </Button>
          ) : reconnect ? (
            <Link className={reconnectClass} data-action-kind="href" href={reconnect.href}>
              <PlugZap aria-hidden="true" />
              {reconnectLabel}
            </Link>
          ) : null}
          {readAgain ? (
            <Button
              data-action-kind="op"
              onClick={() => run({ label: copy.readAgain, kind: 'op', value: 'refresh' })}
              size="sm"
              type="button"
              variant="outline"
            >
              <RotateCcw aria-hidden="true" />
              {copy.readAgain}
            </Button>
          ) : null}
          {otherFix ? <ActionButton action={otherFix} module={module} /> : null}
        </div>
      ) : null}
    </div>
  );
}

export function MissingState({ module, envelope }: { module: LiveModule; envelope: LiveEnvelope }) {
  const copy = useArchetypeCopy();
  const notRead = notReadOf(envelope);
  if (notRead) return <NotReadState envelope={envelope} module={module} notRead={notRead} />;
  const needsConnection =
    envelope.reasonCode === 'no_ad_account' ||
    envelope.reasonCode === 'no_organic_account' ||
    envelope.reasonCode === 'needs_integration';
  return (
    <LiveEmpty
      action={
        envelope.fix ? (
          <ActionButton action={fixToAction(envelope.fix)} module={module} variant="default" />
        ) : undefined
      }
      data-envelope-state="missing"
      message={
        <EnvelopeReason>{reasonOf(envelope, copy.reasons.no_data, copy.reasons)}</EnvelopeReason>
      }
      title={copy.missingTitle}
      {...(needsConnection ? { icon: <Plug /> } : {})}
    />
  );
}

/** The read failed for a reason another try can cure; anything else needs a fix, not a retry. */
const RETRYABLE: ReadonlySet<LiveReasonCode> = new Set([
  'read_failed',
  'platform_error',
  'job_running',
]);

function retryable(envelope: LiveEnvelope): boolean {
  return !envelope.reasonCode || RETRYABLE.has(envelope.reasonCode);
}

export function UnavailableState({
  module,
  envelope,
}: {
  module: LiveModule;
  envelope: LiveEnvelope;
}) {
  const copy = useArchetypeCopy();
  const notRead = notReadOf(envelope);
  if (notRead) return <NotReadState envelope={envelope} module={module} notRead={notRead} />;
  return (
    <LiveError
      action={
        envelope.fix ? (
          <ActionButton action={fixToAction(envelope.fix)} module={module} />
        ) : retryable(envelope) && !module.locked ? (
          <ActionButton
            action={{ label: copy.retry, kind: 'op', value: 'refresh' }}
            module={module}
          />
        ) : undefined
      }
      data-envelope-state="unavailable"
      icon={<CloudOff />}
      reason={
        <EnvelopeReason detail={envelope.reason}>
          {reasonOf(envelope, copy.reasons.read_failed, copy.reasons)}
        </EnvelopeReason>
      }
      title={copy.unavailableTitle}
    />
  );
}

export function InvalidState({ detail }: { detail?: string }) {
  const copy = useArchetypeCopy();
  return (
    <LiveError
      data-envelope-state="invalid"
      reason={<EnvelopeReason>{copy.invalidBody}</EnvelopeReason>}
      title={copy.invalidTitle}
      tone="warning"
    >
      {detail ? (
        <details className="w-full text-[var(--live-ink-muted)] text-xs">
          <summary className="cursor-pointer">{copy.details}</summary>
          <code className="mt-1 block whitespace-pre-wrap break-all">{detail}</code>
        </details>
      ) : null}
    </LiveError>
  );
}
