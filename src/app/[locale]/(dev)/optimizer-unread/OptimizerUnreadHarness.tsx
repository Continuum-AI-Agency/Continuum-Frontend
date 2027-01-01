'use client';

// The overview's sentence, meta line, figure row and platforms table, as OptimizerOverview lays
// them out, over invented reads: Meta connected but not read with Google read, nothing read, both
// read (unchanged), and the recorded (anonymized) account whose Meta portfolios are paused or new,
// before and after its ad account is read. Then the loading placeholder, drawn by CSS only.

import type { AccountPlatformMetrics } from '@continuum/contracts';
import { type AbstractIntlMessages, NextIntlClientProvider } from 'next-intl';
import { HeadlineSkeleton } from '@/components/paid-media/optimizer/sections/OverviewSkeletons';
import {
  MARCA_UNO_MP1,
  META_ONLY_UNREAD,
  META_UNREAD,
} from '@/components/paid-media/optimizer/sections/platforms/__fixtures__/accountPlatformMetrics';
import {
  RECORDED_FRAME,
  RECORDED_META_ACCOUNT,
  RECORDED_META_OVERVIEW,
  RECORDED_PORTFOLIOS,
} from '@/components/paid-media/optimizer/sections/platforms/__fixtures__/metaAccountRead.recorded';
import {
  AllPlatformsHeadline,
  AllPlatformsSubline,
  AllPlatformsTiles,
} from '@/components/paid-media/optimizer/sections/platforms/AccountPlatformsOverview';
import {
  metaKindOf,
  pausedMetaPortfolios,
  withMetaAccountRead,
} from '@/components/paid-media/optimizer/sections/platforms/metaAccountRead';
import { PlatformComparisonRow } from '@/components/paid-media/optimizer/sections/platforms/PlatformComparisonRow';

const RECORDED_READ = withMetaAccountRead(
  RECORDED_FRAME,
  [{ accountId: RECORDED_META_ACCOUNT, overview: RECORDED_META_OVERVIEW }],
  metaKindOf(RECORDED_PORTFOLIOS),
);
const PAUSED = pausedMetaPortfolios(RECORDED_PORTFOLIOS);

type Case = {
  id: string;
  title: string;
  metrics: AccountPlatformMetrics;
  pending: number;
  paused?: string[];
};

const CASES: Case[] = [
  { id: 'meta-unread', title: 'Meta not read, Google read', metrics: META_UNREAD, pending: 0 },
  { id: 'nothing-read', title: 'Nothing read', metrics: META_ONLY_UNREAD, pending: 1 },
  { id: 'both-read', title: 'Both read (unchanged)', metrics: MARCA_UNO_MP1, pending: 3 },
  {
    id: 'recorded-before',
    title: 'Recorded account, producer only',
    metrics: RECORDED_FRAME,
    pending: 0,
  },
  {
    id: 'recorded-after',
    title: 'Recorded account, Meta read from the ad account',
    metrics: RECORDED_READ,
    pending: 0,
    paused: PAUSED,
  },
];

const LOADING = { id: 'loading', title: 'Loading' };

function Frame({ metrics, pending, paused }: Omit<Case, 'id' | 'title'>) {
  return (
    <div className="space-y-5">
      <section className="space-y-1.5 px-1">
        <AllPlatformsHeadline metrics={metrics} pendingCount={pending} />
        <div
          className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground"
          data-testid="overview-subline"
        >
          <AllPlatformsSubline metrics={metrics} pausedPortfolios={paused} />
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
            <Frame metrics={item.metrics} pending={item.pending} paused={item.paused} />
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
