'use client';

// "Qué cambió anoche" — at the top of the Now canvas, what Scout found since the person was last
// here: one card per finding with the metric, where, the window, before → after, the change and
// why it matters. A finding with something to decide links into the recommended actions (the
// inbox); one with nothing prepared offers to ask for a recommendation. Nothing is applied here.
//
// Read once per visit; static at rest (no motion, sober violet accents on the live tokens). The
// list is the Backend's (SCOUT_HTTP_PATHS.overnight): it never ages off while the visit lasts.

import { formatFigureValue, type ScoutFinding } from '@continuum/contracts';
import { ArrowRight, Eye } from '@/components/icons';
import { askAboutModule } from '@/components/live/ask/selection';
import { openInbox } from '@/components/live/organic/api';
import { cn } from '@/lib/utils';
import { LIVE_TYPE } from '../layout/typeScale';
import { useScoutOvernight } from './api';
import { type ScoutCopy, type ScoutLocale, useScoutCopy, useScoutLocale } from './copy';
import { useScoutRulesCopy } from './rules/copy';

const valueOf = (finding: ScoutFinding, value: number | null, locale: ScoutLocale) =>
  formatFigureValue(value, finding.unit, finding.currency, locale);

function changeLabel(finding: ScoutFinding, locale: ScoutLocale): string | null {
  if (finding.changePct === null) return null;
  const sign = finding.changePct > 0 ? '+' : finding.changePct < 0 ? '−' : '';
  return `${sign}${formatFigureValue(Math.abs(finding.changePct), 'percent', null, locale)}`;
}

const sinceFormat = (locale: ScoutLocale) =>
  new Intl.DateTimeFormat(locale === 'es' ? 'es' : 'en', {
    weekday: 'long',
    hour: 'numeric',
    minute: '2-digit',
  });

function FindingAction({
  brandId,
  finding,
  locale,
}: {
  brandId: string;
  finding: ScoutFinding;
  locale: ScoutLocale;
}) {
  const action = finding.action;
  if (!action) return null;
  const moduleId = finding.moduleId;
  if (action.kind === 'ask' && !moduleId) return null;
  const onClick = () => {
    if (action.kind === 'inbox') {
      openInbox();
      return;
    }
    if (moduleId)
      askAboutModule(
        {
          brandId,
          id: moduleId,
          type: 'watchman-paid-alert',
          title: finding.headline,
          params: { ruleId: finding.ruleId },
        },
        action.prompt,
        locale,
      );
  };
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1 self-start rounded-[var(--live-radius-sm)] text-sm font-medium text-[var(--live-primary)] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      data-testid="scout-finding-action"
      data-action={action.kind}
    >
      {action.label}
      <ArrowRight aria-hidden="true" className="size-3.5" />
    </button>
  );
}

function FindingCard({
  brandId,
  finding,
  copy,
  locale,
}: {
  brandId: string;
  finding: ScoutFinding;
  copy: ScoutCopy;
  locale: ScoutLocale;
}) {
  const rulesCopy = useScoutRulesCopy();
  const change = changeLabel(finding, locale);
  const tone =
    finding.good === null
      ? 'text-[var(--live-ink-muted)]'
      : finding.good
        ? 'text-[var(--live-good-ink)]'
        : 'text-[var(--live-bad-ink)]';
  const beforeLabel = finding.before === null && finding.threshold !== null;
  return (
    <article
      className="flex min-w-0 flex-col gap-3 rounded-[var(--live-radius-lg)] border border-[var(--live-line)] bg-[var(--live-surface)] p-4"
      data-testid="scout-finding"
      data-finding-id={finding.id}
    >
      <header className="flex min-w-0 flex-col gap-1">
        <p className={cn(LIVE_TYPE.note, 'truncate')}>
          {finding.metricLabel} · {finding.entity.name} · {rulesCopy.window[finding.window]}
        </p>
        <h3 className={cn(LIVE_TYPE.module, 'text-pretty')}>{finding.headline}</h3>
      </header>
      <dl className="flex min-w-0 flex-wrap items-end gap-x-6 gap-y-2">
        <div className="flex flex-col gap-0.5">
          <dt className={LIVE_TYPE.note}>{beforeLabel ? copy.threshold : copy.before}</dt>
          <dd className="text-base tabular-nums text-[var(--live-ink-muted)]">
            {valueOf(finding, beforeLabel ? finding.threshold : finding.before, locale)}
          </dd>
        </div>
        <div className="flex flex-col gap-0.5">
          <dt className={LIVE_TYPE.note}>{copy.after}</dt>
          <dd className="text-base font-semibold tabular-nums text-[var(--live-ink)]">
            {valueOf(finding, finding.after, locale)}
          </dd>
        </div>
        {change ? (
          <div className="flex flex-col gap-0.5">
            <dt className="sr-only">{copy.change}</dt>
            <dd className={cn('text-sm font-medium tabular-nums', tone)} data-testid="scout-change">
              {change}
            </dd>
          </div>
        ) : null}
      </dl>
      <p className={LIVE_TYPE.text}>
        <span className="sr-only">{copy.why}: </span>
        {finding.why}
      </p>
      <FindingAction brandId={brandId} finding={finding} locale={locale} />
    </article>
  );
}

export function ScoutOvernight({ brandId, className }: { brandId: string; className?: string }) {
  const copy = useScoutCopy();
  const locale = useScoutLocale();
  const overnight = useScoutOvernight(brandId, locale);
  // Live not enabled, or no access: the section stays out of the way.
  if (overnight.isPending || overnight.isError) return null;
  const { findings, unread, since } = overnight.data;
  const sinceDate = new Date(since);
  return (
    <section
      aria-label={copy.overnightTitle}
      className={cn('flex min-w-0 flex-col gap-3', className)}
      data-testid="scout-overnight"
    >
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className={cn(LIVE_TYPE.section, 'inline-flex items-center gap-2')}>
          <Eye aria-hidden="true" className="size-4 text-[var(--live-primary)]" />
          {copy.overnightTitle}
        </h2>
        {Number.isNaN(sinceDate.getTime()) ? null : (
          <span className={LIVE_TYPE.note}>
            {copy.overnightSince(sinceFormat(locale).format(sinceDate))}
          </span>
        )}
      </div>
      {findings.length === 0 ? (
        <p className={LIVE_TYPE.note} data-testid="scout-overnight-empty">
          {unread ? copy.overnightUnread : copy.overnightEmpty}
        </p>
      ) : (
        <div className="grid min-w-0 grid-cols-1 gap-4 @2xl/live-canvas:grid-cols-2 @5xl/live-canvas:grid-cols-3">
          {findings.map((finding) => (
            <FindingCard
              key={finding.id}
              brandId={brandId}
              finding={finding}
              copy={copy}
              locale={locale}
            />
          ))}
        </div>
      )}
    </section>
  );
}
