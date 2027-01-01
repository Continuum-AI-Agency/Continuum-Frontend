'use client';

// The overview's sentence, meta line, figure row and platforms table, as OptimizerOverview lays
// them out, over three invented reads: Meta connected but not read with Google read, nothing read,
// and both read (unchanged). Then the loading placeholder, whose words are drawn by CSS only.

import type { AccountPlatformMetrics } from '@continuum/contracts';
import { type AbstractIntlMessages, NextIntlClientProvider } from 'next-intl';
import { HeadlineSkeleton } from '@/components/paid-media/optimizer/sections/OverviewSkeletons';
import {
  MARCA_UNO_MP1,
  META_ONLY_UNREAD,
  META_UNREAD,
} from '@/components/paid-media/optimizer/sections/platforms/__fixtures__/accountPlatformMetrics';
import {
  AllPlatformsHeadline,
  AllPlatformsSubline,
  AllPlatformsTiles,
} from '@/components/paid-media/optimizer/sections/platforms/AccountPlatformsOverview';
import { PlatformComparisonRow } from '@/components/paid-media/optimizer/sections/platforms/PlatformComparisonRow';

const CASES: { id: string; title: string; metrics: AccountPlatformMetrics; pending: number }[] = [
  { id: 'meta-unread', title: 'Meta not read, Google read', metrics: META_UNREAD, pending: 0 },
  { id: 'nothing-read', title: 'Nothing read', metrics: META_ONLY_UNREAD, pending: 1 },
  { id: 'both-read', title: 'Both read (unchanged)', metrics: MARCA_UNO_MP1, pending: 3 },
];

const LOADING = { id: 'loading', title: 'Loading' };

function Frame({ metrics, pending }: { metrics: AccountPlatformMetrics; pending: number }) {
  return (
    <div className="space-y-5">
      <section className="space-y-1.5 px-1">
        <AllPlatformsHeadline metrics={metrics} pendingCount={pending} />
        <div
          className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground"
          data-testid="overview-subline"
        >
          <AllPlatformsSubline metrics={metrics} />
        </div>
      </section>
      <AllPlatformsTiles metrics={metrics} pendingCount={pending} onOpenActions={() => {}} />
      <PlatformComparisonRow metrics={metrics} />
    </div>
  );
}

export function OptimizerUnreadHarness({
  locale,
  messages,
}: {
  locale: 'en' | 'es';
  messages: AbstractIntlMessages;
}) {
  return (
    <NextIntlClientProvider locale={locale} messages={messages} timeZone="UTC">
      <main className="mx-auto max-w-5xl space-y-10 bg-background p-6 text-foreground">
        {CASES.map((item) => (
          <article className="space-y-3" data-case={item.id} key={item.id}>
            <p className="font-mono text-[11px] text-muted-foreground uppercase">{item.title}</p>
            <Frame metrics={item.metrics} pending={item.pending} />
          </article>
        ))}
        <article className="space-y-3" data-case={LOADING.id}>
          <p className="font-mono text-[11px] text-muted-foreground uppercase">{LOADING.title}</p>
          <HeadlineSkeleton label="…" platforms={2} />
        </article>
      </main>
    </NextIntlClientProvider>
  );
}
