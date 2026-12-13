'use client';

// The three envelope states that carry no payload, plus the one the Frontend adds when a ready
// payload does not match its archetype's schema. Each says, honestly, why there is nothing drawn:
//   pending      — the demo's skeleton (V3.1): shimmer lines shaped like the archetype it becomes,
//                  so nothing moves when it lands, and one friendly line (never a tool id); the
//                  frame around it adds the spinner
//   missing      — the read ran and the brand lacks something; the fix says how to get it
//   unavailable  — the read could not run; the reason says why
//   invalid      — a ready payload this view cannot draw (a seam bug, never hidden)
// None of them ever shows a figure.

import type { LiveArchetype, LiveEnvelope, LiveModule, LiveReasonCode } from '@continuum/contracts';
import { CircleDashed, CloudOff, Plug, TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { fixToAction } from './actions';
import { useArchetypeCopy } from './copy';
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

/** One shimmer bar of the demo's skeleton: a soft gradient sweeping across. */
function Shimmer({ className }: { className?: string }) {
  return (
    <i
      aria-hidden="true"
      className={cn(
        'block rounded-md bg-[linear-gradient(90deg,var(--color-muted),color-mix(in_oklab,var(--color-primary)_18%,transparent),var(--color-muted))] bg-[length:200%_100%] animate-[skeleton-glint-inline_1.2s_linear_infinite] motion-reduce:animate-none',
        className,
      )}
      data-slot="skeleton"
    />
  );
}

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
}: {
  archetype: LiveArchetype;
  size: ArchetypeSize;
  envelope: LiveEnvelope;
}) {
  const copy = useArchetypeCopy();
  return (
    <div
      aria-busy="true"
      aria-label={copy.readingAria}
      className="flex flex-col gap-3"
      data-envelope-state="pending"
      role="status"
    >
      <PendingShape archetype={archetype} size={size} />
      <p className="truncate text-muted-foreground text-xs" data-pending-line="">
        {readingLine(envelope.reason, copy.reading)}
      </p>
    </div>
  );
}

function StateBlock({
  state,
  icon,
  title,
  reason,
  detail,
  children,
  tone = 'muted',
}: {
  state: 'missing' | 'unavailable' | 'invalid';
  icon: ReactNode;
  title: string;
  reason: string;
  /** The raw reason, when the sentence shown replaced a machine code. */
  detail?: string;
  children?: ReactNode;
  tone?: 'muted' | 'warning';
}) {
  return (
    <div
      className={cn(
        'flex min-h-24 flex-col items-start justify-center gap-2 rounded-lg border border-dashed px-3 py-3',
        tone === 'warning' ? 'border-warning/40' : 'border-border',
      )}
      data-envelope-state={state}
      role="status"
    >
      <div className="flex items-center gap-2 text-muted-foreground">
        <span aria-hidden="true" className="[&_svg]:size-4">
          {icon}
        </span>
        <p className="font-medium text-foreground text-sm">{title}</p>
      </div>
      <p
        className="text-muted-foreground text-xs leading-snug"
        data-envelope-reason=""
        title={detail}
      >
        {reason}
      </p>
      {children}
    </div>
  );
}

/**
 * A machine code the Backend passed through as the reason ("edge_function_error:…:502"): one token,
 * no spaces. A person reads the sentence for its code instead; the code stays in the tooltip.
 */
const MACHINE_REASON = /^[\w.:/-]+$/;

function reasonOf(
  envelope: LiveEnvelope,
  fallback: string,
  reasons: Record<string, string>,
): string {
  const coded = envelope.reasonCode ? (reasons[envelope.reasonCode] ?? fallback) : fallback;
  if (envelope.reason && !MACHINE_REASON.test(envelope.reason.trim())) return envelope.reason;
  return coded;
}

export function MissingState({ module, envelope }: { module: LiveModule; envelope: LiveEnvelope }) {
  const copy = useArchetypeCopy();
  const needsConnection =
    envelope.reasonCode === 'no_ad_account' ||
    envelope.reasonCode === 'no_organic_account' ||
    envelope.reasonCode === 'needs_integration';
  return (
    <StateBlock
      icon={needsConnection ? <Plug /> : <CircleDashed />}
      reason={reasonOf(envelope, copy.reasons.no_data, copy.reasons)}
      state="missing"
      title={copy.missingTitle}
    >
      {envelope.fix ? (
        <ActionButton action={fixToAction(envelope.fix)} module={module} variant="default" />
      ) : null}
    </StateBlock>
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
  return (
    <StateBlock
      icon={<CloudOff />}
      reason={reasonOf(envelope, copy.reasons.read_failed, copy.reasons)}
      detail={envelope.reason}
      state="unavailable"
      title={copy.unavailableTitle}
    >
      {envelope.fix ? (
        <ActionButton action={fixToAction(envelope.fix)} module={module} />
      ) : retryable(envelope) && !module.locked ? (
        <ActionButton
          action={{ label: copy.retry, kind: 'op', value: 'refresh' }}
          module={module}
        />
      ) : null}
    </StateBlock>
  );
}

export function InvalidState({ detail }: { detail?: string }) {
  const copy = useArchetypeCopy();
  return (
    <StateBlock
      icon={<TriangleAlert />}
      reason={copy.invalidBody}
      state="invalid"
      title={copy.invalidTitle}
      tone="warning"
    >
      {detail ? (
        <details className="w-full text-muted-foreground text-xs">
          <summary className="cursor-pointer">{copy.details}</summary>
          <code className="mt-1 block whitespace-pre-wrap break-all">{detail}</code>
        </details>
      ) : null}
    </StateBlock>
  );
}
