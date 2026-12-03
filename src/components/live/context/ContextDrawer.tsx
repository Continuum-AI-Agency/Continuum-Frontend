'use client';

// "Complete your context": the drawer the context meter opens. Three tabs —
//   Complete      what Continuum read, how complete the context is, and the questions it could
//                 not answer from the platforms (each citing what it found), then the gaps that
//                 are fixed somewhere else (a connection, the Library) as links;
//   Learned today / Everything   the facts it may rely on, editable and deletable.

import type { ContextMeter, ContextMeterCriterion, ContextQuestion } from '@continuum/contracts';
import { ArrowUpRight } from 'lucide-react';
import { useCallback, useState } from 'react';
import { KnowledgeMap, knowledgeCopy } from '@/components/live/knowledge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Link } from '@/i18n/navigation';
import { ApiError } from '@/lib/api/errors';
import { type FactScope, useContextQuestions } from './api';
import { useContextCopy, useContextLocale } from './copy';
import { FactList } from './FactList';
import { QuestionCard } from './QuestionCard';

export type ContextDrawerTab = 'complete' | 'knowledge' | FactScope;

type SourceKey = 'connections' | 'ads' | 'optimizer' | 'knowledge' | 'analysis' | 'profile';

/** What was read, named from the criteria the meter scored (each criterion comes from one read). */
export function sourcesRead(criteria: readonly ContextMeterCriterion[]): SourceKey[] {
  const read = new Set<SourceKey>();
  for (const { key } of criteria) {
    if (key === 'platform_meta_ads' || key === 'platform_paid_sync_fresh') read.add('ads');
    else if (key.startsWith('platform_')) read.add('connections');
    else if (key === 'sale_margin' || key === 'sales_close_channel' || key === 'ad_restrictions')
      read.add('ads');
    else if (key === 'sales_record_source' || key === 'monthly_budget') read.add('optimizer');
    else if (key === 'upcoming_promo' || key.startsWith('connect_')) read.add('knowledge');
    else if (
      key.startsWith('readiness_item_') ||
      key === 'voice_profile' ||
      key === 'content_language'
    )
      read.add('profile');
    else if (key.startsWith('readiness_')) read.add('analysis');
  }
  const order: SourceKey[] = [
    'connections',
    'ads',
    'optimizer',
    'knowledge',
    'analysis',
    'profile',
  ];
  return order.filter((key) => read.has(key));
}

function MeterSummary({ meter }: { meter: ContextMeter }) {
  const copy = useContextCopy();
  const met = meter.criteria.filter((c) => c.met).length;
  return (
    <div className="flex flex-col gap-1.5" data-testid="context-meter-summary">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-2xl font-semibold tabular-nums tracking-tight text-foreground">
          {meter.score}%
        </span>
        <span className="text-xs text-muted-foreground tabular-nums">
          {copy.criteriaMet(met, meter.criteria.length)}
        </span>
      </div>
      <Progress
        value={meter.score}
        className="h-1.5"
        aria-label={copy.criteriaMet(met, meter.criteria.length)}
      />
    </div>
  );
}

function OneQuestionAtATime({
  brandId,
  questions,
  answered,
  onAnswered,
}: {
  brandId: string;
  questions: ContextQuestion[];
  answered: ReadonlySet<string>;
  onAnswered: (key: string) => void;
}) {
  const copy = useContextCopy();
  const current = questions.findIndex((question) => !answered.has(question.key));
  const shown = current === -1 ? questions : questions.slice(0, current + 1);
  const remaining = current === -1 ? 0 : questions.length - current - 1;
  return (
    <div className="flex flex-col gap-2.5">
      {shown.map((question) => (
        <QuestionCard
          key={question.key}
          brandId={brandId}
          question={question}
          onAnswered={onAnswered}
        />
      ))}
      {remaining > 0 && (
        <p className="text-xs text-muted-foreground tabular-nums" data-testid="context-more">
          {copy.moreQuestions(remaining)}
        </p>
      )}
    </div>
  );
}

function CompleteTab({ brandId, active }: { brandId: string; active: boolean }) {
  const copy = useContextCopy();
  const locale = useContextLocale();
  const questions = useContextQuestions(brandId, locale, active);
  // Questions are asked one at a time, in the Backend's order. An answered card stays (folded to
  // "saved") until the re-read drops it, and the next unanswered question opens below it.
  const [answered, setAnswered] = useState<ReadonlySet<string>>(() => new Set());
  const markAnswered = useCallback(
    (key: string) => setAnswered((held) => new Set(held).add(key)),
    [],
  );

  if (questions.isPending) {
    return (
      <div className="flex flex-col gap-3" aria-busy="true">
        <p className="text-sm text-muted-foreground">{copy.loading}</p>
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-28 w-full" />
      </div>
    );
  }
  if (questions.isError) {
    const notEnabled =
      questions.error instanceof ApiError && questions.error.code === 'live_not_enabled';
    return (
      <div className="flex flex-col items-start gap-2 py-6 text-sm">
        <p className="text-muted-foreground">{notEnabled ? copy.notEnabled : copy.failed}</p>
        {!notEnabled && (
          <Button size="sm" variant="outline" onClick={() => void questions.refetch()}>
            {copy.retry}
          </Button>
        )}
      </div>
    );
  }

  const { meter } = questions.data;
  const asked = new Set(questions.data.questions.map((q) => q.key));
  const elsewhere = meter.criteria.filter(
    (c) => !c.met && !asked.has(c.key) && c.fix?.startsWith('/'),
  );
  const sources = sourcesRead(meter.criteria).map((key) => copy.sources[key]);

  return (
    <div className="flex flex-col gap-4">
      <MeterSummary meter={meter} />
      {sources.length > 0 && (
        <p className="text-sm leading-relaxed text-muted-foreground" data-testid="context-intro">
          {copy.intro(sources)}
        </p>
      )}
      {questions.data.questions.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border px-4 py-6 text-center">
          <p className="text-sm font-medium text-foreground">{copy.allAnswered}</p>
          <p className="text-xs text-muted-foreground">{copy.allAnsweredBody}</p>
        </div>
      ) : (
        <OneQuestionAtATime
          brandId={brandId}
          questions={questions.data.questions}
          answered={answered}
          onAnswered={markAnswered}
        />
      )}
      {elsewhere.length > 0 && (
        <section className="flex flex-col gap-1.5">
          <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {copy.alsoMissing}
          </h3>
          <ul className="flex flex-col">
            {elsewhere.map((criterion) => (
              <li
                key={criterion.key}
                className="flex items-center justify-between gap-2 border-b border-border/50 py-1.5 text-sm last:border-b-0"
              >
                <span className="min-w-0 truncate text-foreground/85">{criterion.label}</span>
                <Link
                  href={criterion.fix as string}
                  className="inline-flex shrink-0 items-center gap-0.5 text-xs font-medium text-primary underline-offset-4 hover:underline"
                >
                  {copy.open}
                  <ArrowUpRight aria-hidden="true" className="size-3" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

export function ContextDrawer({
  brandId,
  open,
  onOpenChange,
  initialTab = 'complete',
}: {
  brandId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialTab?: ContextDrawerTab;
}) {
  const copy = useContextCopy();
  const locale = useContextLocale();
  const [tab, setTab] = useState<ContextDrawerTab>(initialTab);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-lg"
        data-testid="context-drawer"
      >
        <SheetHeader className="border-b border-border/60">
          <SheetTitle>{copy.title}</SheetTitle>
          <SheetDescription>{copy.description}</SheetDescription>
        </SheetHeader>
        <Tabs
          value={tab}
          onValueChange={(value) => setTab(value as ContextDrawerTab)}
          className="min-h-0 flex-1 gap-0"
        >
          <TabsList variant="line" className="mx-4 mt-2 max-w-[calc(100%-2rem)] gap-0">
            <TabsTrigger value="complete">{copy.tabComplete}</TabsTrigger>
            <TabsTrigger value="knowledge" data-testid="context-tab-knowledge">
              {knowledgeCopy(locale).tab}
            </TabsTrigger>
            <TabsTrigger value="today">{copy.tabToday}</TabsTrigger>
            <TabsTrigger value="all">{copy.tabAll}</TabsTrigger>
          </TabsList>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
            <TabsContent value="complete">
              <CompleteTab brandId={brandId} active={open && tab === 'complete'} />
            </TabsContent>
            <TabsContent value="knowledge">
              <KnowledgeMap brandId={brandId} active={open && tab === 'knowledge'} />
            </TabsContent>
            <TabsContent value="today">
              <FactList brandId={brandId} scope="today" active={open && tab === 'today'} />
            </TabsContent>
            <TabsContent value="all">
              <FactList brandId={brandId} scope="all" active={open && tab === 'all'} />
            </TabsContent>
          </div>
        </Tabs>
      </SheetContent>
    </Sheet>
  );
}
