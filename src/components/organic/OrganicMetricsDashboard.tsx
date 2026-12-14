'use client';

import { AnimatePresence, motion } from 'motion/react';
import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import React from 'react';
import {
  CartesianGrid,
  Cell,
  Label,
  Line,
  LineChart,
  Pie,
  PieChart,
  ReferenceLine,
  XAxis,
  YAxis,
} from 'recharts';
import { Gauge } from '@/components/charts/gauge';
import {
  type OrganicSyncFailure,
  type OrganicSyncStatusRequest,
  type OrganicSyncStatusResponse,
  organicSyncStatusResponseSchema,
} from '@/app/api/organic-analytics/sync/syncStatusSchema';
import { Pill, PillIndicator } from '@/components/kibo-ui/pill';
import { BestTimeTiles } from '@/components/organic/best-time/BestTimeTiles';
import { DisabledControl } from '@/components/organic/DisabledControl';
import { describeExportBlock, describeRefreshBlock } from '@/components/organic/disabledReasons';
import { OrganicMetricsWidgetSkeleton } from '@/components/organic/MetricsSkeleton';
import { OrganicAccountProfileHeader } from '@/components/organic/OrganicAccountProfileHeader';
import { mergePostWithFreshMedia } from '@/components/organic/organicPostMediaRecovery';
import { PostMediaPreviewImage } from '@/components/organic/PostMediaPreviewImage';
import { PostCommentsPanel } from '@/components/organic/primitives/PostCommentsPanel';
import { FreshnessBadge } from '@/components/shared/state';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import type { UiLocale } from '@/i18n/config';
import { useUiErrorMessage } from '@/i18n/errors';
import { formatDecimal } from '@/lib/format/decimal';
import { freshnessFromSyncedAt } from '@/lib/freshness/freshnessMeta';
import { type OrganicMetricMessageKey, organicMetricLabel } from '@/lib/organic/metricLabels';
import { organicPlatformLabel } from '@/lib/organic/platforms';
import { formatRelativeTime } from '@/lib/time/relativeTime';

const OrganicAudienceLocationMapCard = dynamic(
  () =>
    import('@/components/organic/OrganicAudienceLocationMapCard').then(
      (mod) => mod.OrganicAudienceLocationMapCard,
    ),
  { ssr: false },
);

import type {
  IntegrationErrorCode,
  OrganicMetricId,
  OrganicMetricPlatform,
  PostTrial,
  TrialStatus,
} from '@continuum/contracts';
import {
  kpiConfigForPlatform,
  organicMetricPlatformSchema,
  trialNextStepOf,
  trialStatusOf,
} from '@continuum/contracts';
import { Download, Flag, RotateCw, Send } from 'lucide-react';
import { BrandTrendsHeaderModule } from '@/components/brand-insights/BrandTrendsHeaderModule';
import { SendContinuumReportDialog } from '@/components/dashboard/SendContinuumReportDialog';
import { Reel, ReelContent, type ReelItem, ReelVideo } from '@/components/kibo-ui/reel';
import { PinToAgentButton } from '@/components/organic/agent/PinToAgentButton';
import { CreativeStrategyCard } from '@/components/organic/CreativeStrategyCard';
import { PostQuickLook } from '@/components/organic/cards/PostQuickLook';
import {
  type CompareExportSelection,
  OrganicCompareView,
} from '@/components/organic/compare/OrganicCompareView';
import { OrganicAwarenessReportView } from '@/components/organic/OrganicAwarenessReportView';
import { OrganicWinnersSection } from '@/components/organic/OrganicWinnersSection';
import {
  articleFor,
  formatCompactNumber,
  formatDateRangeLabel,
  formatDateTime,
  formatNumber,
  formatPercentChange,
  formatRate,
  formatShortDate,
  NO_DATA,
  trendDirection,
} from '@/components/organic/organic-format';
import {
  buildDateAlignedSeries,
  buildPostMetricSeries,
  calculateHookRate,
  countNumericSeriesPoints,
  DRILLDOWN_WINDOW_DAYS,
  type DrilldownWindow,
  dayOverDayComparisonFromTrends,
  filterPostsByYoutubeType,
  firstPostPage,
  formatWatchTime,
  isTrendKeyGraphable,
  isYouTubeShort,
  latestNumericDate,
  nextPostPage,
  POST_GALLERY_MAX_DAYS,
  POST_HISTORY_ACCOUNT_STANDIN_COPY,
  POST_HISTORY_EMPTY_COPY,
  POST_HISTORY_TRACKED_DAYS,
  POST_PAGE_LIMIT,
  type PostMetricKey,
  type PostPageCursor,
  type PostSeriesPoint,
  type PostSortKey,
  postHistoryProgressCopy,
  postPageRange,
  postPeriodComparisons,
  resolveReportViewState,
  sortPosts,
  splitTrialPosts,
  summarizeYoutubeTypeMetrics,
  trendLineShape,
  windowEndingOn,
  type YoutubePostTypeFilter,
} from '@/components/organic/organic-metrics-utils';
import {
  buildOrganicReportCsv,
  buildOrganicReportHtml,
} from '@/components/organic/organic-report-utils';
import {
  buildPostActivityDays,
  renderPostActivityReferenceLines,
} from '@/components/organic/PostActivityMarkers';
import {
  MetricsScopeSelector,
  type AccountsByPlatform as ScopeAccountsByPlatform,
} from '@/components/organic/selection/MetricsScopeSelector';
import { MetricStrip, type MetricStripItem } from '@/components/shared/MetricStrip';
import { SectionHeader } from '@/components/shared/SectionHeader';
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from '@/components/ui/chart';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { HoverCard, HoverCardContent, HoverCardTrigger } from '@/components/ui/hover-card';
import { IntegrationErrorBanner } from '@/components/ui/IntegrationErrorBanner';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Separator } from '@/components/ui/separator';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useOrganicInsights } from '@/hooks/useOrganicInsights';
import { isAllZeroPost, useOrganicPostDetail } from '@/hooks/useOrganicPostDetail';
import { kpiMetricToMentionSuggestion } from '@/lib/agent/kpi-mentions';
import {
  fetchOrganicAnalytics,
  isOrganicAnalyticsCancellation,
} from '@/lib/api/organicAnalytics.client';
import { useAccountSelectionStore } from '@/lib/integrations/accountSelectionStore';
import { hookRateTextColor } from '@/lib/organic/hook-rate-color';
import type { OrganicComputedInsight } from '@/lib/organic/organic-insights.types';
import { consumePrefetched } from '@/lib/prefetch/organic-metrics-cache';
import type { OrganicMetricsBrandInsights } from '@/lib/schemas/brandInsights';
import type {
  AudienceDemographicEntry,
  ContentTypePerformance,
  MetricComparison,
  OrganicDateRangePreset,
  OrganicMetrics,
  OrganicMetricsResponse,
  OrganicPost,
} from '@/lib/schemas/organicMetrics';
import { cn } from '@/lib/utils';

export type OrganicAccountOption = {
  integrationAccountId: string;
  name: string;
  externalAccountId: string | null;
};

type MetricsPlatform = OrganicMetricPlatform;
type AccountsByPlatform = Record<MetricsPlatform, OrganicAccountOption[]>;
type MetricsViewMode = 'account' | 'posts' | 'compare';

const METRICS_PLATFORMS = organicMetricPlatformSchema.options;

function isMetricsPlatform(value: string): value is MetricsPlatform {
  return organicMetricPlatformSchema.safeParse(value).success;
}

const PLATFORM_LABELS: Record<MetricsPlatform, string> = {
  instagram: 'Instagram',
  facebook: 'Facebook',
  tiktok: 'TikTok',
  youtube: 'YouTube',
  linkedin: 'LinkedIn',
  x: 'X',
};

type Props = {
  brandId: string;
  accountsByPlatform: AccountsByPlatform;
  initialPlatform?: MetricsPlatform;
  /** Brand-insight trend signals (market trends / events / questions). */
  brandInsights?: OrganicMetricsBrandInsights | null;
};

type LoadState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error'; message: string; errorCode?: IntegrationErrorCode; retryAfter?: number }
  | { status: 'success'; data: OrganicMetricsResponse };

type SectionState<T> =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error'; message: string; errorCode?: IntegrationErrorCode; retryAfter?: number }
  | { status: 'success'; data: T };

type DemographicsSlice = {
  audienceDemographics: OrganicMetricsResponse['audienceDemographics'];
};

const DEFAULT_RANGE_PRESET: OrganicDateRangePreset = 'last_7d';

const RANGE_OPTIONS: OrganicDateRangePreset[] = [
  'today',
  'yesterday',
  'last_7d',
  'last_14d',
  'last_30d',
  'last_month',
];

const RANGE_LABEL_OVERRIDES: Partial<Record<OrganicDateRangePreset, string>> = {
  today: 'Today (24h)',
};

type KpiMetric = { key: OrganicMetricId; label: string; format?: 'count' | 'percent' };

function getKpiConfig(
  platform: MetricsPlatform,
  translate?: (key: OrganicMetricMessageKey) => string,
): KpiMetric[] {
  const metrics = kpiConfigForPlatform(platform);
  return translate
    ? metrics.map((metric) => ({ ...metric, label: organicMetricLabel(metric.key, translate) }))
    : metrics;
}
const genderChartConfig = {
  value: { label: 'Followers', color: 'var(--primary)' },
} satisfies ChartConfig;

const drilldownChartConfig = {
  value: { label: 'Value', color: '#0284c7' },
} satisfies ChartConfig;

const ACCOUNT_TREND_MAP: Partial<
  Record<
    keyof OrganicMetrics,
    | 'reach'
    | 'views'
    | 'accountsEngaged'
    | 'comments'
    | 'newFollowers'
    | 'profileVisits24h'
    | 'reelsViews'
    | 'postViews'
    | 'storiesViews'
    | 'followerReach'
    | 'nonFollowerReach'
    | 'avgRetentionRate'
    | 'avgSkipRate'
    | 'likes'
    | 'hookRate'
    | 'shares'
    | 'subscribers'
    | 'following'
    | 'videoCount'
  >
> = {
  accountsEngaged: 'accountsEngaged',
  reach: 'reach',
  views: 'views',
  reelsViews: 'reelsViews',
  postViews: 'postViews',
  storiesViews: 'storiesViews',
  followerReach: 'followerReach',
  nonFollowerReach: 'nonFollowerReach',
  comments: 'comments',
  newFollowers: 'newFollowers',
  profileVisits24h: 'profileVisits24h',
  profileVisitsYesterday: 'profileVisits24h',
  avgRetentionRate: 'avgRetentionRate',
  avgSkipRate: 'avgSkipRate',
  likes: 'likes',
  hookRate: 'hookRate',
  shares: 'shares',
  subscribers: 'subscribers',
  following: 'following',
  videoCount: 'videoCount',
};

// Maps insight metric tags → KPI keys they're relevant to
const INSIGHT_KPI_MAP: Record<string, Array<keyof OrganicMetrics>> = {
  newFollowers: ['newFollowers'],
  nonFollowerReach: ['nonFollowerReach'],
  reach: ['reach'],
  views: ['views', 'postViews', 'reelsViews'],
  totalInteractions: ['accountsEngaged'],
  accountsEngaged: ['accountsEngaged'],
  saved: ['accountsEngaged'],
  comments: ['comments'],
  country: ['followerReach'],
  age: ['followerReach'],
  profileVisits24h: ['profileVisits24h'],
};

const POST_METRIC_LABELS: Record<PostMetricKey, string> = {
  reach: 'Reach',
  views: 'Views',
  engagement: 'Engagement',
  comments: 'Comments',
};

function rangeLabel(preset: OrganicDateRangePreset) {
  return RANGE_LABEL_OVERRIDES[preset] ?? preset.replace(/_/g, ' ');
}

function mergePosts(existing: OrganicPost[], incoming: OrganicPost[]) {
  const map = new Map(existing.map((post) => [post.id, post]));
  incoming.forEach((post) => {
    const prev = map.get(post.id);
    const merged = { ...(prev ?? {}), ...post };
    if (prev) {
      // Reuse the media URLs already loaded/displayed in the gallery. The
      // per-post detail fetch returns freshly-signed URLs for identical media;
      // swapping them in would force the browser to re-download and flash.
      // Metrics still hydrate from the incoming detail; only media stays put.
      merged.mediaUrl = prev.mediaUrl ?? post.mediaUrl;
      merged.thumbnailUrl = prev.thumbnailUrl ?? post.thumbnailUrl;
      merged.carouselMedia = prev.carouselMedia ?? post.carouselMedia;
    }
    map.set(post.id, merged);
  });
  return Array.from(map.values()).sort((a, b) => {
    const dateA = a.timestamp ? Date.parse(a.timestamp) : 0;
    const dateB = b.timestamp ? Date.parse(b.timestamp) : 0;
    return dateB - dateA;
  });
}

function downloadTextFile(params: { content: string; fileName: string; mimeType: string }) {
  const blob = new Blob([params.content], { type: params.mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = params.fileName;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function demographicColor(label: string) {
  const normalized = label.trim().toLowerCase();
  if (normalized === 'female') return 'var(--primary)';
  if (normalized === 'male') return 'var(--secondary)';
  if (normalized === 'unknown') return 'var(--muted-foreground)';
  return 'var(--accent)';
}

function resolveProfileVisits(metrics: OrganicMetrics) {
  return metrics.profileVisits24h ?? metrics.profileVisitsYesterday;
}

// Which window a delta actually describes. The backend emits both a
// period-over-period map (`comparison`) and a day-over-day one
// (`comparisonDaily`); labelling the second as the first is what put "vs previous
// period" beside a one-day swing.
type ComparisonBasis = 'period' | 'day';

type BasisComparison = { comparison: MetricComparison; basis: ComparisonBasis };

function comparisonFromMap(
  map: OrganicMetricsResponse['comparison'],
  metricKey: keyof OrganicMetrics,
): MetricComparison | undefined {
  if (!map) return undefined;
  if (metricKey === 'profileVisits24h') {
    return map.profileVisits24h ?? map.profileVisitsYesterday;
  }
  return map[metricKey];
}

// Prefers the true period-over-period comparison. Falls back to the backend's own
// day-over-day map, and only then to a day-over-day read of the daily series —
// each step carries the basis forward so the adjacent label never overstates the
// window it covers.
function metricComparisonFor(
  data: OrganicMetricsResponse,
  metricKey: keyof OrganicMetrics,
): BasisComparison | null {
  const period = comparisonFromMap(data.comparison, metricKey);
  if (period) return { comparison: period, basis: 'period' };

  const daily = comparisonFromMap(data.comparisonDaily, metricKey);
  if (daily) return { comparison: daily, basis: 'day' };

  const derived = dayOverDayComparisonFromTrends(data.trends, ACCOUNT_TREND_MAP[metricKey]);
  return derived ? { comparison: derived, basis: 'day' } : null;
}

// The drilldown keeps its own window, independent of the range filter above, and
// anchors it to the range's last reported day. Building the axis from calendar
// dates (rather than from the last N points a metric happens to have) is what
// stops two metrics rendering two different date spans under one shared label.
function buildAccountMetricSeries(params: {
  data: OrganicMetricsResponse;
  metricKey: keyof OrganicMetrics;
  window: DrilldownWindow;
}) {
  const { data, metricKey, window } = params;
  const trendKey = ACCOUNT_TREND_MAP[metricKey];
  if (!trendKey) return [];

  const axis = windowEndingOn(data.range.until, DRILLDOWN_WINDOW_DAYS[window]);
  return buildDateAlignedSeries({
    trends: data.trends,
    trendKey,
    since: axis.since,
    until: axis.until,
  });
}

function isVideoPost(post: OrganicPost) {
  const mediaType = (post.mediaType ?? '').toUpperCase();
  const productType = (post.mediaProductType ?? '').toUpperCase();
  return mediaType.includes('VIDEO') || productType.includes('REEL');
}

function isCarouselPost(post: OrganicPost) {
  const mediaType = (post.mediaType ?? '').toUpperCase();
  return mediaType.includes('CAROUSEL') || (post.carouselMedia?.length ?? 0) > 1;
}

function getPostPreviewUrl(post: OrganicPost) {
  return (
    post.mediaUrl ??
    post.thumbnailUrl ??
    post.carouselMedia?.[0]?.mediaUrl ??
    post.carouselMedia?.[0]?.thumbnailUrl ??
    null
  );
}

// The three numbers the gallery exists to show. Rendered on the card face because
// per-post performance is the only reason to open this view, and the card used to
// carry none of it.
function postFaceMetrics(
  post: OrganicPost,
  locale: UiLocale,
  translate: ReturnType<typeof useTranslations<'organic'>>,
): MetricStripItem[] {
  return [
    {
      label: translate('cardMetric_reach'),
      value: formatCompactNumber(post.metrics?.reach, locale),
    },
    {
      label: translate('cardMetric_views'),
      value: formatCompactNumber(post.metrics?.views, locale),
    },
    {
      label: translate('cardMetric_engagement'),
      value: formatCompactNumber(post.metrics?.totalInteractions, locale),
    },
  ];
}

function PostGalleryCard({
  post,
  selected,
  loading,
  onSelect,
  onRecoverMedia,
  platform = 'instagram',
}: {
  post: OrganicPost;
  selected: boolean;
  loading: boolean;
  onSelect: () => void;
  onRecoverMedia?: (postId: string) => void;
  platform?: MetricsPlatform;
}) {
  const uiLocale = useLocale();
  const uiText = useTranslations('organic');
  const preview = getPostPreviewUrl(post);
  // A video card shows its still until the pointer is on it: a gallery of autoplaying reels
  // downloads every film in range before anyone looks at one.
  const [hovered, setHovered] = React.useState(false);
  const still = post.thumbnailUrl ?? null;
  // TikTok and YouTube only expose a thumbnail (no playable file), so they render
  // as a still + permalink rather than an inline <video>.
  const isThumbnailOnlyVideo = platform === 'tiktok' || platform === 'youtube';
  const video = !isThumbnailOnlyVideo && isVideoPost(post);
  const carousel = isCarouselPost(post);
  // One aspect-ratio frame for every card instead of six fixed pixel heights. In a
  // fluid auto-fit grid a fixed height and a ratio-driven child disagree by
  // definition, and the parent's overflow-hidden then crops the media. A ratio box
  // scales with the column, so nothing is clipped and the grid stays even.
  const reelData: ReelItem[] = preview
    ? [
        {
          id: `${post.id}-reel`,
          type: 'video',
          src: preview,
          duration: 8,
          title: post.title,
          description: post.caption,
        },
      ]
    : [];

  return (
    <motion.button
      layout
      transition={{ duration: 0.26, ease: [0.2, 0.8, 0.2, 1] }}
      type="button"
      onClick={onSelect}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      aria-label={uiText('openPostAnalytics', { post: post.title ?? post.mediaType ?? post.id })}
      className={cn(
        'group relative block w-full overflow-hidden rounded-xl border border-border bg-surface text-left transition-[transform,box-shadow,opacity,border-color] duration-200',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60 focus-visible:ring-offset-1',
        selected
          ? 'ring-2 ring-blue-500/60 border-blue-400/60 shadow-lg shadow-blue-500/15'
          : 'hover:-translate-y-0.5 hover:shadow-md',
      )}
    >
      <div className="relative flex aspect-[4/5] w-full items-center justify-center overflow-hidden bg-black/90 ring-1 ring-black/10 dark:ring-white/10">
        {preview ? (
          video && !isThumbnailOnlyVideo && (hovered || !still) ? (
            // aspect-auto defeats the Reel root's own aspect-[9/16] so the video
            // letterboxes inside this frame instead of overflowing and being cropped.
            <Reel
              className="h-full w-full aspect-auto"
              data={reelData}
              defaultMuted
              playing={hovered}
            >
              <ReelContent>
                {(item) => (
                  <ReelVideo
                    src={item.src}
                    className="h-full w-full object-contain"
                    playsInline
                    muted
                    loop
                  />
                )}
              </ReelContent>
            </Reel>
          ) : (
            <div className="relative h-full w-full">
              <PostMediaPreviewImage
                postId={post.id}
                src={(video && still) || preview}
                alt={post.title ?? post.caption ?? uiText('post_media_27a8b3f')}
                className="h-full w-full object-contain outline outline-1 outline-black/10 dark:outline-white/10"
                onRecover={onRecoverMedia}
              />
              {isThumbnailOnlyVideo && post.permalink ? (
                <a
                  href={post.permalink}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="absolute inset-0 flex items-center justify-center bg-black/20 opacity-0 transition-opacity duration-200 hover:opacity-100"
                >
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-white/90 shadow-lg">
                    <svg
                      viewBox="0 0 24 24"
                      fill="currentColor"
                      className="ml-0.5 h-5 w-5 text-black"
                      aria-hidden="true"
                    >
                      <path d="M8 5v14l11-7z" />
                    </svg>
                  </div>
                </a>
              ) : null}
            </div>
          )
        ) : (
          <div className="h-full w-full flex items-center justify-center">
            <span className="text-xs text-muted-foreground">
              {uiText('media_preview_unavailable_045101c')}
            </span>
          </div>
        )}

        <div className="absolute left-2 top-2 flex items-center gap-1">
          {platform === 'youtube' ? (
            <Pill variant={isYouTubeShort(post) ? 'warning' : 'violet'}>
              {isYouTubeShort(post) ? uiText('short_f5d61ea') : uiText('video_d534be8')}
            </Pill>
          ) : (
            <Pill variant={video ? 'violet' : carousel ? 'warning' : 'muted'}>
              {video
                ? uiText('reel_video_2d14634')
                : carousel
                  ? uiText('carousel_37219fb')
                  : uiText('post_a555462')}
            </Pill>
          )}
          {carousel ? (
            <Pill variant="muted">
              {uiText.rich('sentence_85fa345ad646', {
                count: (post.carouselMedia?.length ?? 0) || 1,
              })}
            </Pill>
          ) : null}
          {post.trial ? <Pill variant="violet">{uiText('trial_98a66e9')}</Pill> : null}
        </div>
        {post.isBoosted ? (
          <Pill className="absolute right-2 top-2" variant="warning">
            {uiText('boosted_c1f1c88')}
          </Pill>
        ) : null}
        {loading ? (
          <Pill className="absolute bottom-2 right-2" variant="teal">
            {uiText('loading_details_eefe44f')}
          </Pill>
        ) : null}
      </div>

      <div className="px-2.5 py-2">
        {loading && isAllZeroPost(post) ? (
          <Skeleton className="h-4 w-full rounded" />
        ) : (
          <MetricStrip items={postFaceMetrics(post, uiLocale, uiText)} />
        )}
        {post.trial ? <TrialVerdictLine trial={post.trial} /> : null}
        <span className="mt-1 block text-2xs text-muted-foreground">
          {formatDateTime(post.timestamp, uiLocale)}
        </span>
      </div>
    </motion.button>
  );
}

const TRIAL_STATUS_PILL: Record<
  TrialStatus,
  { label: string; variant: 'success' | 'teal' | 'muted' }
> = {
  winner: { label: 'Winner', variant: 'success' },
  measuring: { label: 'Measuring', variant: 'teal' },
  loser: { label: 'Missed', variant: 'muted' },
  unmeasured: { label: 'Too little data', variant: 'muted' },
};

/** A trial is judged against the account's ordinary reels on hook rate, never on raw reach. */
function TrialVerdictLine({ trial }: { trial: PostTrial }) {
  const uiLocale = useLocale();
  const uiText = useTranslations('organic');
  const status = trialStatusOf(trial);
  const { variant } = TRIAL_STATUS_PILL[status];
  const verdict = trial.verdict;
  return (
    <div className="mt-1.5 space-y-1" title={verdict?.reason}>
      <div className="flex flex-wrap items-center gap-1.5">
        <Pill variant={variant}>{uiText('trialStateLabel', { status })}</Pill>
        {verdict?.hookRate != null && verdict.medianHookRate != null ? (
          <span className="text-2xs tabular-nums text-muted-foreground">
            {uiText('sentence_b723a9d8d548', {
              hook: formatDecimal(verdict.hookRate, 1, uiLocale),
              median: formatDecimal(verdict.medianHookRate, 1, uiLocale),
            })}
          </span>
        ) : status === 'measuring' ? (
          <span className="text-2xs text-muted-foreground">
            {uiText('judged_3_days_after_posting_13b2428')}
          </span>
        ) : null}
      </div>
      {verdict ? <span className="sr-only">{verdict.reason}</span> : null}
      {trialNextStepOf(trial) === 'graduate_in_app' ? (
        <span className="block text-2xs text-foreground text-pretty">
          {uiText('share_it_to_followers_in_the_instagram_app_e094d02')}
        </span>
      ) : null}
    </div>
  );
}

function TikTokEmbed({ videoId, permalink }: { videoId: string; permalink: string }) {
  const containerRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    while (container.firstChild) container.removeChild(container.firstChild);

    const blockquote = document.createElement('blockquote');
    blockquote.className = 'tiktok-embed';
    blockquote.setAttribute('cite', permalink);
    blockquote.setAttribute('data-video-id', videoId);
    blockquote.style.maxWidth = '100%';

    const section = document.createElement('section');
    blockquote.appendChild(section);
    container.appendChild(blockquote);

    const existingScript = document.querySelector('script[src="https://www.tiktok.com/embed.js"]');
    if (existingScript) existingScript.remove();

    const script = document.createElement('script');
    script.src = 'https://www.tiktok.com/embed.js';
    script.async = true;
    container.appendChild(script);

    return () => {
      while (container.firstChild) container.removeChild(container.firstChild);
    };
  }, [videoId, permalink]);

  return (
    <div
      ref={containerRef}
      className="flex min-h-[clamp(240px,60dvh,600px)] max-h-[clamp(360px,75dvh,800px)] w-full items-center justify-center overflow-hidden [&_iframe]:!max-h-[clamp(360px,75dvh,800px)]"
    />
  );
}

// Folds the post-snapshot stat cards (reach/views/engagement/comments plus any
// watch-time and hook-rate metrics) into the quiet one-line MetricStrip. Reach
// is lifetime-to-date only (no period comparison exists for it — see
// PostComparisonKey). The other metrics show the backend-computed
// period-over-period total (current 7d vs prior 7d) once 14 days of history
// are tracked; until then they read as absent rather than substituting the
// lifetime total under a "(7d)" label.
function buildPostSnapshotStripItems(
  post: OrganicPost,
  metricComparisons: Partial<Record<string, MetricComparison>>,
  locale: UiLocale,
  translate: ReturnType<typeof useTranslations<'organic'>>,
): MetricStripItem[] {
  const windowed = (key: 'views' | 'engagement' | 'comments') =>
    metricComparisons[key] ? formatNumber(metricComparisons[key]?.current, locale) : NO_DATA;

  const items: MetricStripItem[] = [
    {
      label: translate('reachLifetime'),
      value: formatNumber(post.metrics?.reach, locale),
    },
    {
      label: translate('viewsSevenDays'),
      value: windowed('views'),
      deltaPct: metricComparisons.views?.percentageChange,
    },
    {
      label: translate('engagementSevenDays'),
      value: windowed('engagement'),
      deltaPct: metricComparisons.engagement?.percentageChange,
    },
    {
      label: translate('commentsSevenDays'),
      value: windowed('comments'),
      deltaPct: metricComparisons.comments?.percentageChange,
    },
  ];

  if (
    post.metrics?.reelsAvgWatchTime !== undefined ||
    post.metrics?.reelsVideoViewTotalTime !== undefined
  ) {
    items.push(
      {
        label: translate('averageWatchTime'),
        value: formatWatchTime(post.metrics?.reelsAvgWatchTime, locale),
      },
      {
        label: translate('totalWatchTime'),
        value: formatWatchTime(post.metrics?.reelsVideoViewTotalTime, locale),
      },
    );
  }

  const hookRate = calculateHookRate(post);
  if (hookRate !== undefined) {
    items.push({
      label: translate('hookRate'),
      value: `${formatDecimal(hookRate, 1, locale)}%`,
      valueColor: hookRateTextColor(hookRate),
    });
  }

  if (typeof post.metrics?.retentionRate === 'number') {
    items.push({
      label: translate('retention'),
      value: `${formatDecimal(post.metrics.retentionRate, 1, locale)}%`,
    });
  }

  return items;
}

function PostSnapshotPanel({
  post,
  selectedMetric,
  onMetricSelect,
  series,
  accountSeries,
  loading,
  onRecoverMedia,
  platform = 'instagram',
}: {
  post: OrganicPost;
  selectedMetric: PostMetricKey;
  onMetricSelect: (metric: PostMetricKey) => void;
  series: PostSeriesPoint[];
  accountSeries?: PostSeriesPoint[];
  loading: boolean;
  onRecoverMedia?: (postId: string) => void;
  platform?: MetricsPlatform;
}) {
  const uiLocale = useLocale();
  const uiText = useTranslations('organic');
  const preview = getPostPreviewUrl(post);
  // TikTok and YouTube only expose a thumbnail (no playable file), so they render
  // as a still + permalink rather than an inline <video>.
  const isThumbnailOnlyVideo = platform === 'tiktok' || platform === 'youtube';
  const video = !isThumbnailOnlyVideo && isVideoPost(post);
  const metricComparisons = postPeriodComparisons(post);
  // Per-post history accrues one daily snapshot per day tracked (Meta serves no
  // media-level history). Surface how far along the 7-day sparkline walk is —
  // the period-over-period comparison badges above need a longer 14-day walk,
  // tracked separately via metricComparisons being empty until then.
  const trendDays = post.breakdown7d?.length ?? 0;
  // Show skeletons only while the detail fetch is in flight AND the base post has
  // no metrics yet, so an already-populated post is never hidden behind a loader.
  const metricsPending = loading && isAllZeroPost(post);
  const postLine = trendLineShape(countNumericSeriesPoints(series));
  const accountLine = trendLineShape(countNumericSeriesPoints(accountSeries ?? []));
  const hasPostSeries = countNumericSeriesPoints(series) > 0;
  const hasAccountSeries = countNumericSeriesPoints(accountSeries ?? []) > 0;

  return (
    <motion.aside
      key={post.id}
      initial={{ opacity: 0, x: 36 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 36 }}
      transition={{ duration: 0.24, ease: [0.2, 0.8, 0.2, 1] }}
      className="min-h-0"
    >
      <div className="h-full bg-surface">
        <SectionHeader
          title={uiText('post_snapshot_0cba5eb')}
          meta={
            <span className="text-xs text-muted-foreground">
              {formatDateTime(post.timestamp, uiLocale)}
            </span>
          }
          action={
            <div className="flex items-center gap-1">
              {post.isBoosted ? <Pill variant="warning">{uiText('boosted_c1f1c88')}</Pill> : null}
              {loading ? <Pill variant="teal">{uiText('refreshing_f92e2ad')}</Pill> : null}
            </div>
          }
        />
        <div className="p-3 h-full">
          <div className="mb-3 overflow-hidden rounded-lg bg-black/90">
            {isThumbnailOnlyVideo && post.permalink ? (
              <TikTokEmbed videoId={post.id} permalink={post.permalink} />
            ) : preview ? (
              video ? (
                <Reel
                  className="aspect-auto max-h-[320px] min-h-[180px] w-full"
                  data={[
                    {
                      id: `${post.id}-snapshot`,
                      type: 'video',
                      src: preview,
                      duration: 8,
                      title: post.title,
                      description: post.caption,
                    },
                  ]}
                  defaultMuted
                >
                  <ReelContent>
                    {(item) => (
                      <ReelVideo
                        src={item.src}
                        className="h-full w-full object-contain"
                        playsInline
                        muted
                        loop
                      />
                    )}
                  </ReelContent>
                </Reel>
              ) : (
                <PostMediaPreviewImage
                  postId={post.id}
                  src={preview}
                  alt={post.title ?? post.caption ?? uiText('selected_post_4e7c5d9')}
                  className="max-h-[320px] min-h-[180px] w-full object-contain"
                  onRecover={onRecoverMedia}
                  fallbackLabel={uiText('preview_unavailable_for_this_post_f5bc96f')}
                />
              )
            ) : (
              <div className="flex min-h-[180px] items-center justify-center">
                <span className="text-xs text-muted-foreground">
                  {uiText('preview_unavailable_for_this_post_f5bc96f')}
                </span>
              </div>
            )}
          </div>

          <div className="mb-3">
            {metricsPending ? (
              <div className="grid grid-cols-2 gap-1.5">
                {Array.from({ length: 6 }).map((_, i) => (
                  <Skeleton key={i} className="h-[48px] rounded-lg" />
                ))}
              </div>
            ) : (
              <MetricStrip
                items={buildPostSnapshotStripItems(post, metricComparisons, uiLocale, uiText)}
              />
            )}
          </div>

          <div className="mb-3">
            <div className="flex items-center justify-between mb-2 flex-wrap gap-2">
              <div className="inline-flex rounded-md border border-border bg-muted/20 p-0.5">
                {(Object.keys(POST_METRIC_LABELS) as PostMetricKey[]).map((metricKey) => (
                  <button
                    key={metricKey}
                    type="button"
                    className={cn(
                      'h-8 rounded px-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60',
                      selectedMetric === metricKey
                        ? 'bg-accent/20 text-foreground'
                        : 'text-muted-foreground',
                    )}
                    onClick={() => onMetricSelect(metricKey)}
                    aria-label={uiText('showMetricTrend', {
                      metric: uiText('postMetricLabel', { metric: metricKey }),
                    })}
                    aria-pressed={selectedMetric === metricKey}
                  >
                    {uiText('postMetricLabel', { metric: metricKey })}
                  </button>
                ))}
              </div>
              <span className="px-1 text-xs text-muted-foreground">
                {uiText('last_7_days_0603dec')}
              </span>
            </div>
            {metricsPending ? (
              <Skeleton className="h-24 w-full rounded-lg" />
            ) : hasPostSeries ? (
              <>
                <ChartContainer
                  config={{ value: { ...drilldownChartConfig.value, label: uiText('chartValue') } }}
                  className="h-24 w-full"
                >
                  <LineChart data={series}>
                    <CartesianGrid vertical={false} strokeDasharray="3 3" />
                    <XAxis dataKey="date" hide />
                    <YAxis hide />
                    <ChartTooltip content={<ChartTooltipContent />} />
                    <Line
                      type={postLine.curve}
                      dataKey="value"
                      stroke="var(--color-value)"
                      strokeWidth={2}
                      dot={postLine.showDots ? { r: 3 } : false}
                      connectNulls
                    />
                    {post.boostedAt ? (
                      <ReferenceLine
                        x={post.boostedAt.slice(0, 10)}
                        stroke="#ef4444"
                        strokeDasharray="4 4"
                        label={{ value: 'Boost', position: 'top', fill: '#ef4444', fontSize: 10 }}
                      />
                    ) : null}
                  </LineChart>
                </ChartContainer>
                {trendDays < POST_HISTORY_TRACKED_DAYS ? (
                  <span className="mt-1 block text-xs text-muted-foreground">
                    {uiText('postHistoryProgress', {
                      tracked: trendDays,
                      days: POST_HISTORY_TRACKED_DAYS,
                    })}
                  </span>
                ) : null}
              </>
            ) : hasAccountSeries ? (
              <div className="space-y-1">
                <span className="block text-xs text-muted-foreground">
                  {uiText('postHistoryAccountStandin')}{' '}
                  {uiText('postHistoryProgress', {
                    tracked: trendDays,
                    days: POST_HISTORY_TRACKED_DAYS,
                  })}
                </span>
                <ChartContainer
                  config={{ value: { ...drilldownChartConfig.value, label: uiText('chartValue') } }}
                  className="h-24 w-full"
                >
                  <LineChart data={accountSeries}>
                    <CartesianGrid vertical={false} strokeDasharray="3 3" />
                    <XAxis dataKey="date" hide />
                    <YAxis hide />
                    <ChartTooltip content={<ChartTooltipContent />} />
                    <Line
                      type={accountLine.curve}
                      dataKey="value"
                      stroke="var(--color-value)"
                      strokeWidth={2}
                      dot={accountLine.showDots ? { r: 3 } : false}
                      connectNulls
                    />
                  </LineChart>
                </ChartContainer>
              </div>
            ) : (
              <span className="text-xs text-muted-foreground">{uiText('postHistoryEmpty')}</span>
            )}
          </div>

          <PostCommentsPanel comments={post.comments} />

          <span className="block text-xs line-clamp-8">
            {post.caption?.trim().length
              ? post.caption
              : uiText('caption_unavailable_for_this_post_51fa537')}
          </span>
        </div>
      </div>
    </motion.aside>
  );
}

function MetricCard({
  label,
  value,
  basisComparison,
  compact = false,
  active = false,
  onClick,
  ariaLabel,
  insights,
  format = 'count',
  metricKey,
  platform,
  rangePreset,
}: {
  label: string;
  value: number | undefined;
  basisComparison?: BasisComparison | null;
  compact?: boolean;
  active?: boolean;
  onClick?: () => void;
  ariaLabel?: string;
  insights?: OrganicComputedInsight[];
  format?: 'count' | 'percent';
  metricKey?: string;
  platform?: string;
  rangePreset?: string;
}) {
  const uiLocale = useLocale();
  const uiText = useTranslations('organic');
  const comparison = basisComparison?.comparison ?? null;
  const pctChange = comparison?.percentageChange;
  const direction = trendDirection(pctChange);
  // No comparison ran, so nothing is claimed. A 'FLAT' chip beside a missing
  // delta asserted a measured no-change that never happened.
  const basisLabel = uiText('comparisonBasis', { basis: basisComparison?.basis ?? 'none' });
  const interactive = Boolean(onClick);
  const hasInsights = insights && insights.length > 0;
  const pinSuggestion =
    metricKey && !compact
      ? kpiMetricToMentionSuggestion({
          key: metricKey,
          label,
          value: typeof value === 'number' ? value : null,
          previous: comparison?.previous ?? null,
          percentageChange: pctChange ?? null,
          unit: format === 'percent' ? 'percent' : 'count',
          platform: platform ?? null,
          rangePreset: rangePreset ?? null,
        })
      : null;

  const cardContent = (
    <div
      className={cn(
        'group relative rounded-lg border border-border bg-surface/95 backdrop-blur-sm shadow-sm transition-[transform,box-shadow,border-color,background-color] duration-200 motion-reduce:transition-none',
        compact ? 'min-h-[48px]' : 'min-h-[96px]',
        active ? 'border-blue-500/70 bg-blue-500/10 shadow-blue-500/10' : '',
        interactive ? 'hover:-translate-y-0.5 hover:shadow-sm' : '',
        hasInsights ? 'ring-1 ring-primary/30' : '',
      )}
    >
      {pinSuggestion ? (
        <div className="absolute right-1 top-1 z-10">
          <PinToAgentButton
            suggestions={pinSuggestion}
            iconOnly
            label={uiText('addMetricToAgent', { label: label })}
          />
        </div>
      ) : null}
      <button
        type="button"
        onClick={onClick}
        disabled={!interactive}
        aria-label={ariaLabel ?? label}
        aria-pressed={interactive ? active : undefined}
        className={cn(
          'h-full w-full rounded-[inherit] text-left',
          compact ? 'px-2.5 py-1.5' : 'flex flex-col justify-between p-3',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60 focus-visible:ring-offset-1',
          interactive ? 'cursor-pointer' : 'cursor-default',
        )}
      >
        <div className="flex items-start justify-between gap-2 w-full">
          <div className="flex items-center gap-1 pr-6">
            <span className="text-xs text-muted-foreground leading-none">{label}</span>
            {hasInsights ? (
              <span
                className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary"
                title={uiText('insights_available_6b1aca1')}
              />
            ) : null}
          </div>
          {!compact && direction !== 'unknown' ? (
            <span
              className={cn(
                'rounded px-2 py-0.5 text-xs font-medium uppercase tracking-wide',
                direction === 'up' ? 'bg-success/15 text-success' : '',
                direction === 'down' ? 'bg-destructive/15 text-destructive' : '',
                direction === 'flat' ? 'bg-muted text-muted-foreground' : '',
              )}
            >
              {direction === 'flat' ? uiText('no_change_5d69f9d') : direction}
            </span>
          ) : null}
        </div>
        <span
          className={cn(
            'block font-semibold leading-tight tabular-nums tracking-tight',
            compact ? 'text-base' : 'text-xl',
          )}
        >
          {format === 'percent'
            ? typeof value === 'number'
              ? `${formatDecimal(value, 1, uiLocale)}%`
              : NO_DATA
            : formatNumber(value, uiLocale)}
        </span>
        {compact ? (
          <span
            className={cn(
              'block text-xs leading-none font-medium',
              direction === 'unknown'
                ? 'text-muted-foreground'
                : direction === 'down'
                  ? 'text-destructive'
                  : direction === 'up'
                    ? 'text-success'
                    : 'text-muted-foreground',
            )}
          >
            {formatPercentChange(pctChange, uiLocale)}
          </span>
        ) : (
          <div className="flex items-center justify-between gap-2">
            <span
              className={cn(
                'text-xs leading-none font-medium',
                direction === 'unknown'
                  ? 'text-muted-foreground'
                  : direction === 'down'
                    ? 'text-destructive'
                    : direction === 'up'
                      ? 'text-success'
                      : 'text-muted-foreground',
              )}
            >
              {formatPercentChange(pctChange, uiLocale)}
            </span>
            <span className="text-xs text-muted-foreground leading-none">{basisLabel}</span>
          </div>
        )}
      </button>
    </div>
  );

  if (!hasInsights) return cardContent;

  return (
    <Popover>
      {/* The card is a positioning wrapper holding two real buttons — the metric
          itself and the pin-to-agent action — so it cannot be a <button> without
          nesting them. nativeButton={false} is Base UI's other sanctioned answer:
          it applies the button role and keyboard handling to the element it is
          actually given. */}
      <PopoverTrigger nativeButton={false} render={cardContent} />
      <PopoverContent
        side="bottom"
        align="start"
        className="w-[min(20rem,calc(100vw-2rem))] max-h-[min(70svh,26rem)] overflow-y-auto p-3"
      >
        <span className="mb-2 block text-sm font-medium">
          {uiText.rich('sentence_c07c27c38367', { v0: () => label })}
        </span>
        <div className="flex flex-col gap-2">
          {insights.map((insight, i) => (
            <div key={i} className="flex items-start gap-2">
              <div
                className={cn(
                  'mt-1 h-2 w-2 shrink-0 rounded-full',
                  insight.severity === 'positive'
                    ? 'bg-emerald-500'
                    : insight.severity === 'negative'
                      ? 'bg-red-500'
                      : 'bg-blue-500',
                )}
              />
              <div className="min-w-0">
                <span className="block text-xs leading-snug">{insight.text}</span>
                {insight.recommendation ? (
                  <span className="mt-0.5 block text-xs text-muted-foreground leading-snug">
                    {insight.recommendation}
                  </span>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

// Per-type analytics shown above the filtered YouTube gallery so the headline
// reflects the selected Shorts/Videos slice rather than the channel-wide KPIs.
function YoutubeTypeSummaryStrip({
  posts,
  filter,
}: {
  posts: OrganicPost[];
  filter: YoutubePostTypeFilter;
}) {
  const uiLocale = useLocale();
  const uiText = useTranslations('organic');
  const summary = summarizeYoutubeTypeMetrics(posts);
  const countLabel = filter === 'shorts' ? 'Shorts' : filter === 'videos' ? 'Videos' : 'Posts';
  const stats: Array<{ label: string; value: string }> = [
    { label: countLabel, value: `${summary.count}` },
    { label: uiText('views_69c4045'), value: formatNumber(summary.views, uiLocale) },
    { label: uiText('likes_cca0662'), value: formatNumber(summary.likes, uiLocale) },
    { label: uiText('comments_355f79f'), value: formatNumber(summary.comments, uiLocale) },
    {
      label: uiText('avg_view_4fe4aa1'),
      value: summary.avgHookRate !== undefined ? `${summary.avgHookRate.toFixed(1)}%` : NO_DATA,
    },
  ];
  return (
    <div className="border-b border-border bg-surface">
      <div className="p-3">
        <div className="flex gap-6 flex-wrap">
          {stats.map((stat) => (
            <div key={stat.label} className="min-w-0">
              <span className="block text-xs text-muted-foreground">{stat.label}</span>
              <span className="block text-base font-semibold tabular-nums">{stat.value}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// Account-level Shorts-vs-Videos performance split (data.contentTypePerformance,
// from the Analytics creatorContentType dimension).
function YoutubeContentTypeSplitCard({ performance }: { performance: ContentTypePerformance[] }) {
  const uiLocale = useLocale();
  const uiText = useTranslations('organic');
  if (performance.length === 0) return null;
  const maxViews = Math.max(1, ...performance.map((row) => row.views ?? 0));
  return (
    <div className="bg-surface">
      <div className="p-3">
        <span className="mb-2 block text-sm font-medium">{uiText('shorts_vs_videos_a5c1e8b')}</span>
        <div className="flex flex-col gap-3">
          {performance.map((row) => (
            <div key={row.contentType}>
              <div className="flex items-center justify-between mb-1">
                <span className="text-sm">{row.contentType}</span>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {uiText.rich('sentence_6c53ea763cb6', {
                    v0: () => formatNumber(row.views ?? 0, uiLocale),
                    v1: () => formatNumber(row.engagement ?? 0, uiLocale),
                  })}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-muted/40">
                <div
                  className={cn(
                    'h-full rounded-full',
                    row.contentType === 'Shorts' ? 'bg-pink-500' : 'bg-violet-500',
                  )}
                  style={{ width: `${Math.round(((row.views ?? 0) / maxViews) * 100)}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// A side the platform never reported stays undefined rather than becoming 0 —
// "0 followers" and "we don't know" are different claims, and the card used to
// make the first one on behalf of the second.
type PartialAudienceBreakdown = {
  followers: number | undefined;
  nonFollowers: number | undefined;
};

type AudienceCardProps = {
  audienceBreakdown: PartialAudienceBreakdown;
  audienceTotal: number;
  genderDemographics: Array<AudienceDemographicEntry & { fill: string }>;
  ageDemographics: AudienceDemographicEntry[];
  demographicsLoading: boolean;
  hidden: boolean;
};

// Three even columns (Followers Breakdown, Gender, Age) inside one "Audience"
// card. Gender reuses the radial's own center-label donut grammar instead of
// a cramped standalone pie; Age reuses the ranked bar-list pattern from
// YoutubeContentTypeSplitCard above instead of a squeezed recharts BarChart.
function AudienceCard({
  audienceBreakdown,
  audienceTotal,
  genderDemographics,
  ageDemographics,
  demographicsLoading,
  hidden,
}: AudienceCardProps) {
  const uiLocale = useLocale();
  const uiText = useTranslations('organic');
  const followers = audienceBreakdown.followers;
  const nonFollowers = audienceBreakdown.nonFollowers;
  const followersPct =
    audienceTotal > 0 && followers !== undefined ? (followers / audienceTotal) * 100 : undefined;
  const nonFollowersPct =
    audienceTotal > 0 && nonFollowers !== undefined
      ? (nonFollowers / audienceTotal) * 100
      : undefined;

  const genderTotal = genderDemographics.reduce((sum, entry) => sum + entry.value, 0);
  const genderLeadEntry =
    genderDemographics.length > 0
      ? [...genderDemographics].sort((a, b) => b.value - a.value)[0]
      : null;
  const genderLeadPct =
    genderLeadEntry && genderTotal > 0 ? (genderLeadEntry.value / genderTotal) * 100 : null;

  const ageTotal = ageDemographics.reduce((sum, entry) => sum + entry.value, 0);
  const peakAgeBand = ageDemographics.reduce<AudienceDemographicEntry | null>(
    (max, entry) => (!max || entry.value > max.value ? entry : max),
    null,
  );
  const ageMaxValue = Math.max(1, peakAgeBand?.value ?? 0);

  return (
    <div className={cn('rounded-lg border border-border bg-surface', hidden && '!hidden')}>
      <SectionHeader title={uiText('audience_545c023')} />
      <div className="p-3">
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3">
          <div className="flex flex-col items-center gap-3">
            <span className="self-start text-xs text-muted-foreground uppercase tracking-wide">
              {uiText('followers_breakdown_60e7d65')}
            </span>
            {audienceTotal === 0 ? (
              <div className="flex items-center justify-center h-64 w-full max-w-xs">
                <span className="text-xs text-muted-foreground">
                  {uiText('followers_breakdown_unavailable_ebd56b1')}
                </span>
              </div>
            ) : (
              <>
                <Gauge
                  orientation="arc"
                  value={followersPct ?? 0}
                  centerValue={audienceTotal}
                  defaultLabel={uiText('total_audience_1cd1574')}
                  activeFill="var(--primary)"
                  inactiveFill="var(--muted)"
                  className="h-64 w-full max-w-xs"
                />
                <MetricStrip
                  items={[
                    {
                      label: uiText('followers_a145ab3'),
                      value: `${formatNumber(followers, uiLocale)} · ${formatRate(followersPct, uiLocale)}`,
                    },
                    {
                      label: uiText('non_followers_e5b623a'),
                      value: `${formatNumber(nonFollowers, uiLocale)} · ${formatRate(nonFollowersPct, uiLocale)}`,
                    },
                  ]}
                />
              </>
            )}
          </div>

          <div className="flex flex-col items-center gap-3">
            <span className="self-start text-xs text-muted-foreground uppercase tracking-wide">
              {uiText('gender_a04630e')}
            </span>
            {demographicsLoading ? (
              <div className="flex flex-col items-center gap-2">
                <Skeleton className="h-48 w-48 rounded-full" />
                <Skeleton className="h-3 w-32 rounded" />
              </div>
            ) : genderDemographics.length === 0 ? (
              <span className="text-xs text-muted-foreground">
                {uiText('gender_breakdown_unavailable_9def8fd')}
              </span>
            ) : (
              <>
                <ChartContainer
                  config={{
                    value: { ...genderChartConfig.value, label: uiText('chartFollowers') },
                  }}
                  className="h-48 w-48"
                >
                  <PieChart>
                    <ChartTooltip content={<ChartTooltipContent hideLabel />} />
                    <Pie
                      data={genderDemographics}
                      dataKey="value"
                      nameKey="label"
                      innerRadius={44}
                      outerRadius={74}
                      strokeWidth={2}
                    >
                      {genderDemographics.map((entry) => (
                        <Cell key={entry.key} fill={entry.fill} />
                      ))}
                      <Label
                        content={({ viewBox }) => {
                          if (!viewBox || !('cx' in viewBox) || !('cy' in viewBox)) {
                            return null;
                          }

                          return (
                            <text x={viewBox.cx} y={viewBox.cy} textAnchor="middle">
                              <tspan
                                x={viewBox.cx}
                                y={(viewBox.cy ?? 0) - 8}
                                className="fill-foreground text-lg font-semibold"
                              >
                                {genderLeadPct !== null
                                  ? formatRate(genderLeadPct, uiLocale)
                                  : NO_DATA}
                              </tspan>
                              <tspan
                                x={viewBox.cx}
                                y={(viewBox.cy ?? 0) + 12}
                                className="fill-muted-foreground text-2xs uppercase tracking-wide"
                              >
                                {genderLeadEntry?.label ?? uiText('gender_a04630e')}
                              </tspan>
                            </text>
                          );
                        }}
                      />
                    </Pie>
                  </PieChart>
                </ChartContainer>
                <div className="flex flex-col gap-1.5 w-full max-w-xs">
                  {genderDemographics.map((entry) => (
                    <div key={entry.key} className="flex justify-between items-center">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: entry.fill }}
                        />
                        <span className="truncate text-xs text-muted-foreground">
                          {entry.label}
                        </span>
                      </div>
                      <span className="text-xs font-medium font-mono">
                        {formatNumber(entry.value, uiLocale)}
                      </span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>

          <div className="min-w-0 sm:col-span-2 xl:col-span-1">
            <div className="flex justify-between items-baseline mb-2">
              <span className="text-xs text-muted-foreground uppercase tracking-wide">
                {uiText('age_39b7370')}
              </span>
              {peakAgeBand && ageTotal > 0 ? (
                <span className="text-xs text-muted-foreground">
                  {uiText.rich('audiencePeak', {
                    label: peakAgeBand.label,
                    share: formatRate((peakAgeBand.value / ageTotal) * 100, uiLocale),
                    band: (chunks) => <span className="font-medium text-foreground">{chunks}</span>,
                  })}
                </span>
              ) : null}
            </div>
            {demographicsLoading ? (
              <div className="flex flex-col gap-3">
                {[70, 45, 85, 30, 55, 25].map((width, index) => (
                  <div key={index} className="space-y-1">
                    <Skeleton className="h-3 w-10 rounded" />
                    <div className="h-2 w-full overflow-hidden rounded-full bg-muted/40">
                      <Skeleton className="h-full rounded-full" style={{ width: `${width}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            ) : ageDemographics.length === 0 ? (
              <span className="text-xs text-muted-foreground">
                {uiText('age_breakdown_unavailable_6ba8520')}
              </span>
            ) : (
              <div className="flex flex-col gap-3 pr-1">
                {ageDemographics.map((entry) => (
                  <div key={entry.key}>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-sm">{entry.label}</span>
                      <span className="text-xs text-muted-foreground font-mono tabular-nums">
                        {formatNumber(entry.value, uiLocale)}
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-muted/40">
                      <div
                        className={cn(
                          'h-full rounded-full',
                          entry.key === peakAgeBand?.key ? 'bg-primary' : 'bg-primary/70',
                        )}
                        style={{ width: `${Math.round((entry.value / ageMaxValue) * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function Dashboard({
  data,
  viewMode,
  postDetailsById,
  loadingPostId,
  onRequestPostDetail,
  onRecoverPostMedia,
  hasMorePosts,
  loadingMorePosts,
  onLoadMorePosts,
  nextPostWindowRange,
  loadMorePostsError,
  demographicsLoading = false,
  brandId,
  integrationAccountId,
  platform,
  rangePreset,
  youtubePostType,
  scrollRootRef,
  linkedPostId,
}: {
  data: OrganicMetricsResponse;
  viewMode: MetricsViewMode;
  postDetailsById?: Record<string, OrganicPost>;
  loadingPostId?: string | null;
  onRequestPostDetail?: (postId: string) => void;
  onRecoverPostMedia?: (postId: string) => void;
  hasMorePosts?: boolean;
  loadingMorePosts?: boolean;
  onLoadMorePosts?: () => void;
  nextPostWindowRange?: { from: string; to: string } | null;
  loadMorePostsError?: string | null;
  demographicsLoading?: boolean;
  brandId: string;
  integrationAccountId: string;
  platform: MetricsPlatform;
  rangePreset: OrganicDateRangePreset;
  youtubePostType: YoutubePostTypeFilter;
  // The tab's one scroll container. Cards below never open a scroller of their
  // own, so infinite-scroll observation has to key off this shared root.
  scrollRootRef: React.RefObject<HTMLDivElement | null>;
  linkedPostId?: string | null;
}) {
  const uiLocale = useLocale();
  const uiText = useTranslations('organic');
  const [selectedPostId, setSelectedPostId] = React.useState<string | null>(null);
  const [showAllKpis, setShowAllKpis] = React.useState(false);
  const [selectedAccountMetric, setSelectedAccountMetric] =
    React.useState<keyof OrganicMetrics>('reach');
  const [selectedPostMetric, setSelectedPostMetric] = React.useState<PostMetricKey>('views');
  const [drilldownWindow, setDrilldownWindow] = React.useState<DrilldownWindow>('7d');
  const [postSortKey, setPostSortKey] = React.useState<PostSortKey>('recent');
  const [postLane, setPostLane] = React.useState<'posts' | 'trials'>('posts');
  const [showPostFlags, setShowPostFlags] = React.useState(true);
  // Hover quick-look is suppressed for the selected post: the side snapshot panel
  // is the same numbers in a persistent surface, and having both open at once is
  // what made them collide over the scrolled-to card.
  const [hoveredPostId, setHoveredPostId] = React.useState<string | null>(null);

  // Fetch organic insights (KPI tooltips) + the assembled AI-Awareness report.
  const {
    insights: organicInsights,
    awareness: awarenessReport,
    bestTimes,
    isLoading: isAwarenessLoading,
    refresh: refreshAwareness,
  } = useOrganicInsights({
    brandId,
    integrationAccountId,
    platform,
    rangePreset,
    enabled: viewMode === 'account',
  });

  // Build per-KPI insight lookup
  const insightsByKpi = React.useMemo(() => {
    const map = new Map<keyof OrganicMetrics, OrganicComputedInsight[]>();
    for (const insight of organicInsights) {
      const kpiKeys = insight.metric ? INSIGHT_KPI_MAP[insight.metric] : undefined;
      if (!kpiKeys) continue;
      for (const kpi of kpiKeys) {
        const arr = map.get(kpi) ?? [];
        arr.push(insight);
        map.set(kpi, arr);
      }
    }
    return map;
  }, [organicInsights]);

  const metrics = data.metrics;
  const profileVisits24h = resolveProfileVisits(metrics);
  const audienceBreakdown: PartialAudienceBreakdown = data.audienceBreakdown ?? {
    followers: metrics.followerReach,
    nonFollowers: metrics.nonFollowerReach,
  };

  React.useEffect(() => {
    if (!data.posts || data.posts.length === 0) {
      setSelectedPostId(null);
      return;
    }
    if (selectedPostId && !data.posts.some((post) => post.id === selectedPostId)) {
      setSelectedPostId(null);
    }
  }, [data.posts, selectedPostId]);

  React.useEffect(() => {
    if (viewMode !== 'posts' || !linkedPostId) return;
    if (data.posts?.some((post) => post.id === linkedPostId)) {
      setSelectedPostId(linkedPostId);
    } else if (hasMorePosts && !loadingMorePosts && !loadMorePostsError) {
      onLoadMorePosts?.();
    }
  }, [
    viewMode,
    linkedPostId,
    data.posts,
    hasMorePosts,
    loadingMorePosts,
    loadMorePostsError,
    onLoadMorePosts,
  ]);

  const selectedPostBase = (data.posts ?? []).find((post) => post.id === selectedPostId) ?? null;
  const selectedPostDetail =
    (selectedPostId ? postDetailsById?.[selectedPostId] : undefined) ?? null;
  const selectedPost: OrganicPost | null =
    selectedPostDetail && selectedPostBase
      ? mergePostWithFreshMedia(selectedPostBase, selectedPostDetail)
      : (selectedPostDetail ?? selectedPostBase);
  const postCardRefs = React.useRef<Record<string, HTMLDivElement | null>>({});
  const postsLoadSentinelRef = React.useRef<HTMLDivElement | null>(null);
  // A KPI is drillable only once its per-day series carries enough real points.
  // Series the backend can't (yet) supply — retention before reels accrue, TikTok
  // deltas before snapshots accumulate, metrics with no daily API source — leave
  // the card as a static headline tile instead of offering an empty chart.
  const graphableAccountMetrics = React.useMemo(() => {
    const set = new Set<keyof OrganicMetrics>();
    for (const metric of getKpiConfig(platform, uiText)) {
      if (isTrendKeyGraphable(data.trends, ACCOUNT_TREND_MAP[metric.key])) {
        set.add(metric.key);
      }
    }
    return set;
  }, [data.trends, platform, uiText]);

  // Keep the drilldown pointed at a metric that actually graphs: if the active
  // selection isn't in this platform's KPI set or isn't graphable yet, fall back
  // to the first graphable KPI (leaves the empty-state text only when none are).
  React.useEffect(() => {
    const config = getKpiConfig(platform, uiText);
    const stillValid =
      config.some((metric) => metric.key === selectedAccountMetric) &&
      graphableAccountMetrics.has(selectedAccountMetric);
    if (stillValid) return;
    const firstGraphable = config.find((metric) => graphableAccountMetrics.has(metric.key));
    if (firstGraphable) setSelectedAccountMetric(firstGraphable.key);
  }, [platform, graphableAccountMetrics, selectedAccountMetric, uiText]);

  const accountSeries = buildAccountMetricSeries({
    data,
    metricKey: selectedAccountMetric,
    window: drilldownWindow,
  });
  // YouTube gallery is filterable by Shorts vs Videos; other platforms show all.
  // Activity markers use the same filtered set so the chart and gallery agree.
  const visiblePosts = React.useMemo(() => {
    const posts = data.posts ?? [];
    return platform === 'youtube' ? filterPostsByYoutubeType(posts, youtubePostType) : posts;
  }, [data.posts, platform, youtubePostType]);
  // Trial reels reached non-followers only: they get their own lane, never the ordinary sorts.
  const { ordinary: ordinaryPosts, trials: trialPosts } = React.useMemo(
    () => splitTrialPosts(visiblePosts),
    [visiblePosts],
  );
  const postLaneShown = trialPosts.length > 0 ? postLane : 'posts';
  const galleryPosts =
    postLaneShown === 'trials' ? trialPosts : sortPosts(ordinaryPosts, postSortKey);
  // The feed ends where the account's history does, so its end line counts from the oldest post.
  const oldestPostMs = Math.min(
    ...visiblePosts.map((post) => Date.parse(post.timestamp ?? '')).filter(Number.isFinite),
  );
  const postHistoryDays = Number.isFinite(oldestPostMs)
    ? Math.max(1, Math.ceil((Date.now() - oldestPostMs) / 86_400_000))
    : POST_GALLERY_MAX_DAYS;
  // Post-activity markers for the account drilldown chart — every platform that
  // returns posts with publish timestamps. Filtered to days present on the chart axis.
  const accountActivityDays = showPostFlags
    ? buildPostActivityDays(
        data.trends,
        visiblePosts,
        new Set(accountSeries.map((point) => point.date)),
      )
    : [];
  const postSeries = buildPostMetricSeries({
    post: selectedPost,
    metricKey: selectedPostMetric,
  });
  const selectedAccountMetricLabel =
    getKpiConfig(platform, uiText).find((metric) => metric.key === selectedAccountMetric)?.label ??
    String(selectedAccountMetric);
  const isAccountView = viewMode === 'account';
  const isPostsView = viewMode === 'posts';
  const accountLineShape = trendLineShape(countNumericSeriesPoints(accountSeries));
  const accountAxisWindow = windowEndingOn(
    data.range.until,
    DRILLDOWN_WINDOW_DAYS[drilldownWindow],
  );
  const accountAxisLabelRange = {
    from: accountAxisWindow.since,
    to: accountAxisWindow.until,
  };
  // The platforms report with a lag, so the newest axis day is routinely empty.
  // Stating the last day that reported keeps that from reading as a broken filter.
  const dataCurrentThrough = latestNumericDate(accountSeries);

  // Sums only the sides that were actually reported, so a single missing side
  // does not silently halve the total.
  const audienceTotal = Math.max(
    0,
    (audienceBreakdown.followers ?? 0) + (audienceBreakdown.nonFollowers ?? 0),
  );
  const genderDemographics = (data.audienceDemographics?.gender ?? []).map((entry) => ({
    ...entry,
    fill: demographicColor(entry.label),
  }));
  const ageDemographics = data.audienceDemographics?.age ?? [];
  const countryDemographics = data.audienceDemographics?.country ?? [];
  const cityDemographics = data.audienceDemographics?.city ?? [];
  const demographicTimeframe = data.audienceDemographics?.timeframe;
  React.useEffect(() => {
    if (viewMode !== 'posts') return;
    if (!selectedPostId) return;
    onRequestPostDetail?.(selectedPostId);
  }, [onRequestPostDetail, selectedPostId, viewMode]);

  React.useEffect(() => {
    if (viewMode !== 'posts') return;
    if (!selectedPostId) return;
    const card = postCardRefs.current[selectedPostId];
    if (!card) return;
    // 'nearest' scrolls only as far as needed. Centring yanked the card under the
    // panel that had just opened beside it.
    card.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
  }, [selectedPostId, viewMode]);

  // Auto-load stands down while a failure is on screen: the sentinel is still in
  // view after a failed fetch, so re-arming unconditionally would retry in a tight
  // loop. Clearing the error (via Retry) re-runs this effect and re-observes.
  React.useEffect(() => {
    if (!isPostsView || !hasMorePosts || loadingMorePosts || loadMorePostsError) return;
    if (!onLoadMorePosts) return;
    const root = scrollRootRef.current;
    const target = postsLoadSentinelRef.current;
    if (!root || !target) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const [entry] = entries;
        if (entry?.isIntersecting) {
          onLoadMorePosts();
        }
      },
      {
        root,
        rootMargin: '220px 0px 220px 0px',
        threshold: 0.01,
      },
    );

    observer.observe(target);
    return () => observer.disconnect();
  }, [
    hasMorePosts,
    isPostsView,
    loadMorePostsError,
    loadingMorePosts,
    onLoadMorePosts,
    scrollRootRef,
  ]);

  return (
    <div className="flex min-h-0 flex-col divide-y divide-border pb-6">
      {isAccountView && data.accountProfile ? (
        <OrganicAccountProfileHeader
          profile={data.accountProfile}
          platformLabel={organicPlatformLabel(platform)}
        />
      ) : null}
      {isAccountView && rangePreset === 'today' ? (
        <span className="mb-1 block text-xs text-muted-foreground">
          {uiText('today_so_far_deltas_compare_today_partial_aga_e36a3e8')}
        </span>
      ) : null}
      {isAccountView ? (
        <div className="px-3 pt-3">
          <motion.div
            key={`kpi-${data.range.since}-${data.range.until}`}
            initial="hidden"
            animate="visible"
            variants={{ hidden: {}, visible: { transition: { staggerChildren: 0.05 } } }}
            className="grid grid-cols-1 gap-2 sm:grid-cols-3"
          >
            {getKpiConfig(platform, uiText)
              .slice(0, showAllKpis ? undefined : 3)
              .map((metric) => (
                <motion.div
                  key={String(metric.key)}
                  variants={{
                    hidden: { opacity: 0, y: 8 },
                    visible: {
                      opacity: 1,
                      y: 0,
                      transition: { duration: 0.28, ease: [0.2, 0.8, 0.2, 1] },
                    },
                  }}
                >
                  <MetricCard
                    label={metric.label}
                    value={
                      metric.key === 'profileVisits24h' ? profileVisits24h : metrics[metric.key]
                    }
                    format={metric.format}
                    basisComparison={metricComparisonFor(data, metric.key)}
                    active={selectedAccountMetric === metric.key}
                    ariaLabel={uiText('accountMetricAria', { metric: metric.label })}
                    metricKey={String(metric.key)}
                    platform={platform}
                    rangePreset={rangePreset}
                    onClick={
                      graphableAccountMetrics.has(metric.key)
                        ? () => {
                            setSelectedAccountMetric(metric.key);
                          }
                        : undefined
                    }
                    insights={insightsByKpi.get(metric.key)}
                  />
                </motion.div>
              ))}
          </motion.div>
          {getKpiConfig(platform, uiText).length > 3 ? (
            <Button
              variant="ghost"
              size="sm"
              className="mt-2"
              aria-expanded={showAllKpis}
              onClick={() => setShowAllKpis((value) => !value)}
            >
              {showAllKpis
                ? uiText('show_key_metrics_30af84c')
                : uiText('showAllMetrics', { count: getKpiConfig(platform, uiText).length })}
            </Button>
          ) : null}
        </div>
      ) : null}

      {isAccountView && bestTimes ? <BestTimeTiles bestTimes={bestTimes} /> : null}

      {isAccountView ? (
        <div className="bg-surface">
          <SectionHeader
            title={uiText('metric_drilldown_f980266')}
            meta={
              <span className="text-xs text-muted-foreground">
                {uiText.rich('sentence_3f3109146178', {
                  v0: () => selectedAccountMetricLabel,
                  v1: () => formatDateRangeLabel(accountAxisLabelRange, uiLocale),
                })}
              </span>
            }
            action={
              <div className="flex items-center gap-2">
                <span className="hidden text-2xs uppercase tracking-wide text-muted-foreground sm:inline">
                  {uiText('chart_window_1133c16')}
                </span>
                {visiblePosts.length > 0 ? (
                  <label
                    htmlFor="organic-account-post-flags"
                    className="flex cursor-pointer select-none items-center gap-1 text-xs text-muted-foreground"
                  >
                    <Flag size={12} className="text-primary" />
                    <span className="hidden sm:inline">{uiText('posts_a80811c')}</span>
                    <Switch
                      id="organic-account-post-flags"
                      checked={showPostFlags}
                      onCheckedChange={setShowPostFlags}
                      aria-label={uiText('toggle_post_activity_markers_fd2274b')}
                    />
                  </label>
                ) : null}
                <div className="inline-flex rounded-md border border-border bg-muted/20 p-0.5">
                  <button
                    type="button"
                    className={cn(
                      'h-7 rounded px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60',
                      drilldownWindow === '7d'
                        ? 'bg-accent/20 text-foreground'
                        : 'text-muted-foreground',
                    )}
                    onClick={() => setDrilldownWindow('7d')}
                    aria-label={uiText('show_seven_day_window_c6d6c95')}
                    aria-pressed={drilldownWindow === '7d'}
                  >
                    {uiText('7d_a7c7426')}
                  </button>
                  <button
                    type="button"
                    className={cn(
                      'h-7 rounded px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60',
                      drilldownWindow === '30d'
                        ? 'bg-accent/20 text-foreground'
                        : 'text-muted-foreground',
                    )}
                    onClick={() => setDrilldownWindow('30d')}
                    aria-label={uiText('show_thirty_day_window_1607958')}
                    aria-pressed={drilldownWindow === '30d'}
                  >
                    {uiText('30d_e3ba17e')}
                  </button>
                </div>
              </div>
            }
          />
          <div className="p-3">
            {dataCurrentThrough === undefined ? (
              <span className="text-sm text-muted-foreground">
                {uiText('no_metric_history_is_available_for_this_metri_d76518d')}
              </span>
            ) : (
              <>
                <span className="mb-2 block text-xs text-muted-foreground">
                  {uiText.rich('sentence_dec1996ec5ca', {
                    v0: () =>
                      drilldownWindow === '30d'
                        ? uiText('30_day_7a9c1c9')
                        : uiText('7_day_ee8a068'),
                    v1: () => formatShortDate(dataCurrentThrough, uiLocale),
                  })}
                </span>
                <ChartContainer
                  config={{ value: { ...drilldownChartConfig.value, label: uiText('chartValue') } }}
                  className="h-[min(42vh,24rem)] min-h-64 w-full"
                >
                  <LineChart data={accountSeries}>
                    <CartesianGrid vertical={false} strokeDasharray="3 3" />
                    <XAxis
                      dataKey="date"
                      tickFormatter={(value) => formatShortDate(value, uiLocale)}
                      minTickGap={20}
                    />
                    <YAxis />
                    <ChartTooltip content={<ChartTooltipContent />} />
                    <Line
                      type={accountLineShape.curve}
                      dataKey="value"
                      stroke="var(--color-value)"
                      strokeWidth={2}
                      dot={accountLineShape.showDots ? { r: 3.5 } : false}
                      connectNulls
                    />
                    {(data.boostedEvents ?? []).map((event) => (
                      <ReferenceLine
                        key={event.id}
                        x={event.date}
                        stroke="#ef4444"
                        strokeDasharray="4 4"
                        label={{ value: 'Boost', position: 'top', fill: '#ef4444', fontSize: 10 }}
                      />
                    ))}
                    {renderPostActivityReferenceLines(accountActivityDays)}
                  </LineChart>
                </ChartContainer>
              </>
            )}
          </div>
        </div>
      ) : null}

      {isAccountView ? (
        <AudienceCard
          audienceBreakdown={audienceBreakdown}
          audienceTotal={audienceTotal}
          genderDemographics={genderDemographics}
          ageDemographics={ageDemographics}
          demographicsLoading={demographicsLoading}
          hidden={platform === 'tiktok' || platform === 'youtube'}
        />
      ) : null}

      {isAccountView && platform === 'youtube' && (data.contentTypePerformance?.length ?? 0) > 0 ? (
        <YoutubeContentTypeSplitCard performance={data.contentTypePerformance ?? []} />
      ) : null}

      {isAccountView ? (
        <OrganicAwarenessReportView
          report={awarenessReport}
          isRefreshing={isAwarenessLoading}
          onRefresh={refreshAwareness}
          brandId={brandId}
          integrationAccountId={integrationAccountId}
          platform={platform}
          posts={data.posts ?? []}
        />
      ) : null}

      {isAccountView ? <CreativeStrategyCard brandId={brandId} /> : null}

      {isAccountView && platform === 'instagram' ? (
        <OrganicWinnersSection brandId={brandId} />
      ) : null}

      {isAccountView && platform !== 'tiktok' ? (
        <OrganicAudienceLocationMapCard
          countryEntries={countryDemographics}
          cityEntries={cityDemographics}
          timeframe={demographicTimeframe}
        />
      ) : null}

      {isPostsView ? (
        <>
          {linkedPostId && !data.posts?.some((post) => post.id === linkedPostId) ? (
            <Alert className="m-3 w-auto">
              <AlertDescription>
                {hasMorePosts || loadingMorePosts
                  ? uiText('finding_the_published_post_in_account_history_5352b60')
                  : loadMorePostsError
                    ? uiText('post_performance_is_unavailable_because_older_b7939c8')
                    : uiText('post_performance_is_unavailable_for_this_post_7569492')}
              </AlertDescription>
            </Alert>
          ) : null}
          {platform === 'youtube' ? (
            <YoutubeTypeSummaryStrip posts={visiblePosts} filter={youtubePostType} />
          ) : null}
          <div className="bg-surface">
            <div className="p-3">
              {visiblePosts.length === 0 ? (
                <>
                  <span className="text-sm text-muted-foreground">
                    {platform === 'youtube' && youtubePostType !== 'all'
                      ? uiText('youtubeNoFormatPosts', { format: youtubePostType })
                      : uiText('no_posts_were_found_for_this_account_in_the_s_fbab16d')}
                  </span>
                  {/* An empty first week must still reach older history. */}
                  <div ref={postsLoadSentinelRef} className="h-2 w-full" aria-hidden />
                </>
              ) : (
                <div className="mx-auto w-full">
                  <motion.div
                    layout
                    transition={{ duration: 0.28, ease: [0.2, 0.8, 0.2, 1] }}
                    className={cn(
                      'grid grid-cols-1 gap-4 lg:items-start',
                      selectedPost ? 'lg:grid-cols-[minmax(0,1fr)_320px]' : 'lg:grid-cols-1',
                    )}
                  >
                    <motion.div layout className="min-w-0">
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-1">
                        <div className="flex flex-wrap items-center gap-2">
                          {trialPosts.length > 0 ? (
                            <Tabs
                              value={postLaneShown}
                              onValueChange={(value) => setPostLane(value as 'posts' | 'trials')}
                              className="w-auto gap-0"
                            >
                              <TabsList className="inline-flex h-8 w-auto rounded-lg border border-border bg-muted/20 p-0.5">
                                <TabsTrigger value="posts" className="px-3 text-xs">
                                  {uiText('posts_a80811c')}
                                </TabsTrigger>
                                <TabsTrigger value="trials" className="px-3 text-xs">
                                  {uiText.rich('sentence_eb84cd0ed580', {
                                    v0: () => trialPosts.length,
                                  })}
                                </TabsTrigger>
                              </TabsList>
                            </Tabs>
                          ) : null}
                          <span className="text-xs text-muted-foreground text-pretty">
                            {postLaneShown === 'trials'
                              ? uiText('trial_reels_reached_non_followers_only_so_the_04d5724')
                              : ordinaryPosts.length === 0
                                ? uiText('every_post_in_this_window_went_out_as_a_trial_c5326f7')
                                : uiText('posts_load_newest_first_and_go_deeper_as_you__234de83')}
                          </span>
                        </div>
                        {postLaneShown === 'posts' ? (
                          <div className="flex items-center gap-2">
                            <span className="text-xs text-muted-foreground">
                              {uiText('sort_bec6903')}
                            </span>
                            <Select
                              value={postSortKey}
                              onValueChange={(v) => setPostSortKey(v as PostSortKey)}
                            >
                              <SelectTrigger size="sm">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="recent">{uiText('recent_690dbe9')}</SelectItem>
                                <SelectItem value="hookRate">
                                  {uiText('hook_rate_ab16c04')}
                                </SelectItem>
                                <SelectItem value="views">{uiText('views_69c4045')}</SelectItem>
                                <SelectItem value="reach">{uiText('reach_2068b81')}</SelectItem>
                                <SelectItem value="engagement">
                                  {uiText('engagement_ea68771')}
                                </SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                        ) : null}
                      </div>
                      <div className="mx-auto w-full px-1">
                        <div
                          className={cn(
                            'mx-auto grid gap-3 sm:gap-4',
                            '[grid-template-columns:repeat(auto-fit,minmax(200px,1fr))]',
                          )}
                        >
                          {galleryPosts.map((post) => {
                            // Quick-look uses the store-hydrated detail (richer
                            // metrics + breakdowns) so it fills in after a fetch.
                            // Detail media fields are also preferred because they
                            // carry newly signed URLs after stale-media recovery.
                            const detailed = postDetailsById?.[post.id] ?? post;
                            const displayPost =
                              detailed === post ? post : mergePostWithFreshMedia(post, detailed);
                            return (
                              <motion.div
                                layout
                                key={post.id}
                                ref={(node) => {
                                  postCardRefs.current[post.id] = node;
                                }}
                                className="min-w-0"
                              >
                                <HoverCard
                                  // Hover is the *preview* path only. Once the post
                                  // is selected the side snapshot panel owns the
                                  // deep dive, so the floating quick-look closes
                                  // instead of overlapping it. The quick-look still
                                  // earns its place on hover: it carries the
                                  // media-type-adaptive metric set and per-metric
                                  // definitions that the panel's strip does not.
                                  open={hoveredPostId === post.id && selectedPostId !== post.id}
                                  openDelay={150}
                                  closeDelay={120}
                                  onOpenChange={(open) => {
                                    setHoveredPostId(open ? post.id : null);
                                    // Hovering pre-fetches the post's full detail
                                    // (fetch-on-view); the request is de-duped upstream.
                                    if (open) onRequestPostDetail?.(post.id);
                                  }}
                                >
                                  <HoverCardTrigger
                                    render={
                                      <div className="w-full">
                                        <PostGalleryCard
                                          post={displayPost}
                                          selected={selectedPostId === post.id}
                                          loading={loadingPostId === post.id}
                                          onSelect={() => {
                                            setSelectedPostId(post.id);
                                          }}
                                          onRecoverMedia={onRecoverPostMedia}
                                          platform={platform}
                                        />
                                      </div>
                                    }
                                  />
                                  <HoverCardContent
                                    side="right"
                                    align="start"
                                    className="w-[340px] p-3"
                                  >
                                    <PostQuickLook
                                      post={detailed}
                                      accountSeries={accountSeries}
                                      loading={loadingPostId === post.id}
                                    />
                                  </HoverCardContent>
                                </HoverCard>
                              </motion.div>
                            );
                          })}
                        </div>
                        <div ref={postsLoadSentinelRef} className="h-2 w-full" aria-hidden />
                        <div className="flex items-center justify-center py-4">
                          {loadMorePostsError ? (
                            <div className="flex flex-col items-center gap-2">
                              <span className="text-xs text-destructive text-pretty">
                                {loadMorePostsError}
                              </span>
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-7 px-2 text-xs"
                                onClick={() => onLoadMorePosts?.()}
                              >
                                <RotateCw className="mr-1.5" aria-hidden />
                                {uiText('retry_942087c')}
                              </Button>
                            </div>
                          ) : loadingMorePosts ? (
                            <span className="text-xs text-muted-foreground">
                              {uiText.rich('sentence_6e6d0980b0f8', {
                                v0: () => formatDateRangeLabel(nextPostWindowRange, uiLocale),
                              })}
                            </span>
                          ) : hasMorePosts ? (
                            <span className="text-xs text-muted-foreground">
                              {uiText.rich('sentence_7268277ed9ca', {
                                v0: () => formatDateRangeLabel(nextPostWindowRange, uiLocale),
                              })}
                            </span>
                          ) : (
                            <span className="text-xs text-muted-foreground">
                              {uiText.rich('sentence_e1e8263ef183', {
                                count: postHistoryDays,
                              })}
                            </span>
                          )}
                        </div>
                      </div>
                    </motion.div>

                    <AnimatePresence initial={false}>
                      {selectedPost ? (
                        <PostSnapshotPanel
                          post={selectedPost}
                          selectedMetric={selectedPostMetric}
                          onMetricSelect={setSelectedPostMetric}
                          series={postSeries}
                          accountSeries={accountSeries}
                          loading={loadingPostId === selectedPost.id}
                          onRecoverMedia={onRecoverPostMedia}
                          platform={platform}
                        />
                      ) : null}
                    </AnimatePresence>
                  </motion.div>
                </div>
              )}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}

// Sync status is header metadata: a miss (network, a 4xx, a shape the contract does not know)
// answers null and the dashboard renders exactly as it would without it.
async function fetchOrganicSyncStatus(
  request: OrganicSyncStatusRequest,
  signal: AbortSignal,
): Promise<OrganicSyncStatusResponse | null> {
  const response = await fetch('/api/organic-analytics/sync', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
    signal,
  });
  if (!response.ok) return null;
  const parsed = organicSyncStatusResponseSchema.safeParse(await response.json());
  return parsed.success ? parsed.data : null;
}

const RECONNECT_SYNC_FAILURES: ReadonlySet<OrganicSyncFailure['status']> = new Set([
  'reconnect_needed',
  'permission_missing',
]);

// The settings section the integration error banner already sends people to for a reconnect.
const RECONNECT_HREF = '/settings?section=integrations';

function syncFailureLabel(
  status: OrganicSyncFailure['status'],
  platformLabel: string,
  translate: ReturnType<typeof useTranslations<'dashboard'>>,
): string {
  if (RECONNECT_SYNC_FAILURES.has(status)) {
    return translate('m_341555e709', { platform: platformLabel });
  }
  if (status === 'rate_limited') return translate('m_5409f764f2', { platform: platformLabel });
  return translate('m_e292107172', { platform: platformLabel });
}

function OrganicSyncFailurePill({
  failure,
  platformLabel,
}: {
  failure: OrganicSyncFailure;
  platformLabel: string;
}) {
  const dashboardText = useTranslations('dashboard');
  const locale = useLocale();
  const needsReconnect = RECONNECT_SYNC_FAILURES.has(failure.status);
  const label = syncFailureLabel(failure.status, platformLabel, dashboardText);
  const detail = [
    failure.message,
    dashboardText('m_596fc74f1c', {
      time: formatRelativeTime(failure.occurredAt, Date.now(), locale),
    }),
  ]
    .filter((line): line is string => Boolean(line))
    .join(' · ');

  return (
    <Pill
      variant={needsReconnect ? 'destructive' : 'warning'}
      title={detail}
      data-testid="organic-sync-failure"
    >
      <PillIndicator variant={needsReconnect ? 'error' : 'warning'} />
      <span>{label}</span>
      <span className="sr-only">{detail}</span>
      {needsReconnect ? (
        <a href={RECONNECT_HREF} className="font-semibold underline underline-offset-2">
          {dashboardText('reconnect_bf8a9ea')}
        </a>
      ) : null}
    </Pill>
  );
}

export function OrganicMetricsDashboard({
  brandId,
  accountsByPlatform,
  initialPlatform = 'instagram',
  brandInsights = null,
}: Props) {
  const formatUiError = useUiErrorMessage();
  const uiText = useTranslations('organic');
  const dashboardText = useTranslations('dashboard');
  const uiLocale = useLocale();
  const searchParams = useSearchParams();
  const linkedPlatform =
    searchParams.get('tab') === 'metrics' ? searchParams.get('platform') : null;
  const linkedAccountId = searchParams.get('accountId');
  const linkedPostId = searchParams.get('postId');
  const [isPending, startTransition] = React.useTransition();
  const [platform, setPlatform] = React.useState<MetricsPlatform>(initialPlatform);
  const [viewMode, setViewMode] = React.useState<MetricsViewMode>('account');
  const [youtubePostType, setYoutubePostType] = React.useState<YoutubePostTypeFilter>('all');
  const [rangePreset, setRangePreset] =
    React.useState<OrganicDateRangePreset>(DEFAULT_RANGE_PRESET);
  const [reloadTick, setReloadTick] = React.useState(0);
  const [exportingReportFormat, setExportingReportFormat] = React.useState<'csv' | 'html' | null>(
    null,
  );
  const [reportEmailOpen, setReportEmailOpen] = React.useState(false);
  const [reportError, setReportError] = React.useState<string | null>(null);
  const manualRefreshRef = React.useRef(false);
  // The metrics tab scrolls on exactly one axis, in exactly one element: this
  // body. Cards inside it grow to their content instead of nesting scrollers, so
  // a wheel anywhere over the tab moves the same surface.
  const metricsScrollRef = React.useRef<HTMLDivElement | null>(null);
  const setSelection = useAccountSelectionStore((s) => s.setSelection);
  React.useEffect(() => {
    if (!linkedPlatform || !linkedAccountId || !linkedPostId) return;
    if (!isMetricsPlatform(linkedPlatform)) return;
    const nextPlatform = linkedPlatform;
    if (
      !accountsByPlatform[nextPlatform].some(
        (account) => account.integrationAccountId === linkedAccountId,
      )
    )
      return;
    setPlatform(nextPlatform);
    setSelectedAccountByPlatform((current) => ({ ...current, [nextPlatform]: linkedAccountId }));
    setSelection(brandId, nextPlatform, linkedAccountId);
    setViewMode('posts');
    setYoutubePostType('all');
  }, [accountsByPlatform, brandId, linkedPlatform, linkedAccountId, linkedPostId, setSelection]);
  const [postGalleryPosts, setPostGalleryPosts] = React.useState<OrganicPost[]>([]);
  // Posts fetched in parallel for the account view so the drilldown chart can
  // demarcate when posts were published; the account scope itself omits posts.
  const [accountPosts, setAccountPosts] = React.useState<OrganicPost[]>([]);
  // The next page of the feed, or null once the account's history is exhausted.
  const [postPageCursor, setPostPageCursor] = React.useState<PostPageCursor | null>(null);
  const hasMorePostWindows = postPageCursor !== null;
  const [loadingMorePostWindows, setLoadingMorePostWindows] = React.useState(false);
  const [postWindowError, setPostWindowError] = React.useState<string | null>(null);
  // Cancels the in-flight deep-window fetch on unmount and on account/view switch,
  // so a slow window can never resolve into a tree that has moved on.
  const postWindowAbortRef = React.useRef<AbortController | null>(null);
  // Compare mode owns its own multi-account selection; the export action needs to
  // see it to work outside the single-account views.
  const [compareSelection, setCompareSelection] = React.useState<CompareExportSelection>([]);
  const [selectedAccountByPlatform, setSelectedAccountByPlatform] = React.useState<
    Record<MetricsPlatform, string | null>
  >(() => {
    const store = useAccountSelectionStore.getState();
    const resolve = (platform: MetricsPlatform) => {
      const accounts = accountsByPlatform[platform];
      const stored = store.getSelection(brandId, platform);
      const isValid = stored !== null && accounts.some((a) => a.integrationAccountId === stored);
      return isValid ? stored : (accounts[0]?.integrationAccountId ?? null);
    };
    return Object.fromEntries(METRICS_PLATFORMS.map((p) => [p, resolve(p)])) as Record<
      MetricsPlatform,
      string | null
    >;
  });
  const [state, setState] = React.useState<LoadState>({ status: 'idle' });
  const [kpisState, setKpisState] = React.useState<SectionState<OrganicMetricsResponse>>({
    status: 'idle',
  });
  const [demographicsState, setDemographicsState] = React.useState<SectionState<DemographicsSlice>>(
    { status: 'idle' },
  );

  const platformAccounts = accountsByPlatform[platform];

  // MetricsScopeSelector/OrganicCompareView tag each account with its platform
  // (needed to flatten across platforms in Compare mode); the dashboard's own
  // accountsByPlatform keeps platform implicit in which array an account is in.
  const scopeAccountsByPlatform: ScopeAccountsByPlatform = React.useMemo(() => {
    const tagged = {} as ScopeAccountsByPlatform;
    for (const p of METRICS_PLATFORMS) {
      tagged[p] = accountsByPlatform[p].map((a) => ({ ...a, platform: p }));
    }
    return tagged;
  }, [accountsByPlatform]);

  const selectedAccountId = selectedAccountByPlatform[platform];

  const selectedAccount =
    platformAccounts.find((account) => account.integrationAccountId === selectedAccountId) ?? null;

  // Per-post insight details cached in Zustand (sessionStorage-backed), scoped to
  // the selected account and re-keyed by post id so clicking between posts and
  // remounting the dashboard is instant. Server Upstash/Postgres cache still backs
  // cross-session fetches. Shared with any other surface (e.g. the dashboard's
  // Top Creatives table) that requests the same account+post pair.
  const {
    requestPostDetail: requestPostDetailBase,
    recoverPostMedia,
    loadingPostId,
    postDetailsById,
    resetPostDetails,
  } = useOrganicPostDetail({ brandId, platform, integrationAccountId: selectedAccountId });

  React.useEffect(() => {
    setReportError(null);
  }, [platform, selectedAccountId]);

  const fetchPostsWindow = React.useCallback(
    async (params: {
      accountId: string;
      cursor: PostPageCursor;
      forceRefresh: boolean;
      signal?: AbortSignal;
    }) => {
      const { accountId, cursor, forceRefresh, signal } = params;
      return fetchOrganicAnalytics(
        {
          brandId,
          integrationAccountId: accountId,
          platform,
          range: { preset: 'custom', custom: postPageRange(cursor) },
          scope: 'posts',
          postsLimit: POST_PAGE_LIMIT,
          forceRefresh,
        },
        { signal },
      );
    },
    [brandId, platform],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: platform/selectedAccountId/viewMode are intentional trigger deps (reset gallery scaffolding on switch), not data deps the effect body reads
  React.useEffect(() => {
    // The Zustand store deliberately persists post details across account/view
    // switches so re-selecting a post is instant; useOrganicPostDetail resets
    // its own in-flight gating refs on the same platform/account change, so
    // only the gallery scaffolding resets here.
    postWindowAbortRef.current?.abort();
    setPostGalleryPosts([]);
    setPostPageCursor(null);
    setLoadingMorePostWindows(false);
    setPostWindowError(null);
  }, [platform, selectedAccountId, viewMode]);

  React.useEffect(() => () => postWindowAbortRef.current?.abort(), []);

  // Thin gallery-specific wrapper: gates on posts view mode, then merges the
  // resolved post into postGalleryPosts (mergePosts keeps the previously
  // displayed media URL so the gallery card doesn't flash/re-download).
  const requestPostDetail = React.useCallback(
    async (postId: string) => {
      if (viewMode !== 'posts' || !selectedAccountId || postId.length === 0) return;
      const detailedPost = await requestPostDetailBase(postId);
      if (detailedPost) {
        setPostGalleryPosts((current) => mergePosts(current, [detailedPost]));
      }
    },
    [viewMode, selectedAccountId, requestPostDetailBase],
  );

  const loadMorePostWindow = React.useCallback(async () => {
    if (!selectedAccountId || viewMode !== 'posts' || loadingMorePostWindows || !postPageCursor) {
      return;
    }
    const cursor = postPageCursor;

    postWindowAbortRef.current?.abort();
    const controller = new AbortController();
    postWindowAbortRef.current = controller;

    setLoadingMorePostWindows(true);
    setPostWindowError(null);
    try {
      const data = await fetchPostsWindow({
        accountId: selectedAccountId,
        cursor,
        forceRefresh: false,
        signal: controller.signal,
      });
      const nextPosts = data.posts ?? [];
      setPostGalleryPosts((current) => mergePosts(current, nextPosts));
      setPostPageCursor(nextPostPage(cursor, nextPosts));
    } catch (error) {
      // A cancellation is the reader moving on, not a failure to report. Anything
      // else has to reach the feed: swallowing it left the footer stuck on
      // "Loading previous 30d..." with no state, no retry, and no explanation.
      if (isOrganicAnalyticsCancellation(error)) return;
      setPostWindowError(formatUiError(error));
    } finally {
      if (postWindowAbortRef.current === controller) postWindowAbortRef.current = null;
      setLoadingMorePostWindows(false);
    }
  }, [
    fetchPostsWindow,
    loadingMorePostWindows,
    postPageCursor,
    selectedAccountId,
    viewMode,
    formatUiError,
  ]);

  const handleRefresh = React.useCallback(() => {
    if (viewMode === 'posts') {
      resetPostDetails();
    }
    manualRefreshRef.current = true;
    setReloadTick((tick) => tick + 1);
  }, [viewMode, resetPostDetails]);

  // Which account an export would cover. In Compare that is the compare
  // selection, not the single-account picker — the export control used to be
  // unmounted there purely because it read the wrong selection.
  const exportTarget = React.useMemo(() => {
    if (viewMode !== 'compare') {
      return selectedAccountId
        ? { platform, accountId: selectedAccountId, name: selectedAccount?.name ?? null }
        : null;
    }
    const [only] = compareSelection;
    return compareSelection.length === 1 && only
      ? { platform: only.platform, accountId: only.integrationAccountId, name: only.name }
      : null;
  }, [compareSelection, platform, selectedAccount?.name, selectedAccountId, viewMode]);

  const handleExportReport = React.useCallback(
    async (format: 'csv' | 'html') => {
      if (!exportTarget) return;
      const { platform: exportPlatform, accountId: exportAccountId } = exportTarget;

      setReportError(null);
      setExportingReportFormat(format);
      try {
        const [accountData, postsData] = await Promise.all([
          fetchOrganicAnalytics({
            brandId,
            integrationAccountId: exportAccountId,
            platform: exportPlatform,
            range: { preset: 'last_30d' },
            scope: 'account',
            forceRefresh: false,
          }),
          fetchOrganicAnalytics({
            brandId,
            integrationAccountId: exportAccountId,
            platform: exportPlatform,
            range: { preset: 'last_30d' },
            scope: 'posts',
            forceRefresh: false,
          }),
        ]);

        const postIds = Array.from(
          new Set(
            (postsData.posts ?? []).map((post) => post.id).filter((postId) => postId.length > 0),
          ),
        );
        const detailedPosts: OrganicPost[] = [];
        const concurrency = 4;

        for (let index = 0; index < postIds.length; index += concurrency) {
          const batch = postIds.slice(index, index + concurrency);
          const batchResults = await Promise.all(
            batch.map(async (postId) => {
              try {
                const detailData = await fetchOrganicAnalytics({
                  brandId,
                  integrationAccountId: exportAccountId,
                  platform: exportPlatform,
                  range: { preset: 'last_30d' },
                  scope: 'posts',
                  selectedPostId: postId,
                  forceRefresh: false,
                });
                return (detailData.posts ?? []).find((post) => post.id === postId) ?? null;
              } catch (error) {
                console.error(
                  `[OrganicMetricsDashboard] Failed to load report detail for post ${postId}`,
                  error,
                );
                return null;
              }
            }),
          );

          detailedPosts.push(...batchResults.filter((post): post is OrganicPost => post !== null));
        }

        const reportPosts = mergePosts(postsData.posts ?? [], detailedPosts);
        const reportPayload = {
          platform: exportPlatform,
          accountName: exportTarget.name ?? accountData.accountId,
          generatedAt: new Date().toISOString(),
          accountRangeSince: accountData.range.since,
          accountRangeUntil: accountData.range.until,
          accountMetrics: accountData.metrics,
          posts: reportPosts,
          trends: accountData.trends,
        };

        const dateTag = new Date().toISOString().slice(0, 10);
        if (format === 'html') {
          const html = buildOrganicReportHtml(reportPayload);
          downloadTextFile({
            content: html,
            fileName: `continuum-${exportPlatform}-organic-report-${dateTag}.html`,
            mimeType: 'text/html;charset=utf-8;',
          });
        } else {
          const csv = buildOrganicReportCsv(reportPayload);
          downloadTextFile({
            content: csv,
            fileName: `continuum-${exportPlatform}-organic-report-${dateTag}.csv`,
            mimeType: 'text/csv;charset=utf-8;',
          });
        }
      } catch (error) {
        const message = formatUiError(error);
        setReportError(message);
      } finally {
        setExportingReportFormat(null);
      }
    },
    [brandId, exportTarget, formatUiError],
  );

  React.useEffect(() => {
    if (
      selectedAccountId &&
      platformAccounts.some((item) => item.integrationAccountId === selectedAccountId)
    ) {
      return;
    }
    const firstPlatformAccountId = platformAccounts[0]?.integrationAccountId ?? null;
    if (firstPlatformAccountId === selectedAccountId) return;
    setSelectedAccountByPlatform((current) => ({ ...current, [platform]: firstPlatformAccountId }));
  }, [platform, platformAccounts, selectedAccountId]);

  React.useEffect(() => {
    // Compare mode fans out via OrganicCompareView / loadBrandOrganicSnapshot —
    // same ingestion path, separate UI state. Skip single-account load.
    if (viewMode === 'compare') {
      setState({ status: 'idle' });
      setKpisState({ status: 'idle' });
      setDemographicsState({ status: 'idle' });
      return;
    }

    if (!selectedAccountId) {
      setState({ status: 'idle' });
      setKpisState({ status: 'idle' });
      setDemographicsState({ status: 'idle' });
      setAccountPosts([]);
      return;
    }
    const accountId = selectedAccountId;

    let cancelled = false;

    if (viewMode === 'posts') {
      async function runPosts() {
        setState({ status: 'loading' });
        try {
          const forceRefresh = manualRefreshRef.current;
          manualRefreshRef.current = false;
          const firstPage = firstPostPage();
          const postsData = await fetchPostsWindow({ accountId, cursor: firstPage, forceRefresh });
          if (cancelled) return;
          const posts = postsData.posts ?? [];
          setPostGalleryPosts(posts);
          setPostPageCursor(nextPostPage(firstPage, posts));
          setLoadingMorePostWindows(false);
          setState({ status: 'success', data: postsData });
        } catch (error) {
          if (cancelled) return;
          const message = formatUiError(error);
          const errorCode = (error as { errorCode?: IntegrationErrorCode }).errorCode;
          const retryAfter = (error as { retryAfter?: number }).retryAfter;
          setState({ status: 'error', message, errorCode, retryAfter });
        }
      }
      void runPosts();
    } else {
      const forceRefresh = manualRefreshRef.current;
      manualRefreshRef.current = false;

      setKpisState({ status: 'loading' });
      setDemographicsState(platform === 'instagram' ? { status: 'loading' } : { status: 'idle' });

      const base = {
        brandId,
        integrationAccountId: accountId,
        platform,
        range: { preset: rangePreset },
        forceRefresh,
      } as const;

      const kpiPromise =
        (!forceRefresh && consumePrefetched(brandId, accountId, platform, rangePreset, 'kpis')) ||
        fetchOrganicAnalytics({ ...base, scope: 'kpis' });

      kpiPromise
        .then((data) => {
          if (!cancelled) setKpisState({ status: 'success', data });
        })
        .catch((error) => {
          if (!cancelled) {
            const message = formatUiError(error);
            const errorCode = (error as { errorCode?: IntegrationErrorCode }).errorCode;
            const retryAfter = (error as { retryAfter?: number }).retryAfter;
            setKpisState({ status: 'error', message, errorCode, retryAfter });
          }
        });

      if (platform === 'instagram') {
        const demoPromise =
          (!forceRefresh &&
            consumePrefetched(brandId, accountId, platform, rangePreset, 'demographics')) ||
          fetchOrganicAnalytics({ ...base, scope: 'demographics' });

        demoPromise
          .then((data) => {
            if (!cancelled) {
              setDemographicsState({
                status: 'success',
                data: { audienceDemographics: data.audienceDemographics },
              });
            }
          })
          .catch((error) => {
            if (!cancelled) {
              const message = formatUiError(error);
              const errorCode = (error as { errorCode?: IntegrationErrorCode }).errorCode;
              const retryAfter = (error as { retryAfter?: number }).retryAfter;
              setDemographicsState({ status: 'error', message, errorCode, retryAfter });
            }
          });
      }

      // Bulk posts feed AI-Awareness top-post hover (caption + thumbnail) and
      // the account chart's post-activity markers. Fail-open — a posts miss
      // must never blank the KPI strip; hover still hydrates per-post detail.
      fetchOrganicAnalytics({ ...base, scope: 'posts', postsLimit: 25 })
        .then((data) => {
          if (!cancelled) setAccountPosts(data.posts ?? []);
        })
        .catch(() => {
          if (!cancelled) setAccountPosts([]);
        });
    }

    return () => {
      cancelled = true;
    };
  }, [
    brandId,
    fetchPostsWindow,
    platform,
    rangePreset,
    reloadTick,
    selectedAccountId,
    viewMode,
    formatUiError,
  ]);

  const dashboardData = React.useMemo(() => {
    if (viewMode === 'compare') return null;
    if (viewMode === 'posts') {
      return state.status === 'success' ? { ...state.data, posts: postGalleryPosts } : null;
    }
    if (kpisState.status !== 'success') return null;
    return {
      ...kpisState.data,
      posts: accountPosts,
      audienceDemographics:
        demographicsState.status === 'success'
          ? demographicsState.data.audienceDemographics
          : undefined,
    } as OrganicMetricsResponse;
  }, [viewMode, state, kpisState, demographicsState, postGalleryPosts, accountPosts]);

  // 'idle' with an account selected means "a load is about to start", not "pick an
  // account". Switching out of Compare renders one commit in that shape before the
  // load effect re-runs, and the empty state used to claim nothing was selected
  // while the picker plainly showed a selection.
  const sectionStatus = viewMode === 'posts' ? state.status : kpisState.status;
  const reportViewState = resolveReportViewState({
    status: sectionStatus,
    hasAccount: Boolean(selectedAccountId),
    hasData: dashboardData !== null,
  });
  const isLoadingView = viewMode === 'compare' ? false : reportViewState === 'loading';
  const viewError =
    viewMode === 'compare'
      ? null
      : viewMode === 'posts'
        ? state.status === 'error'
          ? { message: state.message, errorCode: state.errorCode, retryAfter: state.retryAfter }
          : null
        : kpisState.status === 'error'
          ? {
              message: kpisState.message,
              errorCode: kpisState.errorCode,
              retryAfter: kpisState.retryAfter,
            }
          : null;
  const demographicsLoading = demographicsState.status === 'loading';

  // Read once per settled load (success or error), so it follows every account switch, refresh
  // and failed view. Keyed by the account it answers for: a switch never shows the previous
  // account's sync time or failure.
  const isCompareView = viewMode === 'compare';
  const viewSettled = sectionStatus === 'success' || sectionStatus === 'error';
  const [syncStatus, setSyncStatus] = React.useState<OrganicSyncStatusResponse | null>(null);
  React.useEffect(() => {
    if (isCompareView || !selectedAccountId || !viewSettled) return;
    const controller = new AbortController();
    fetchOrganicSyncStatus(
      { brandId, integrationAccountId: selectedAccountId, platform },
      controller.signal,
    )
      .then((status) => {
        if (status && !controller.signal.aborted) setSyncStatus(status);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [brandId, isCompareView, platform, selectedAccountId, viewSettled]);
  const accountSync =
    !isCompareView && syncStatus?.integrationAccountId === selectedAccountId ? syncStatus : null;
  const lastSyncedAt = accountSync?.lastSyncedAt ?? null;
  const refreshCooldownSeconds = accountSync?.refreshCooldownSeconds ?? 0;
  const syncFailure = accountSync?.lastFailure ?? null;

  // A forced refresh inside the edge's cooldown is served from cache. The button stays live;
  // the hint says why the numbers will not move, and clears itself when the window closes.
  const [refreshCoolingDown, setRefreshCoolingDown] = React.useState(false);
  React.useEffect(() => {
    const syncedAtMs = lastSyncedAt ? Date.parse(lastSyncedAt) : Number.NaN;
    const remainingMs = syncedAtMs + refreshCooldownSeconds * 1000 - Date.now();
    if (!Number.isFinite(remainingMs) || remainingMs <= 0) {
      setRefreshCoolingDown(false);
      return;
    }
    setRefreshCoolingDown(true);
    const timer = setTimeout(() => setRefreshCoolingDown(false), remainingMs);
    return () => clearTimeout(timer);
  }, [lastSyncedAt, refreshCooldownSeconds]);

  const platformLabel = PLATFORM_LABELS[platform];
  const syncedAt = lastSyncedAt ?? dashboardData?.fetchedAt ?? null;
  const syncFailureText = syncFailure
    ? syncFailureLabel(syncFailure.status, platformLabel, dashboardText)
    : null;
  const freshness =
    syncedAt || syncFailureText
      ? freshnessFromSyncedAt(syncedAt, { error: syncFailureText })
      : null;
  const refreshHint = isCompareView
    ? null
    : (describeRefreshBlock(
        {
          hasAccount: Boolean(selectedAccountId),
          isLoading: isLoadingView || isPending,
          platformLabel,
        },
        uiText,
      ) ??
      (refreshCoolingDown
        ? { reason: dashboardText('just_synced_numbers_refresh_at_most_every_5_a675b2c') }
        : null));

  // The report builders assemble one account's metrics, posts, and trends, so a
  // multi-account compare selection has nothing to render into. The control stays
  // mounted either way and says exactly what to narrow.
  const exportBlockHint = React.useMemo(() => {
    if (viewMode === 'compare' && compareSelection.length > 1) {
      return {
        reason: uiText('oneAccountReport', { count: compareSelection.length }),
        unlocks: 'CSV, HTML, and Continuum Report email for a single account',
      };
    }
    return describeExportBlock(
      {
        hasAccount: Boolean(exportTarget),
        isLoading: isLoadingView,
        isExporting: exportingReportFormat !== null,
        platformLabel: PLATFORM_LABELS[platform],
      },
      uiText,
    );
  }, [
    compareSelection.length,
    exportTarget,
    exportingReportFormat,
    isLoadingView,
    platform,
    viewMode,
    uiText,
  ]);

  return (
    <section
      data-tour-id="organic-metrics-dashboard"
      className="grid h-full min-h-0 grid-rows-[auto_minmax(0,1fr)] overflow-hidden bg-surface"
    >
      <div className="flex min-h-10 flex-wrap items-center gap-2 border-b border-border px-[var(--card-pad)] py-1.5">
        {viewMode !== 'compare' ? (
          <MetricsScopeSelector
            mode="single"
            accountsByPlatform={scopeAccountsByPlatform}
            platform={platform}
            accountId={selectedAccountId}
            onSelect={(nextPlatform, accountId) => {
              startTransition(() => {
                setPlatform(nextPlatform);
                setSelectedAccountByPlatform((current) => ({
                  ...current,
                  [nextPlatform]: accountId,
                }));
                setSelection(brandId, nextPlatform, accountId);
              });
            }}
          />
        ) : null}

        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          {viewMode !== 'posts' ? (
            <div>
              <Select
                value={rangePreset}
                onValueChange={(value) =>
                  startTransition(() => setRangePreset(value as OrganicDateRangePreset))
                }
              >
                <SelectTrigger className="h-8 w-[7.5rem] text-xs">
                  {uiText('organicRangeLabel', { preset: rangePreset })}
                </SelectTrigger>
                <SelectContent>
                  {RANGE_OPTIONS.map((preset) => (
                    <SelectItem key={preset} value={preset}>
                      {uiText('organicRangeLabel', { preset })}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}

          <div className="flex items-center gap-2">
            <span className="hidden text-2xs font-semibold uppercase tracking-wide text-muted-foreground sm:inline">
              {uiText('metrics_view_ac4e63f')}
            </span>
            <Tabs
              value={viewMode}
              onValueChange={(value) => {
                const next = value as MetricsViewMode;
                setViewMode(next);
                // Leaving Compare: ensure Account/Posts has a selected account so
                // the familiar single-account load path runs immediately.
                if (next !== 'compare' && !selectedAccountId) {
                  const first = platformAccounts[0]?.integrationAccountId ?? null;
                  if (first) {
                    setSelectedAccountByPlatform((current) => ({
                      ...current,
                      [platform]: first,
                    }));
                    setSelection(brandId, platform, first);
                  }
                }
              }}
              className="w-auto gap-0"
            >
              <TabsList
                className="inline-flex h-8 w-auto rounded-lg border border-border bg-muted/20 p-0.5"
                aria-label={uiText('organic_metrics_view_b7ec8f9')}
              >
                <TabsTrigger
                  value="account"
                  className="px-3 text-xs"
                  data-tour-id="metrics-view-account"
                >
                  {uiText('overview_d4b1ea5')}
                </TabsTrigger>
                <TabsTrigger
                  value="posts"
                  className="px-3 text-xs"
                  data-tour-id="metrics-view-posts"
                >
                  {uiText('post_performance_bc3bb69')}
                </TabsTrigger>
                <TabsTrigger
                  value="compare"
                  className="px-3 text-xs"
                  data-tour-id="metrics-view-compare"
                >
                  {uiText('compare_accounts_e2f2c54')}
                </TabsTrigger>
              </TabsList>
            </Tabs>
          </div>

          {platform === 'youtube' && viewMode === 'posts' ? (
            <Tabs
              value={youtubePostType}
              onValueChange={(value) => setYoutubePostType(value as YoutubePostTypeFilter)}
              className="w-auto gap-0"
            >
              <TabsList className="inline-flex h-8 w-auto rounded-lg border border-border bg-muted/20 p-0.5">
                <TabsTrigger value="all" className="px-3 text-xs">
                  {uiText('all_a52ace4')}
                </TabsTrigger>
                <TabsTrigger value="shorts" className="px-3 text-xs">
                  {uiText('shorts_3c784a1')}
                </TabsTrigger>
                <TabsTrigger value="videos" className="px-3 text-xs">
                  {uiText('videos_c9a9639')}
                </TabsTrigger>
              </TabsList>
            </Tabs>
          ) : null}
        </div>

        <div className="ml-auto flex shrink-0 items-center gap-2">
          <BrandTrendsHeaderModule brandId={brandId} brandInsights={brandInsights} />
          <Separator orientation="vertical" className="h-5" />
          {freshness ? <FreshnessBadge side="bottom" freshness={freshness} /> : null}
          {/* An open failure turns the badge into "Sync failed", which hides the age; the time
              of the last good sync stays readable beside it. */}
          {freshness?.status === 'error' && syncedAt ? (
            <span className="whitespace-nowrap text-2xs text-muted-foreground">
              {dashboardText('m_938dc677e0', {
                time: formatRelativeTime(syncedAt, Date.now(), uiLocale),
              })}
            </span>
          ) : null}
          {syncFailure ? (
            <OrganicSyncFailurePill failure={syncFailure} platformLabel={platformLabel} />
          ) : null}
          <DisabledControl side="bottom" hint={refreshHint}>
            <Button
              variant="outline"
              className="h-8 px-2 text-xs"
              onClick={handleRefresh}
              disabled={
                viewMode === 'compare'
                  ? isPending
                  : !selectedAccountId || isLoadingView || isPending
              }
            >
              <RotateCw className={cn(isLoadingView && 'animate-spin')} />
              {dashboardText('refresh_now_1486770')}
            </Button>
          </DisabledControl>
          {/* Mounted in every view, including Compare. Whether it can run is a
              capability question (does the selection resolve to one account?), not a
              reason to hide the control. */}
          <DisabledControl side="bottom" hint={exportBlockHint}>
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    variant="outline"
                    disabled={!exportTarget || isLoadingView || exportingReportFormat !== null}
                    aria-label={uiText('open_organic_report_export_or_email_options_74d50c5')}
                    className="h-8 px-2 text-xs"
                  >
                    <Download className={cn(exportingReportFormat !== null && 'animate-pulse')} />
                    {exportingReportFormat !== null
                      ? uiText('exporting_a2dd9cb')
                      : uiText('export_or_email_3ac2a7e')}
                  </Button>
                }
              />
              <DropdownMenuContent align="end">
                <DropdownMenuItem
                  onSelect={() => {
                    void handleExportReport('csv');
                  }}
                  disabled={exportingReportFormat !== null}
                >
                  {uiText('export_csv_91f71c1')}
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={() => {
                    void handleExportReport('html');
                  }}
                  disabled={exportingReportFormat !== null}
                >
                  {uiText('export_html_17f681a')}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onSelect={() => {
                    setReportEmailOpen(true);
                  }}
                  disabled={exportingReportFormat !== null}
                >
                  <Send className="mr-2 h-3.5 w-3.5" aria-hidden />
                  {uiText('email_continuum_report_fed107b')}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <SendContinuumReportDialog
              brandId={brandId}
              open={reportEmailOpen}
              onOpenChange={setReportEmailOpen}
            />
          </DisabledControl>
        </div>
      </div>

      <div
        ref={metricsScrollRef}
        data-tour-id="organic-metrics-scroll-body"
        className={cn(
          'min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain',
          isPending && 'opacity-60 pointer-events-none transition-opacity duration-150',
        )}
      >
        {reportError ? (
          <Alert variant="destructive" className="mb-3">
            <AlertDescription>{reportError}</AlertDescription>
          </Alert>
        ) : null}
        {linkedPostId &&
        linkedPlatform &&
        linkedAccountId &&
        (!isMetricsPlatform(linkedPlatform) ||
          !accountsByPlatform[linkedPlatform].some(
            (account) => account.integrationAccountId === linkedAccountId,
          )) ? (
          <Alert className="m-3 w-auto">
            <AlertDescription>
              {uiText('post_performance_is_unavailable_because_the_l_140a6f2')}
            </AlertDescription>
          </Alert>
        ) : null}
        {viewMode === 'compare' ? (
          <OrganicCompareView
            brandId={brandId}
            accountsByPlatform={scopeAccountsByPlatform}
            rangePreset={rangePreset}
            reloadTick={reloadTick}
            forceRefreshOnTick
            onSelectionChange={setCompareSelection}
          />
        ) : platformAccounts.length === 0 ? (
          <Alert className="border-secondary/30 bg-secondary/10">
            <AlertDescription className="text-foreground text-pretty">
              {uiText.rich('sentence_abdf494698f0', { v0: () => PLATFORM_LABELS[platform] })}
            </AlertDescription>
          </Alert>
        ) : (
          <AnimatePresence mode="wait" initial={false}>
            {isLoadingView ? (
              <motion.div
                key="skeleton"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18 }}
              >
                <OrganicMetricsWidgetSkeleton />
              </motion.div>
            ) : viewError ? (
              <motion.div
                key="error"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18 }}
              >
                <IntegrationErrorBanner
                  errorCode={viewError.errorCode}
                  message={viewError.message}
                  platform={platform}
                  retryAfter={viewError.retryAfter}
                />
              </motion.div>
            ) : reportViewState === 'ready' && dashboardData ? (
              <motion.div
                key="dashboard"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }}
              >
                <Dashboard
                  data={dashboardData}
                  viewMode={viewMode}
                  postDetailsById={postDetailsById}
                  loadingPostId={loadingPostId}
                  onRequestPostDetail={requestPostDetail}
                  onRecoverPostMedia={recoverPostMedia}
                  hasMorePosts={hasMorePostWindows}
                  loadingMorePosts={loadingMorePostWindows}
                  onLoadMorePosts={loadMorePostWindow}
                  nextPostWindowRange={postPageCursor && postPageRange(postPageCursor)}
                  loadMorePostsError={postWindowError}
                  demographicsLoading={demographicsLoading}
                  brandId={brandId}
                  integrationAccountId={selectedAccountId ?? ''}
                  platform={platform}
                  rangePreset={rangePreset}
                  youtubePostType={youtubePostType}
                  scrollRootRef={metricsScrollRef}
                  linkedPostId={
                    linkedPlatform === platform && linkedAccountId === selectedAccountId
                      ? linkedPostId
                      : null
                  }
                />
              </motion.div>
            ) : (
              <motion.div
                key="empty"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18 }}
              >
                <span className="text-sm text-foreground text-pretty">
                  {uiText.rich('sentence_227c2978518b', { platform: PLATFORM_LABELS[platform] })}
                </span>
              </motion.div>
            )}
          </AnimatePresence>
        )}
      </div>
    </section>
  );
}
