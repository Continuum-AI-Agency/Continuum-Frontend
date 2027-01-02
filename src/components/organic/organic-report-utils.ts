import type { OrganicMetricPlatform } from '@continuum/contracts';
import type { UiLocale } from '@/i18n/config';
import type {
  OrganicMetrics,
  OrganicPost,
  OrganicPostBreakdownPoint,
  OrganicTrendPoint,
} from '@/lib/schemas/organicMetrics';
import { formatWatchTime } from './organic-metrics-utils';

export type PostWindowTotals = {
  views: number;
  reach: number;
  engagement: number;
  comments: number;
};

type PostWindowBreakdown = {
  window24h: PostWindowTotals;
  window7d: PostWindowTotals;
  window30d: PostWindowTotals;
  coverageDays: number;
};

function toNumber(value: number | undefined) {
  if (typeof value !== 'number' || Number.isNaN(value)) return 0;
  return value;
}

function sumBreakdownPoints(points: OrganicPostBreakdownPoint[]) {
  return points.reduce<PostWindowTotals>(
    (totals, point) => ({
      views: totals.views + toNumber(point.views),
      reach: totals.reach + toNumber(point.reach),
      engagement: totals.engagement + toNumber(point.engagement),
      comments: totals.comments + toNumber(point.comments),
    }),
    {
      views: 0,
      reach: 0,
      engagement: 0,
      comments: 0,
    },
  );
}

function normalizeDailyPoints(points: OrganicPostBreakdownPoint[] | undefined) {
  return (points ?? [])
    .map((point) => ({
      date: point.date ?? (point.timestamp ? point.timestamp.slice(0, 10) : ''),
      views: toNumber(point.views),
      reach: toNumber(point.reach),
      engagement: toNumber(point.engagement),
      comments: toNumber(point.comments),
    }))
    .filter((point) => point.date.length > 0)
    .sort((a, b) => a.date.localeCompare(b.date));
}

function totalsFromPostLifetime(post: OrganicPost): PostWindowTotals {
  return {
    views: toNumber(post.metrics?.views),
    reach: toNumber(post.metrics?.reach),
    engagement: toNumber(post.metrics?.totalInteractions),
    comments: toNumber(post.metrics?.comments),
  };
}

function hasTotals(totals: PostWindowTotals) {
  return totals.views > 0 || totals.reach > 0 || totals.engagement > 0 || totals.comments > 0;
}

const ZERO_WINDOW_TOTALS: PostWindowTotals = { views: 0, reach: 0, engagement: 0, comments: 0 };

// Sums the daily/hourly breakdown windows directly — never silently substitutes
// the post's lifetime total when a window is empty/sparse. A caller asking for
// "7d" totals must get a real 7-day figure (possibly zero), not the post's
// all-time total mislabeled as a 7-day one.
export function summarizePostWindowBreakdown(post: OrganicPost): PostWindowBreakdown {
  const daily30d = normalizeDailyPoints(post.breakdown30d);
  const daily7d = normalizeDailyPoints(post.breakdown7d);
  const hourly24h = post.breakdown24h ?? [];

  const first30d = daily30d.slice(0, 30);
  const first7d = daily7d.length > 0 ? daily7d.slice(0, 7) : first30d.slice(0, 7);

  const first24hFromHourly = sumBreakdownPoints(hourly24h);
  const first24hFromDaily = first30d[0]
    ? {
        views: first30d[0].views,
        reach: first30d[0].reach,
        engagement: first30d[0].engagement,
        comments: first30d[0].comments,
      }
    : null;

  const window24h = hasTotals(first24hFromHourly)
    ? first24hFromHourly
    : (first24hFromDaily ?? ZERO_WINDOW_TOTALS);
  const window7d = sumBreakdownPoints(first7d);
  const window30d = sumBreakdownPoints(first30d);

  return {
    window24h,
    window7d,
    window30d,
    coverageDays: first30d.length > 0 ? first30d.length : daily7d.length,
  };
}

function isReelPost(post: OrganicPost): boolean {
  const mediaType = (post.mediaType ?? '').toUpperCase();
  const productType = (post.mediaProductType ?? '').toUpperCase();
  return mediaType === 'VIDEO' || productType === 'REELS' || productType === 'REEL';
}

// CSV uses raw seconds (analysis-friendly); HTML uses formatWatchTime for display.
function watchSecondsCell(ms: number | undefined): string | number {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0) return '';
  return Math.round(ms / 1000);
}

export type ReelsWatchSummary = {
  count: number;
  totalWatchMs: number;
  avgWatchMs: number;
};

export function summarizeReelsWatchTime(posts: OrganicPost[], now = new Date()): ReelsWatchSummary {
  const sevenDaysAgoMs = now.getTime() - 7 * 24 * 60 * 60 * 1000;
  const reels = posts.filter(
    (post) =>
      isReelPost(post) &&
      typeof post.timestamp === 'string' &&
      Date.parse(post.timestamp) >= sevenDaysAgoMs,
  );

  const totalWatchMs = reels.reduce(
    (sum, post) => sum + (post.metrics?.reelsVideoViewTotalTime ?? 0),
    0,
  );
  const avgValues = reels
    .map((post) => post.metrics?.reelsAvgWatchTime)
    .filter((value): value is number => typeof value === 'number' && value > 0);
  const avgWatchMs =
    avgValues.length > 0 ? avgValues.reduce((sum, value) => sum + value, 0) / avgValues.length : 0;

  return { count: reels.length, totalWatchMs, avgWatchMs };
}

export function countPostsWithoutInsights(posts: OrganicPost[]): number {
  return posts.filter((post) => {
    const windows = summarizePostWindowBreakdown(post);
    const lifetime = totalsFromPostLifetime(post);
    return (
      !hasTotals(lifetime) &&
      !hasTotals(windows.window24h) &&
      !hasTotals(windows.window7d) &&
      !hasTotals(windows.window30d)
    );
  }).length;
}

const TREND_BREAKDOWN_ROWS: Array<{ label: string; key: keyof OrganicTrendPoint & string }> = [
  { label: 'Reach', key: 'reach' },
  { label: 'Views', key: 'views' },
  { label: 'Reels Views', key: 'reelsViews' },
  { label: 'Comments', key: 'comments' },
];

function last7Trends(trends: OrganicTrendPoint[] | undefined): OrganicTrendPoint[] {
  return (trends ?? [])
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-7);
}

function csvCell(value: string | number) {
  const rendered = String(value);
  if (!/[",\n]/.test(rendered)) return rendered;
  return `"${rendered.replace(/"/g, '""')}"`;
}

function csvRows(rows: Array<Array<string | number>>) {
  return rows.map((row) => row.map(csvCell).join(',')).join('\n');
}

const ACCOUNT_METRIC_ROWS: Array<{ label: string; key: keyof OrganicMetrics & string }> = [
  { label: 'Engaged Accounts', key: 'accountsEngaged' },
  { label: 'Reach', key: 'reach' },
  { label: 'Views', key: 'views' },
  { label: 'Reels Views', key: 'reelsViews' },
  { label: 'Post Views', key: 'postViews' },
  { label: 'Stories Views', key: 'storiesViews' },
  { label: 'New Followers', key: 'newFollowers' },
  { label: 'Profile Visits 24h', key: 'profileVisits24h' },
  { label: 'Follower Reach', key: 'followerReach' },
  { label: 'Non-follower Reach', key: 'nonFollowerReach' },
  { label: 'Likes', key: 'likes' },
  { label: 'Comments', key: 'comments' },
  { label: 'Shares', key: 'shares' },
  { label: 'Saved', key: 'saved' },
  { label: 'Total Interactions', key: 'totalInteractions' },
];

/**
 * The report's own words. The dashboard passes the `organic` translator so a file exported
 * from a Spanish screen reads in Spanish; without one the report keeps its English words.
 */
export type OrganicReportKey =
  | 'reportTitle'
  | 'reportPlatform'
  | 'reportAccount'
  | 'reportGeneratedAt'
  | 'reportAccountRange'
  | 'reportAccountOverview'
  | 'reportMetric'
  | 'reportValue'
  | 'reportDailyBreakdown'
  | 'reportDate'
  | 'reportReelsWatch'
  | 'reportReelsCounted'
  | 'reportNote'
  | 'reportWatchNote'
  | 'reportPostsLast30Days'
  | 'reportPostsNoInsights'
  | 'reportOpen';

type ReportColumn =
  | 'postId'
  | 'publishedAt'
  | 'title'
  | 'permalink'
  | 'mediaType'
  | 'productType'
  | 'lifetimeReach'
  | 'lifetimeViews'
  | 'lifetimeEngagement'
  | 'lifetimeComments'
  | 'lifetimeLikes'
  | 'lifetimeShares'
  | 'lifetimeSaved'
  | 'avgWatch'
  | 'totalWatch'
  | 'views24h'
  | 'engagement24h'
  | 'comments24h'
  | 'views7d'
  | 'engagement7d'
  | 'comments7d'
  | 'views30d'
  | 'engagement30d'
  | 'comments30d'
  | 'breakdownDays';

export type OrganicReportTranslator = (
  key: OrganicReportKey | 'reportRangeValue' | 'reportColumn' | 'reportMetricLabel',
  values?: { since?: string; until?: string; column?: string; metric?: string },
) => string;

const REPORT_ENGLISH: Record<OrganicReportKey, string> = {
  reportTitle: 'Continuum Organic Analytics Report',
  reportPlatform: 'Platform',
  reportAccount: 'Account',
  reportGeneratedAt: 'Generated At',
  reportAccountRange: 'Account Range',
  reportAccountOverview: 'Account Overview',
  reportMetric: 'Metric',
  reportValue: 'Value',
  reportDailyBreakdown: 'Account 7-Day Daily Breakdown',
  reportDate: 'Date',
  reportReelsWatch: 'Reels Watch Time (last 7 days)',
  reportReelsCounted: 'Reels Counted',
  reportNote: 'Note',
  reportWatchNote: 'Meta provides watch time per reel, not as an account daily series.',
  reportPostsLast30Days: 'Posts Published in Last 30 Days',
  reportPostsNoInsights: 'Posts with no insights available',
  reportOpen: 'Open',
};

const COLUMN_ENGLISH: Record<ReportColumn, string> = {
  postId: 'Post ID',
  publishedAt: 'Published At',
  title: 'Title',
  permalink: 'Permalink',
  mediaType: 'Media Type',
  productType: 'Product Type',
  lifetimeReach: 'Lifetime Reach',
  lifetimeViews: 'Lifetime Views',
  lifetimeEngagement: 'Lifetime Engagement',
  lifetimeComments: 'Lifetime Comments',
  lifetimeLikes: 'Lifetime Likes',
  lifetimeShares: 'Lifetime Shares',
  lifetimeSaved: 'Lifetime Saved',
  avgWatch: 'Avg Watch Time',
  totalWatch: 'Total Watch Time',
  views24h: '24h Views',
  engagement24h: '24h Engagement',
  comments24h: '24h Comments',
  views7d: '7d Views',
  engagement7d: '7d Engagement',
  comments7d: '7d Comments',
  views30d: '30d Views',
  engagement30d: '30d Engagement',
  comments30d: '30d Comments',
  breakdownDays: 'Breakdown Days',
};

function reportWords(translate?: OrganicReportTranslator) {
  return {
    say: (key: OrganicReportKey) => (translate ? translate(key) : REPORT_ENGLISH[key]),
    range: (since: string, until: string) =>
      translate ? translate('reportRangeValue', { since, until }) : `${since} to ${until}`,
    column: (column: ReportColumn) =>
      translate ? translate('reportColumn', { column }) : COLUMN_ENGLISH[column],
    metric: (row: { label: string; key: string }) =>
      translate ? translate('reportMetricLabel', { metric: row.key }) : row.label,
  };
}

// CSV cells carry raw seconds, so their watch-time headers name the unit.
const SECONDS = ' (s)';

type OrganicReportParams = {
  platform: OrganicMetricPlatform;
  accountName: string;
  generatedAt: string;
  accountRangeSince: string;
  accountRangeUntil: string;
  accountMetrics: OrganicMetrics;
  posts: OrganicPost[];
  trends?: OrganicTrendPoint[];
  translate?: OrganicReportTranslator;
  locale?: UiLocale;
};

export function buildOrganicReportCsv(params: OrganicReportParams) {
  const words = reportWords(params.translate);
  const rows: Array<Array<string | number>> = [];

  rows.push([words.say('reportTitle')]);
  rows.push([words.say('reportPlatform'), params.platform]);
  rows.push([words.say('reportAccount'), params.accountName]);
  rows.push([words.say('reportGeneratedAt'), params.generatedAt]);
  rows.push([
    words.say('reportAccountRange'),
    words.range(params.accountRangeSince, params.accountRangeUntil),
  ]);
  rows.push([]);
  rows.push([words.say('reportAccountOverview')]);
  rows.push([words.say('reportMetric'), words.say('reportValue')]);
  ACCOUNT_METRIC_ROWS.forEach((metric) => {
    rows.push([words.metric(metric), toNumber(params.accountMetrics[metric.key])]);
  });

  const dailyTrends = last7Trends(params.trends);
  if (dailyTrends.length > 0) {
    rows.push([]);
    rows.push([words.say('reportDailyBreakdown')]);
    rows.push([words.say('reportDate'), ...TREND_BREAKDOWN_ROWS.map((row) => words.metric(row))]);
    dailyTrends.forEach((point) => {
      rows.push([
        point.date,
        ...TREND_BREAKDOWN_ROWS.map((row) => toNumber(point[row.key] as number | undefined)),
      ]);
    });
  }

  const reelsWatch = summarizeReelsWatchTime(params.posts);
  rows.push([]);
  rows.push([words.say('reportReelsWatch')]);
  rows.push([words.say('reportReelsCounted'), reelsWatch.count]);
  rows.push([words.column('totalWatch') + SECONDS, watchSecondsCell(reelsWatch.totalWatchMs)]);
  rows.push([words.column('avgWatch') + SECONDS, watchSecondsCell(reelsWatch.avgWatchMs)]);
  rows.push([words.say('reportNote'), words.say('reportWatchNote')]);

  rows.push([]);
  rows.push([words.say('reportPostsLast30Days')]);
  // No windowed (24h/7d/30d) Reach column: Reach is a unique-viewer count, and
  // summing daily reach deltas across a window overcounts it. Only the lifetime
  // total is a valid Reach figure.
  rows.push([
    words.column('postId'),
    words.column('publishedAt'),
    words.column('title'),
    words.column('permalink'),
    words.column('mediaType'),
    words.column('productType'),
    words.column('lifetimeReach'),
    words.column('lifetimeViews'),
    words.column('lifetimeEngagement'),
    words.column('lifetimeComments'),
    words.column('lifetimeLikes'),
    words.column('lifetimeShares'),
    words.column('lifetimeSaved'),
    words.column('avgWatch') + SECONDS,
    words.column('totalWatch') + SECONDS,
    words.column('views24h'),
    words.column('engagement24h'),
    words.column('comments24h'),
    words.column('views7d'),
    words.column('engagement7d'),
    words.column('comments7d'),
    words.column('views30d'),
    words.column('engagement30d'),
    words.column('comments30d'),
    words.column('breakdownDays'),
  ]);

  params.posts
    .slice()
    .sort((a, b) => {
      const timestampA = a.timestamp ? Date.parse(a.timestamp) : 0;
      const timestampB = b.timestamp ? Date.parse(b.timestamp) : 0;
      return timestampB - timestampA;
    })
    .forEach((post) => {
      const windows = summarizePostWindowBreakdown(post);
      const lifetime = totalsFromPostLifetime(post);
      rows.push([
        post.id,
        post.timestamp ?? '',
        post.title ?? '',
        post.permalink ?? '',
        post.mediaType ?? '',
        post.mediaProductType ?? '',
        lifetime.reach,
        lifetime.views,
        lifetime.engagement,
        lifetime.comments,
        toNumber(post.metrics?.likes),
        toNumber(post.metrics?.shares),
        toNumber(post.metrics?.saved),
        watchSecondsCell(post.metrics?.reelsAvgWatchTime),
        watchSecondsCell(post.metrics?.reelsVideoViewTotalTime),
        windows.window24h.views,
        windows.window24h.engagement,
        windows.window24h.comments,
        windows.window7d.views,
        windows.window7d.engagement,
        windows.window7d.comments,
        windows.window30d.views,
        windows.window30d.engagement,
        windows.window30d.comments,
        windows.coverageDays,
      ]);
    });

  const missingInsights = countPostsWithoutInsights(params.posts);
  rows.push([]);
  rows.push([words.say('reportPostsNoInsights'), missingInsights]);

  return csvRows(rows);
}

function htmlCell(value: string | number) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function fmtNumber(value: number) {
  return new Intl.NumberFormat('en-US').format(value);
}

export function buildOrganicReportHtml(params: OrganicReportParams) {
  const words = reportWords(params.translate);
  const locale = params.locale ?? 'en';
  const watch = (ms: number | undefined) => formatWatchTime(ms, locale);
  const accountRows = ACCOUNT_METRIC_ROWS.map((metric) => {
    const value = toNumber(params.accountMetrics[metric.key]);
    return `<tr><th>${htmlCell(words.metric(metric))}</th><td>${htmlCell(fmtNumber(value))}</td></tr>`;
  }).join('');

  const dailyTrends = last7Trends(params.trends);
  const trendSection =
    dailyTrends.length === 0
      ? ''
      : `
    <h2>${htmlCell(words.say('reportDailyBreakdown'))}</h2>
    <div class="card">
      <table>
        <thead><tr><th>${htmlCell(words.say('reportDate'))}</th>${TREND_BREAKDOWN_ROWS.map((row) => `<th>${htmlCell(words.metric(row))}</th>`).join('')}</tr></thead>
        <tbody>${dailyTrends
          .map(
            (point) =>
              `<tr><td>${htmlCell(point.date)}</td>${TREND_BREAKDOWN_ROWS.map(
                (row) =>
                  `<td>${htmlCell(fmtNumber(toNumber(point[row.key] as number | undefined)))}</td>`,
              ).join('')}</tr>`,
          )
          .join('')}</tbody>
      </table>
    </div>`;

  const reelsWatch = summarizeReelsWatchTime(params.posts);
  const reelsWatchSection = `
    <h2>${htmlCell(words.say('reportReelsWatch'))}</h2>
    <div class="card">
      <table>
        <tbody>
          <tr><th>${htmlCell(words.say('reportReelsCounted'))}</th><td>${htmlCell(fmtNumber(reelsWatch.count))}</td></tr>
          <tr><th>${htmlCell(words.column('totalWatch'))}</th><td>${htmlCell(watch(reelsWatch.totalWatchMs))}</td></tr>
          <tr><th>${htmlCell(words.column('avgWatch'))}</th><td>${htmlCell(watch(reelsWatch.avgWatchMs))}</td></tr>
        </tbody>
      </table>
      <p style="color:#64748b;font-size:12px;margin:8px 2px 0;">${htmlCell(words.say('reportWatchNote'))}</p>
    </div>`;

  const missingInsights = countPostsWithoutInsights(params.posts);

  const postRows = params.posts
    .slice()
    .sort((a, b) => {
      const timestampA = a.timestamp ? Date.parse(a.timestamp) : 0;
      const timestampB = b.timestamp ? Date.parse(b.timestamp) : 0;
      return timestampB - timestampA;
    })
    .map((post) => {
      const windows = summarizePostWindowBreakdown(post);
      const lifetime = totalsFromPostLifetime(post);

      return `<tr>
        <td>${htmlCell(post.id)}</td>
        <td>${htmlCell(post.timestamp ?? '')}</td>
        <td>${htmlCell(post.title ?? '')}</td>
        <td><a href="${htmlCell(post.permalink ?? '')}" target="_blank" rel="noopener noreferrer">${htmlCell(words.say('reportOpen'))}</a></td>
        <td>${htmlCell(post.mediaType ?? '')}</td>
        <td>${htmlCell(post.mediaProductType ?? '')}</td>
        <td>${htmlCell(fmtNumber(lifetime.reach))}</td>
        <td>${htmlCell(fmtNumber(lifetime.views))}</td>
        <td>${htmlCell(fmtNumber(lifetime.engagement))}</td>
        <td>${htmlCell(fmtNumber(lifetime.comments))}</td>
        <td>${htmlCell(isReelPost(post) ? watch(post.metrics?.reelsAvgWatchTime) : '-')}</td>
        <td>${htmlCell(isReelPost(post) ? watch(post.metrics?.reelsVideoViewTotalTime) : '-')}</td>
        <td>${htmlCell(fmtNumber(windows.window24h.views))}</td>
        <td>${htmlCell(fmtNumber(windows.window24h.engagement))}</td>
        <td>${htmlCell(fmtNumber(windows.window24h.comments))}</td>
        <td>${htmlCell(fmtNumber(windows.window7d.views))}</td>
        <td>${htmlCell(fmtNumber(windows.window7d.engagement))}</td>
        <td>${htmlCell(fmtNumber(windows.window7d.comments))}</td>
        <td>${htmlCell(fmtNumber(windows.window30d.views))}</td>
        <td>${htmlCell(fmtNumber(windows.window30d.engagement))}</td>
        <td>${htmlCell(fmtNumber(windows.window30d.comments))}</td>
        <td>${htmlCell(fmtNumber(windows.coverageDays))}</td>
      </tr>`;
    })
    .join('');

  return `<!doctype html>
<html lang="${htmlCell(locale)}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${htmlCell(words.say('reportTitle'))}</title>
  <style>
    :root { color-scheme: light; }
    body { margin: 0; font-family: ui-sans-serif, -apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif; color: #0f172a; background: #f8fafc; }
    .page { max-width: 1280px; margin: 0 auto; padding: 28px 22px 40px; }
    h1 { margin: 0 0 10px; font-size: 28px; letter-spacing: -0.02em; }
    h2 { margin: 26px 0 10px; font-size: 18px; }
    .meta { display: grid; grid-template-columns: repeat(auto-fit,minmax(220px,1fr)); gap: 12px; margin: 10px 0 20px; }
    .meta-card { background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 12px; }
    .meta-card .k { color: #64748b; font-size: 12px; margin-bottom: 6px; }
    .meta-card .v { font-size: 14px; font-weight: 600; }
    .card { background: #ffffff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 14px; overflow: auto; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th, td { border-bottom: 1px solid #e2e8f0; padding: 8px 10px; text-align: left; vertical-align: top; white-space: nowrap; }
    th { background: #f1f5f9; color: #334155; font-weight: 700; position: sticky; top: 0; z-index: 1; }
    tbody tr:nth-child(even) td { background: #fcfdff; }
    a { color: #0369a1; text-decoration: none; }
    @media print {
      body { background: #ffffff; }
      .page { padding: 0; max-width: none; }
      .card { border: none; border-radius: 0; padding: 0; }
      th, td { white-space: normal; }
    }
  </style>
</head>
<body>
  <div class="page">
    <h1>${htmlCell(words.say('reportTitle'))}</h1>
    <div class="meta">
      <div class="meta-card"><div class="k">${htmlCell(words.say('reportPlatform'))}</div><div class="v">${htmlCell(params.platform)}</div></div>
      <div class="meta-card"><div class="k">${htmlCell(words.say('reportAccount'))}</div><div class="v">${htmlCell(params.accountName)}</div></div>
      <div class="meta-card"><div class="k">${htmlCell(words.say('reportGeneratedAt'))}</div><div class="v">${htmlCell(params.generatedAt)}</div></div>
      <div class="meta-card"><div class="k">${htmlCell(words.say('reportAccountRange'))}</div><div class="v">${htmlCell(words.range(params.accountRangeSince, params.accountRangeUntil))}</div></div>
    </div>

    <h2>${htmlCell(words.say('reportAccountOverview'))}</h2>
    <div class="card">
      <table>
        <thead><tr><th>${htmlCell(words.say('reportMetric'))}</th><th>${htmlCell(words.say('reportValue'))}</th></tr></thead>
        <tbody>${accountRows}</tbody>
      </table>
    </div>
${trendSection}
${reelsWatchSection}

    <h2>${htmlCell(words.say('reportPostsLast30Days'))}</h2>
    <div class="card">
      <table>
        <thead>
          <tr>
            <th>${htmlCell(words.column('postId'))}</th>
            <th>${htmlCell(words.column('publishedAt'))}</th>
            <th>${htmlCell(words.column('title'))}</th>
            <th>${htmlCell(words.column('permalink'))}</th>
            <th>${htmlCell(words.column('mediaType'))}</th>
            <th>${htmlCell(words.column('productType'))}</th>
            <th>${htmlCell(words.column('lifetimeReach'))}</th>
            <th>${htmlCell(words.column('lifetimeViews'))}</th>
            <th>${htmlCell(words.column('lifetimeEngagement'))}</th>
            <th>${htmlCell(words.column('lifetimeComments'))}</th>
            <th>${htmlCell(words.column('avgWatch'))}</th>
            <th>${htmlCell(words.column('totalWatch'))}</th>
            <th>${htmlCell(words.column('views24h'))}</th>
            <th>${htmlCell(words.column('engagement24h'))}</th>
            <th>${htmlCell(words.column('comments24h'))}</th>
            <th>${htmlCell(words.column('views7d'))}</th>
            <th>${htmlCell(words.column('engagement7d'))}</th>
            <th>${htmlCell(words.column('comments7d'))}</th>
            <th>${htmlCell(words.column('views30d'))}</th>
            <th>${htmlCell(words.column('engagement30d'))}</th>
            <th>${htmlCell(words.column('comments30d'))}</th>
            <th>${htmlCell(words.column('breakdownDays'))}</th>
          </tr>
        </thead>
        <tbody>${postRows}</tbody>
      </table>
    </div>
    <p style="color:#64748b;font-size:12px;margin:12px 2px 0;">${htmlCell(words.say('reportPostsNoInsights'))}: ${htmlCell(fmtNumber(missingInsights))}</p>
  </div>
</body>
</html>`;
}
