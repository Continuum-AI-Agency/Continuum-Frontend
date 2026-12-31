'use client';

// The old Inicio's one line while it sits beside Live (approved-screen candidate s3, language-home
// pantallas): Live is the home now, this page stays until its date, and one button goes back.
// Inside the old Inicio, so it reads in the brand's language like the rest of the page.

import { useLocale, useTranslations } from 'next-intl';
import { ArrowRight, Info } from '@/components/icons';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { classicHomeLastDay } from '@/lib/live/rollout';
import { cn } from '@/lib/utils';

export function ClassicHomeNotice({ until }: { until: string }) {
  const uiText = useTranslations('dashboard');
  const locale = useLocale();
  return (
    <div
      className="mx-[var(--card-pad)] mt-[var(--app-shell-pad-block)] flex shrink-0 flex-wrap items-center gap-3 rounded-lg border border-border bg-card px-4 py-2.5"
      data-testid="classic-home-notice"
      role="note"
    >
      <Info aria-hidden className="h-4 w-4 shrink-0 text-primary" />
      <p className="min-w-0 flex-1 text-sm leading-snug">
        {uiText.rich('classic_home_notice', {
          strong: (chunks) => <strong className="font-semibold">{chunks}</strong>,
          date: classicHomeLastDay(until, locale, 'long'),
        })}
      </p>
      <Link href="/dashboard" className={cn(buttonVariants({ size: 'sm' }), 'gap-1.5')}>
        {uiText('classic_home_go_live')}
        <ArrowRight aria-hidden className="h-3.5 w-3.5" />
      </Link>
    </div>
  );
}
