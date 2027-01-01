'use client';

// S5's summary at the top of Ahora while the brand is paused for non-payment (approved S5): what the
// pause holds back, counted by the Backend from stored rows (now/pauseSummary.ts). The posts of the
// week that wait, the campaigns still running that nobody watches (with the day of the last stored
// sync when it is old: never said as today's) and the changes that apply once it is paid. Then one
// sentence on what paused: what Continuum does, not the ads.

import type { LiveLocale, LiveNowPauseSummary } from '@continuum/contracts';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import { pauseSummaryRead } from './places/placeReads';

function Figure({ label, value, note }: { label: string; value: number; note: string }) {
  return (
    <li
      className="min-w-0 flex-1 border-[var(--live-line)] border-l px-[18px] first:border-l-0 first:pl-0"
      data-testid="live-ahora-pause-summary-figure"
    >
      <span className="block truncate text-[12px] text-[var(--live-ink-muted)]">{label}</span>
      <span className="mt-1 block whitespace-nowrap font-bold text-[27px] text-[var(--live-ink)] tabular-nums leading-[1.15] tracking-[-0.02em]">
        {value.toLocaleString('en-US')}
      </span>
      <span className="mt-0.5 block text-[12px] text-[var(--live-ink-muted)] leading-snug">
        {note}
      </span>
    </li>
  );
}

export function AhoraPauseSummary({
  summary,
  today,
  now = null,
  locale,
  className,
}: {
  summary: LiveNowPauseSummary;
  today: string | null;
  /** The plan's clock (ms): a campaigns read older than a paid read's cadence says its date. */
  now?: number | null;
  locale: LiveLocale;
  className?: string;
}) {
  const t = useTranslations('dashboard');
  const read = pauseSummaryRead(summary, today, now, locale);
  const campaigns = read.campaigns;
  return (
    <section
      aria-labelledby="live-ahora-pause-summary-title"
      className={cn('flex min-w-0 flex-col pt-2 pb-1', className)}
      data-testid="live-ahora-pause-summary"
    >
      <p
        className="font-[650] text-[27px] text-[var(--live-ink)] leading-[35px] tracking-[-0.012em] max-sm:text-[22px] max-sm:leading-[30px]"
        data-testid="live-ahora-pause-summary-title"
        id="live-ahora-pause-summary-title"
      >
        {t.rich('live_ahora_pause_summary_title', {
          count: read.postsWaiting,
          em: (chunks) => <em className="text-[var(--live-warn-ink)] not-italic">{chunks}</em>,
        })}
      </p>
      <ul className="mt-[18px] flex min-w-0 max-sm:flex-col max-sm:gap-3">
        <Figure
          label={t('live_ahora_pause_summary_posts')}
          note={read.span}
          value={read.postsWaiting}
        />
        {campaigns ? (
          <Figure
            label={t('live_ahora_pause_summary_campaigns')}
            note={[
              t('live_ahora_pause_summary_campaigns_note', { platforms: campaigns.platforms }),
              campaigns.readOn
                ? t('live_ahora_pause_summary_read_on', { date: campaigns.readOn })
                : null,
            ]
              .filter(Boolean)
              .join(' · ')}
            value={campaigns.count}
          />
        ) : null}
        <Figure
          label={t('live_ahora_pause_summary_approvals')}
          note={t('live_ahora_pause_summary_approvals_note')}
          value={read.approvalsWaiting}
        />
      </ul>
      <p className="mt-3.5 text-[13px] text-[var(--live-ink-muted)] leading-[1.55]">
        {[
          campaigns ? t('live_ahora_pause_summary_ads', { platforms: campaigns.platforms }) : null,
          t('live_ahora_pause_summary_sentence'),
        ]
          .filter(Boolean)
          .join(' ')}
      </p>
    </section>
  );
}
