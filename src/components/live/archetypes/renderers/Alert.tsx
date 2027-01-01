'use client';

// alert — something crossed a line. Severity is said in a word and an icon (never colour alone),
// the evidence is the observed figure against the threshold it crossed, on what entity and when,
// and up to three actions say what can be done about it. A critical alert is announced.
//
// What an alert carries is drawn, as Ahora's approved places draw it (QA 2026-12-31, QE-23): the
// picture of what it is about beside the headline (S1's tiring ad), the figures that tell the case
// in place of the observed figure alone, and each case it lists with its title, when, words, its
// own button and its picture (S2's competitor ads), like a feed's rows. A picture is a fixed box
// that keeps a placeholder when the link is missing or expired. The smallest size stays compact:
// two figures in one row without their notes, and the cases by title only, with no pictures.

import type { LiveAlertItem, LiveModule } from '@continuum/contracts';
import Link from 'next/link';
import { ImageOff, Info, OctagonAlert, TriangleAlert } from '@/components/icons';
import { formatRelativeTime } from '@/lib/time/relativeTime';
import { cn } from '@/lib/utils';
import { LiveThumbnail } from '../../media/LiveThumbnail';
import { useArchetypeCopy, useArchetypeLocale } from '../copy';
import { barPercent, maxMeasured } from '../format';
import {
  ActionButton,
  ArchetypeRoot,
  EntityLabel,
  FigureValue,
  MoreLine,
  ToneDot,
} from '../primitives';
import { type ArchetypeSize, type ArchetypeViewProps, ROWS_BY_SIZE } from '../types';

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

/** A picture in a fixed box; the placeholder when there is none that can load. */
function AlertPicture({ src, className }: { src: string | undefined; className: string }) {
  const copy = useArchetypeCopy();
  return (
    <div
      className={cn('relative shrink-0 overflow-hidden rounded-md bg-muted', className)}
      data-alert-picture=""
    >
      <LiveThumbnail
        className="size-full object-cover"
        decoding="async"
        fallback={
          <div
            aria-hidden="true"
            className="flex size-full items-center justify-center text-muted-foreground"
            data-no-thumbnail=""
            title={copy.noThumbnail}
          >
            <ImageOff className="size-4" />
          </div>
        }
        src={src}
      />
    </div>
  );
}

function AlertCases({
  module,
  items,
  size,
}: {
  module: LiveModule;
  items: readonly LiveAlertItem[];
  size: ArchetypeSize;
}) {
  const shown = items.slice(0, ROWS_BY_SIZE[size]);
  const pictures = size !== 'S' && shown.some((item) => item.thumbnailUrl);
  return (
    <div className="flex min-w-0 flex-col gap-1.5 pl-6">
      <ul className="flex min-w-0 flex-col gap-2" data-testid="live-alert-items">
        {shown.map((item) => (
          <li
            className="flex min-w-0 items-start gap-2.5"
            data-alert-item={item.id}
            data-tone={item.tone}
            key={item.id}
          >
            <ToneDot className="mt-1.5" tone={item.tone} />
            {pictures ? <AlertPicture className="size-10" src={item.thumbnailUrl} /> : null}
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <p className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                {item.href ? (
                  <Link className="truncate font-medium hover:underline" href={item.href}>
                    {item.title}
                  </Link>
                ) : (
                  <span className="truncate font-medium">{item.title}</span>
                )}
                {item.when ? (
                  <span className="text-muted-foreground text-xs">{item.when}</span>
                ) : null}
              </p>
              {size !== 'S' ? (
                <p
                  className="line-clamp-2 text-muted-foreground text-xs leading-snug"
                  title={item.body}
                >
                  {item.body}
                </p>
              ) : null}
            </div>
            {item.action && size !== 'S' ? (
              <ActionButton
                action={item.action}
                className="shrink-0 self-start"
                module={module}
                variant="outline"
              />
            ) : null}
          </li>
        ))}
      </ul>
      <MoreLine count={items.length - shown.length} />
    </div>
  );
}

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
  const figures = (data.figures ?? []).slice(0, size === 'S' ? 2 : 4);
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
        <div className="flex min-w-0 items-start gap-2" data-alert-head="">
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
          {data.thumbnailUrl ? (
            <AlertPicture
              className="aspect-[4/5] w-12 @md/archetype:w-20"
              src={data.thumbnailUrl}
            />
          ) : null}
        </div>
        {figures.length > 0 ? (
          <dl
            className="grid grid-cols-[repeat(auto-fit,minmax(5.5rem,1fr))] gap-3 pl-6"
            data-testid="live-alert-figures"
          >
            {figures.map((figure) => (
              <div className="flex min-w-0 flex-col gap-0.5" key={figure.label}>
                <dt className="truncate text-muted-foreground text-xs" title={figure.label}>
                  {figure.label}
                </dt>
                <dd>
                  <FigureValue className="text-base" figure={figure} />
                </dd>
                {figure.note && size !== 'S' ? (
                  <dd className="truncate text-[11px] text-muted-foreground" title={figure.note}>
                    {figure.note}
                  </dd>
                ) : null}
              </div>
            ))}
          </dl>
        ) : observed || threshold ? (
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
        {data.items && data.items.length > 0 ? (
          <AlertCases items={data.items} module={module} size={size} />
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
