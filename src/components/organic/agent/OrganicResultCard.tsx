'use client';

import {
  type ChatMediaItem,
  chatMediaRefKey,
  type OrganicChatPresentation,
  organicChatPresentationSchema,
} from '@continuum/contracts';
import { useFormatter, useTimeZone, useTranslations } from 'next-intl';
import { memo, useMemo, useState } from 'react';
import { ChatPreview } from '@/components/chat/ChatPreview';
import { ChatMediaThumb } from '@/components/chat/media/ChatMedia';
import { MediaStrip } from '@/components/chat/media/MediaStrip';
import { mediaSource } from '@/components/chat/media/previewUrls';
import { ArrowUpRight, ChevronDown, ChevronRight } from '@/components/icons';
import { PlatformIcon } from '@/components/onboarding/PlatformIcons';
import { Button, buttonVariants } from '@/components/ui/button';
import { useChatMediaTiles } from '@/lib/media/chatMediaRefs';
import { organicPlatformLabel } from '@/lib/organic/platforms';
import { cn } from '@/lib/utils';
import type { OpenPlannerDraft } from '../openPlannerDraft';
import { DailyMetricPlot, formatMetric } from './DailyMetricPlot';
import type { ToolCallEvent, UiCard } from './types';

type Post = NonNullable<OrganicChatPresentation['posts']>[number];
type Metrics = NonNullable<OrganicChatPresentation['metrics']>;

// Join by call and ref, never by rank. Media can arrive in a later frame or survive
// a restore without its tool result. Leave every unmatched tile in its original strip.
export function collectResults(calls: ToolCallEvent[] | undefined, cards: UiCard[] | undefined) {
  const results = new Map<
    string,
    { data: OrganicChatPresentation; media: Map<string, ChatMediaItem> }
  >();
  // A result drawn as a view is not listed a second time as bare metrics; its posts still are.
  const drawn = new Set(
    cards?.flatMap((card) => (card.type === 'composed_view' ? [card.data.toolCallId] : [])),
  );
  for (const call of calls ?? []) {
    const result = call.result;
    if (call.ok !== true || !result || typeof result !== 'object' || !('presentation' in result))
      continue;
    const data = organicChatPresentationSchema.safeParse(result.presentation).data;
    if (data?.kind === 'planner')
      data.posts?.sort(
        (a, b) => (a.at ? Date.parse(a.at) : Infinity) - (b.at ? Date.parse(b.at) : Infinity),
      );
    if (data && !(drawn.has(call.toolCallId) && !data.posts?.length))
      results.set(call.toolCallId, { data, media: new Map() });
  }
  const remaining = results.size
    ? cards?.flatMap<UiCard>((card) => {
        if (card.type !== 'media_strip') return [card];
        const match = results.get(card.data.toolCallId);
        if (!match?.data.posts) return [card];
        const keys = new Set(match.data.posts.map((post) => post.mediaKey));
        const items = card.data.items.filter((item) => {
          const key = chatMediaRefKey(item.ref);
          if (!keys.has(key)) return true;
          match.media.set(key, item);
          return false;
        });
        if (!items.length) return [];
        return [
          {
            ...card,
            data: {
              ...card.data,
              items,
              total: Math.max(
                items.length,
                card.data.total - (card.data.items.length - items.length),
              ),
            },
          },
        ];
      })
    : cards;
  return { results, remaining };
}

const titles = {
  planner: 'workspacePlanner',
  own: 'chatOwnPosts',
  competitor: 'stripCompetitorPosts',
  metrics: 'chatPerformance',
} as const;

type Peaks = Map<string, { value: number; unit: Metrics[number]['unit']; count: number }>;

// Only compare the same unit on the same platform, within one tool result.
function postPeaks(posts: Post[], inherited: Post['platform']) {
  const platform = inherited ?? posts[0]?.platform;
  const peaks: Peaks = new Map();
  if (!platform || posts.length < 2 || posts.some((p) => (p.platform ?? inherited) !== platform))
    return peaks;
  for (const post of posts) {
    for (const metric of post.metrics ?? []) {
      const prev = peaks.get(metric.key);
      if (prev && prev.unit !== metric.unit) continue;
      peaks.set(metric.key, {
        value: Math.max(prev?.value ?? 0, metric.value),
        unit: metric.unit,
        count: (prev?.count ?? 0) + 1,
      });
    }
  }
  return peaks;
}

function MetricList({
  items,
  compact = false,
  peaks,
}: {
  items: Metrics;
  compact?: boolean;
  peaks?: Peaks;
}) {
  const t = useTranslations('organic');
  const format = useFormatter();
  return (
    <dl
      className={cn(
        'flex flex-wrap items-start gap-y-3 tabular-nums',
        compact ? 'gap-x-4 @lg:gap-x-7' : 'gap-x-4 @lg:gap-x-10',
      )}
    >
      {items.map(({ key, value, unit }) => {
        const label = t('chatResultMetric', { metric: key });
        const number = formatMetric(format, { value, unit });
        const peak = peaks?.get(key);
        const showBar =
          peak && peak.count > 1 && peak.unit === unit && peak.value > 0 && value >= 0;
        return (
          <div
            key={key}
            className={cn('flex max-w-full flex-col-reverse gap-1', !compact && 'grow basis-auto')}
          >
            <dt className="text-[13px] leading-tight text-muted-foreground">
              {label}
              {showBar && (
                <span
                  className="mt-1.5 block h-1 w-14 max-w-full rounded-full bg-muted"
                  title={t('chatRelativeMetric', {
                    metric: label,
                    value: formatMetric(format, peak),
                  })}
                >
                  <meter
                    className="sr-only"
                    min={0}
                    max={peak.value}
                    value={value}
                    aria-label={label}
                  />
                  <span
                    aria-hidden
                    className="block h-full rounded-full bg-primary/60"
                    style={{ width: (100 * value) / peak.value + '%' }}
                  />
                </span>
              )}
            </dt>
            <dd
              className={cn(
                'font-semibold tracking-tight [overflow-wrap:break-word]',
                compact
                  ? 'text-[15px] leading-5 @sm:text-base'
                  : 'text-[23px] leading-tight @lg:text-[28px]',
              )}
            >
              {number}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

function Channel({ platform, account }: Pick<Post, 'platform' | 'account'>) {
  if (!platform && !account) return null;
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      {platform && (
        <>
          <PlatformIcon platform={platform} size={16} />
          <span className={account ? 'sr-only' : undefined}>{organicPlatformLabel(platform)}</span>
        </>
      )}
      {account && <span className="truncate">{account}</span>}
    </span>
  );
}

// Mounted only while the day is being previewed. Reuse the transcript's signed thumbnails.
function DayAgenda({
  slots,
  media,
  brandId,
  label,
}: {
  slots: Post[];
  media: Map<string, ChatMediaItem>;
  brandId: string;
  label: string;
}) {
  const t = useTranslations('organic');
  const format = useFormatter();
  const refs = useMemo(
    () =>
      slots.flatMap((post) => {
        const tile = post.mediaKey && media.get(post.mediaKey);
        return tile ? [tile.ref] : [];
      }),
    [slots, media],
  );
  const { tiles } = useChatMediaTiles(brandId, refs, { enabled: refs.length > 0 });
  return (
    <>
      <p className="pb-2 text-sm font-semibold">{label}</p>
      {slots.map((post) => {
        const signed = post.mediaKey ? tiles.get(post.mediaKey) : undefined;
        const url = mediaSource(signed?.posterUrl) ?? mediaSource(signed?.thumbUrl);
        return (
          <div key={post.id} className="flex items-center gap-3 border-t py-3 last:pb-0">
            {url && (
              <ChatMediaThumb
                media={{ id: post.id, kind: 'image', url }}
                className="size-16 shrink-0 rounded-md object-cover"
              />
            )}
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium">
                <Channel platform={post.platform} />
                {post.at && post.at.length > 10 && (
                  <time dateTime={post.at}>
                    {format.dateTime(new Date(post.at), { timeStyle: 'short' })}
                  </time>
                )}
                <span className="text-muted-foreground">
                  {t('chatPostStatus', { status: post.status ?? 'other' })}
                </span>
              </div>
              {post.caption && (
                <p className="line-clamp-2 text-sm leading-snug [overflow-wrap:anywhere]">
                  {post.caption}
                </p>
              )}
            </div>
          </div>
        );
      })}
    </>
  );
}

// Calendar math uses day keys. Timestamps use the same time zone as the visible
// time, while date-only slots keep their calendar date across UTC offsets.
function timeline(posts: Post[], zone?: string) {
  const calendar = new Intl.DateTimeFormat('sv-SE', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const days = new Map<string, Post[]>();
  for (const post of posts) {
    if (!post.at) continue;
    const day = post.at.length === 10 ? post.at : calendar.format(new Date(post.at));
    const onDay = days.get(day) ?? [];
    onDay.push(post);
    days.set(day, onDay);
  }
  if (days.size < 2) return [];
  const keys = [...days.keys()].sort();
  const first = Date.parse(keys[0]!);
  const span = (Date.parse(keys.at(-1)!) - first) / 86400000 + 1;
  // For sparse reports, show the actual dates instead of implying a continuous week.
  const dates =
    span > 8
      ? keys
      : Array.from({ length: Math.max(7, span) }, (_, i) =>
          new Date(first + i * 86400000).toISOString().slice(0, 10),
        );
  return dates.map((day) => ({ day, posts: days.get(day) ?? [] }));
}

const COLLAPSED_POSTS = 3;
export const OrganicResultCard = memo(function OrganicResultCard({
  data,
  media,
  brandId,
  openDraft,
}: {
  data: OrganicChatPresentation;
  media: Map<string, ChatMediaItem>;
  brandId: string;
  openDraft: OpenPlannerDraft;
}) {
  const t = useTranslations('organic');
  const format = useFormatter();
  const [expanded, setExpanded] = useState(false);
  const planner = data.kind === 'planner';

  const zone = useTimeZone();
  const days = useMemo(
    () => (planner && data.posts ? timeline(data.posts, zone) : []),
    [planner, data.posts, zone],
  );
  const [day, setDay] = useState<string | null>(null);
  const selected = days.find((d) => d.day === day && d.posts.length);
  const posts = selected?.posts ?? data.posts ?? [];
  const peaks = useMemo(
    () => (planner ? undefined : postPeaks(posts, data.platform)),
    [planner, posts, data.platform],
  );
  const shortDate = (at: string) =>
    format.dateTime(new Date(at), {
      month: 'short',
      day: 'numeric',
      ...(at.length === 10 ? { timeZone: 'UTC' } : {}),
    });
  const range = [...new Set([data.from, data.to])]
    .filter((x): x is string => !!x)
    .map(shortDate)
    .join(' – ');
  return (
    <section data-result={data.kind} className="@container min-w-0 pt-3 pb-1 text-foreground">
      <header className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <h3 className="text-[17px] leading-6 font-semibold tracking-tight">
          {t(titles[data.kind])}
        </h3>
        {planner ? (
          <Button
            variant="ghost"
            size="sm"
            className="text-sm"
            onClick={() => openDraft(null, selected?.day ?? days[0]?.day)}
          >
            {t('chatOpenPlanner')}
            <ArrowUpRight />
          </Button>
        ) : (
          range && <span className="text-sm text-muted-foreground">{range}</span>
        )}
      </header>
      {(!posts.length || data.metrics) && (data.platform || data.account) && (
        <div className="mt-1 flex items-center text-sm text-muted-foreground">
          <Channel platform={data.platform} account={data.account} />
        </div>
      )}
      {data.metrics && (
        <div className="mt-3 border-y border-foreground/10 py-4">
          {data.metrics.some((item) => item.points?.length) ? (
            <DailyMetricPlot items={data.metrics} />
          ) : (
            <MetricList items={data.metrics} />
          )}
        </div>
      )}
      {days.length > 0 && (
        <div className="mt-3">
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1 text-sm">
            <span className="font-medium">
              {shortDate(days[0]!.day)} –{' '}
              {format.dateTime(new Date(days.at(-1)!.day), {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
                timeZone: 'UTC',
              })}
            </span>
            {selected ? (
              <Button variant="ghost" size="sm" onClick={() => setDay(null)}>
                {t('chatAllPosts')}
              </Button>
            ) : (
              <span className="text-muted-foreground">
                {t('chatDayCount', { count: posts.length })}
              </span>
            )}
          </div>
          <div className="flex gap-1" data-calendar="">
            {days.map(({ day, posts: slots }) => {
              const date = new Date(day);
              const active = selected?.day === day;
              const count = t('chatDayCount', { count: slots.length });
              const label =
                format.dateTime(date, { dateStyle: 'full', timeZone: 'UTC' }) + ', ' + count;
              const trigger = (
                <button
                  key={day}
                  type="button"
                  disabled={!slots.length}
                  aria-label={label}
                  aria-pressed={active}
                  onClick={() => setDay(active ? null : day)}
                  className="flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-lg bg-foreground/[.035] py-2 transition-colors enabled:hover:bg-foreground/10 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 aria-pressed:bg-foreground aria-pressed:text-background aria-pressed:enabled:hover:bg-foreground"
                >
                  <span className="text-[13px] capitalize opacity-80">
                    {format.dateTime(date, { weekday: 'short', timeZone: 'UTC' })}
                  </span>
                  <span className="text-base leading-5 font-semibold tabular-nums">
                    {format.dateTime(date, { day: 'numeric', timeZone: 'UTC' })}
                  </span>
                  <span aria-hidden className="mt-1 flex h-1.5 items-center gap-0.5">
                    {slots.length > 3 ? (
                      <span className="text-xs">{slots.length}</span>
                    ) : (
                      slots.map((slot) => (
                        <span
                          key={slot.id}
                          className={cn(
                            'size-1.5 rounded-full border',
                            slot.status === 'scheduled' || slot.status === 'published'
                              ? 'border-emerald-600 bg-emerald-600'
                              : slot.status === 'failed'
                                ? 'border-destructive bg-destructive'
                                : 'border-current',
                          )}
                        />
                      ))
                    )}
                  </span>
                </button>
              );
              return slots.length ? (
                <ChatPreview
                  key={day}
                  trigger={trigger}
                  activateOnTap
                  align="center"
                  openDelay={160}
                  className="w-80 p-4"
                >
                  <DayAgenda label={label} slots={slots} media={media} brandId={brandId} />
                </ChatPreview>
              ) : (
                trigger
              );
            })}
          </div>
        </div>
      )}
      {posts.length > 0 && (
        <ul className="divide-y divide-foreground/10">
          {posts.slice(0, expanded || selected ? posts.length : COLLAPSED_POSTS).map((post) => {
            const tile = post.mediaKey ? media.get(post.mediaKey) : undefined;
            const heading = (
              <Channel
                platform={post.platform ?? data.platform}
                account={post.account ?? data.account}
              />
            );
            const caption = post.caption && (
              <span className="line-clamp-2 text-[15px] leading-snug font-medium [overflow-wrap:anywhere] @sm:text-base">
                {post.caption}
              </span>
            );
            return (
              <li key={post.id} className="flex min-w-0 items-center gap-3 py-3.5 @lg:gap-5">
                {tile && (
                  <MediaStrip
                    eager={expanded || !!selected}
                    cover
                    previewContext={{
                      account: post.account ?? data.account,
                      caption: post.caption,
                      detail: planner
                        ? [
                            post.platform && organicPlatformLabel(post.platform),
                            post.at &&
                              format.dateTime(
                                new Date(post.at),
                                post.at.length === 10
                                  ? { dateStyle: 'medium', timeZone: 'UTC' }
                                  : { dateStyle: 'medium', timeStyle: 'short' },
                              ),
                            t('chatPostStatus', { status: post.status ?? 'other' }),
                          ]
                            .filter(Boolean)
                            .join(' · ')
                        : undefined,
                    }}
                    brandId={brandId}
                    items={[tile]}
                    className={cn('shrink-0', planner ? 'w-[24%] max-w-24' : 'w-[31%] max-w-36')}
                  />
                )}
                {planner ? (
                  <button
                    type="button"
                    onClick={() => openDraft(post.id)}
                    className="group flex min-w-0 flex-1 items-center gap-1 rounded-lg text-left focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                      <span className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[13px]">
                        {heading}
                        <span
                          className={cn(
                            'font-medium',
                            post.status === 'scheduled'
                              ? 'text-emerald-700 dark:text-emerald-300'
                              : post.status === 'failed'
                                ? 'text-destructive'
                                : 'text-muted-foreground',
                          )}
                        >
                          {t('chatPostStatus', { status: post.status ?? 'other' })}
                        </span>
                      </span>
                      {caption}
                      <span className="flex flex-wrap gap-x-2 text-[13px] leading-5 text-muted-foreground">
                        {post.at && (
                          <time dateTime={post.at}>
                            {format.dateTime(new Date(post.at), {
                              weekday: 'short',
                              month: 'short',
                              day: 'numeric',
                              ...(post.at.length === 10
                                ? { timeZone: 'UTC' }
                                : { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }),
                            })}
                          </time>
                        )}
                        {post.trial && t('trial_reel_1cfed77')}
                      </span>
                    </span>
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground group-hover:text-foreground" />
                  </button>
                ) : (
                  <div className="flex min-w-0 flex-1 flex-col gap-1.5 @sm:gap-2.5">
                    <div className="flex flex-wrap items-center gap-x-2 text-[13px] text-muted-foreground">
                      {heading}
                      {post.trial && <span>{t('trial_reel_1cfed77')}</span>}
                      {post.at && <time dateTime={post.at}>{shortDate(post.at)}</time>}
                      {post.permalink && (
                        <a
                          className={cn(
                            buttonVariants({ size: 'icon', variant: 'ghost' }),
                            'ml-auto -my-1.5 shrink-0',
                          )}
                          href={post.permalink}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={t('view_post_fe9715b')}
                          title={t('view_post_fe9715b')}
                        >
                          <ArrowUpRight className="size-4" />
                        </a>
                      )}
                    </div>
                    {caption}
                    {post.metrics && <MetricList items={post.metrics} compact peaks={peaks} />}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {!selected && posts.length > COLLAPSED_POSTS && (
        <Button
          size="sm"
          variant="ghost"
          aria-expanded={expanded}
          className="h-10 w-full border-0 bg-foreground/[.035] text-sm hover:bg-foreground/[.065]"
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? t('chatLess') : t('chatMore', { count: posts.length - COLLAPSED_POSTS })}
          <ChevronDown className={cn('size-4', expanded && 'rotate-180')} />
        </Button>
      )}
    </section>
  );
});
