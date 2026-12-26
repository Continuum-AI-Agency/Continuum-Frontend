'use client';

// alert — something crossed a line. Severity is said in a word and an icon (never colour alone),
// the evidence is the observed figure against the threshold it crossed, on what entity and when,
// and up to three actions say what can be done about it. A critical alert is announced.

import { Info, OctagonAlert, TriangleAlert } from '@/components/icons';
import { formatRelativeTime } from '@/lib/time/relativeTime';
import { cn } from '@/lib/utils';
import { useArchetypeCopy, useArchetypeLocale } from '../copy';
import { barPercent, maxMeasured } from '../format';
import { ActionButton, ArchetypeRoot, EntityLabel, FigureValue } from '../primitives';
import type { ArchetypeViewProps } from '../types';

const SEVERITY = {
  info: {
    icon: Info,
    text: 'text-[var(--live-info-ink)]',
    stripe: 'bg-[var(--live-info)]',
    border: 'border-[color-mix(in_srgb,var(--live-info)_30%,transparent)]',
  },
  warning: {
    icon: TriangleAlert,
    text: 'text-[var(--live-warn-ink)]',
    stripe: 'bg-warning',
    border: 'border-warning/40',
  },
  critical: {
    icon: OctagonAlert,
    text: 'text-destructive-ink',
    stripe: 'bg-destructive',
    border: 'border-destructive/40',
  },
} as const;

export function AlertView({ module, data, size }: ArchetypeViewProps<'alert'>) {
  const copy = useArchetypeCopy();
  const locale = useArchetypeLocale();
  const severity = SEVERITY[data.severity];
  const Icon = severity.icon;
  const { observed, threshold } = data;
  const comparable =
    observed &&
    threshold &&
    observed.unit === threshold.unit &&
    (observed.currency ?? '') === (threshold.currency ?? '');
  const max = comparable ? maxMeasured([observed.value, threshold.value]) : null;
  return (
    <ArchetypeRoot archetype="alert" size={size}>
      <div
        className={cn(
          'relative flex min-w-0 flex-col gap-2 overflow-hidden rounded-lg border py-2.5 pr-3 pl-4',
          severity.border,
        )}
        data-severity={data.severity}
        role={data.severity === 'critical' ? 'alert' : 'status'}
      >
        <span aria-hidden="true" className={cn('absolute inset-y-0 left-0 w-1', severity.stripe)} />
        <div className="flex min-w-0 items-start gap-2">
          <Icon aria-hidden="true" className={cn('mt-0.5 size-4 shrink-0', severity.text)} />
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <p className="flex flex-wrap items-baseline gap-x-2">
              <span className={cn('font-medium text-xs uppercase tracking-wide', severity.text)}>
                {copy.severity[data.severity]}
              </span>
              {data.firedAt ? (
                <time className="text-muted-foreground text-xs" dateTime={data.firedAt}>
                  {formatRelativeTime(data.firedAt, Date.now(), locale)}
                </time>
              ) : null}
            </p>
            <p className="font-medium leading-snug">{data.headline}</p>
            {data.body && size !== 'S' ? (
              <p
                className="line-clamp-1 text-muted-foreground text-xs leading-snug"
                data-alert-body=""
                title={data.body}
              >
                {data.body}
              </p>
            ) : null}
            {data.entity ? <EntityLabel className="text-xs" entity={data.entity} /> : null}
          </div>
        </div>
        {observed || threshold ? (
          <dl className="grid grid-cols-2 gap-3 pl-6" data-testid="live-alert-evidence">
            {observed ? (
              <div className="flex min-w-0 flex-col gap-1">
                <dt className="text-muted-foreground text-xs">{observed.label || copy.observed}</dt>
                <dd className="flex flex-col gap-1">
                  <FigureValue className="text-lg" figure={observed} />
                  {comparable ? (
                    <span
                      aria-hidden="true"
                      className="block h-1.5 overflow-hidden rounded-full bg-muted"
                    >
                      <span
                        className={cn('block h-full rounded-full', severity.stripe)}
                        style={{ width: `${barPercent(observed.value, max) ?? 0}%` }}
                      />
                    </span>
                  ) : null}
                </dd>
              </div>
            ) : null}
            {threshold ? (
              <div className="flex min-w-0 flex-col gap-1">
                <dt className="text-muted-foreground text-xs">
                  {threshold.label || copy.threshold}
                </dt>
                <dd className="flex flex-col gap-1">
                  <FigureValue className="text-lg text-muted-foreground" figure={threshold} />
                  {comparable ? (
                    <span
                      aria-hidden="true"
                      className="block h-1.5 overflow-hidden rounded-full bg-muted"
                    >
                      <span
                        className="block h-full rounded-full bg-muted-foreground/50"
                        style={{ width: `${barPercent(threshold.value, max) ?? 0}%` }}
                      />
                    </span>
                  ) : null}
                </dd>
              </div>
            ) : null}
          </dl>
        ) : null}
        {data.actions && data.actions.length > 0 ? (
          <div className="flex flex-wrap gap-1.5 pl-6">
            {data.actions.map((action, index) => (
              <ActionButton
                action={action}
                key={`${action.kind}:${action.value}`}
                module={module}
                variant={index === 0 ? 'default' : 'outline'}
              />
            ))}
          </div>
        ) : null}
      </div>
    </ArchetypeRoot>
  );
}
