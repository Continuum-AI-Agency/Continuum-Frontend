// What the monitor can say, worked out from data the app already holds. Every finding carries the
// numbers it stands on; nothing here calls a model, and a check without enough data stays silent.

import {
  type OrganicGenerationSummary,
  type OrganicMetricPlatform,
  type OrganicPerformanceSignal,
  parsePlannerDayId,
  plannerDayIdInZone,
} from '@continuum/contracts';
import { UNSCHEDULED_DAY_ID } from '@/components/organic/primitives/calendar-utils';
import type {
  OrganicCalendarDay,
  OrganicCalendarDraft,
} from '@/components/organic/primitives/types';
import { draftCopyGap, evaluateDraftReadiness } from '@/lib/organic/draftReadiness';
import { groupMemberDrafts } from '@/lib/organic/groupDraft';
import {
  explainPublishFailure,
  type PublishFailureKind,
  readPublishDelivery,
} from '@/lib/organic/publishFailure';
import type { OrganicMetricsResponse, OrganicPost } from '@/lib/schemas/organicMetrics';

/** Every watch a person can switch off, in the order findings are listed. */
export const MONITOR_WATCHES = [
  'failed',
  'outdated',
  'media',
  'gaps',
  'planning',
  'duplicates',
  'declines',
  'outliers',
  'outcomes',
  'trends',
] as const;
export type MonitorWatch = (typeof MONITOR_WATCHES)[number];

const DAY_MS = 86_400_000;
const LOOKAHEAD_DAYS = 7;
const MIN_GAP_DAYS = 2;
const FAILED_LOOKBACK_DAYS = 30;
const FAILED_JOB_LOOKBACK_DAYS = 7;
/** Two captions count as near duplicates when this share of their distinct words is the same. */
const DUPLICATE_OVERLAP = 0.8;
const DUPLICATE_MIN_WORDS = 8;
const DECLINE_RATIO = 0.75;
const DECLINE_MIN_PREVIOUS = 100;
/** A post younger than this is still collecting views, so its number is not yet comparable. */
const SETTLED_DAYS = 3;
const OUTCOME_LOOKBACK_DAYS = 30;
const MIN_PEERS = 5;
const MIN_BASELINE = 50;
const OUTLIER_HIGH = 2;
const OUTLIER_LOW = 0.4;
const MAX_PER_WATCH = 3;

/** Attention metrics, in the order a post or an account is compared on. */
export const MONITOR_METRICS = ['views', 'reach', 'impressions', 'totalInteractions'] as const;
export type MonitorMetric = (typeof MONITOR_METRICS)[number];

export type MetricChange = {
  metric: MonitorMetric;
  current: number;
  previous: number;
  /** Signed percentage, worked out from the two values. */
  change: number;
};

export type PostMeasurement = {
  platform: OrganicMetricPlatform;
  post: OrganicPost;
  metric: MonitorMetric;
  value: number;
  /** Median of the peers, the post itself left out. */
  baseline: number;
  peers: number;
  sameFormat: boolean;
  /** `value / baseline`. */
  ratio: number;
};

type FindingBase = {
  /** This exact observation. New evidence gives a new id, so a dismissal never hides it. */
  id: string;
  /** The subject. "Don't suggest again" silences this, whatever the evidence says later. */
  muteKey: string;
  watch: MonitorWatch;
};

export type MonitorFinding = FindingBase &
  (
    | {
        kind: 'failedDraft';
        draft: OrganicCalendarDraft;
        /** Null when making the post failed, rather than publishing it. */
        failure: PublishFailureKind | null;
      }
    | { kind: 'failedJob'; title: string | null; platform: string | null; at: string }
    | { kind: 'expired'; draft: OrganicCalendarDraft; deadline: string; dayId: string }
    | { kind: 'signal'; signal: OrganicPerformanceSignal }
    | { kind: 'media'; draft: OrganicCalendarDraft; dayId: string }
    | { kind: 'gap'; from: string; to: string; days: number; plannedDays: number }
    | { kind: 'copy'; drafts: OrganicCalendarDraft[]; from: string; to: string }
    | { kind: 'ready'; drafts: OrganicCalendarDraft[]; openDay: string }
    | {
        kind: 'duplicate';
        draft: OrganicCalendarDraft;
        other: OrganicCalendarDraft;
        /** Whole percent of distinct words the two captions share. */
        overlap: number;
      }
    | {
        kind: 'decline';
        platform: OrganicMetricPlatform;
        changes: MetricChange[];
        since: string;
        until: string;
        /** The platform reported a problem with this read, so the numbers may be incomplete. */
        partial: boolean;
      }
    | ({ kind: 'outlier' } & PostMeasurement)
    | ({ kind: 'outcome'; draft: OrganicCalendarDraft } & PostMeasurement)
    | { kind: 'trend'; trend: MonitorTrend; draftsChecked: number }
  );

export type MonitorTrend = { id: string; title: string };

export type PlannerSnapshot = {
  days: readonly OrganicCalendarDay[];
  backlogDrafts: readonly OrganicCalendarDraft[];
  selectedTrendIds: readonly string[];
  /** Today in the zone the planner buckets its days in. */
  today: string;
};

export type AccountReading = {
  platform: OrganicMetricPlatform;
  accountId: string;
  kpis?: OrganicMetricsResponse;
  posts?: OrganicMetricsResponse;
};

export type MonitorInput = {
  now: number;
  /** Null until the planner has this brand's posts: an unread calendar is not an empty one. */
  planner: PlannerSnapshot | null;
  jobs: readonly OrganicGenerationSummary[];
  accounts: readonly AccountReading[];
  trends: readonly MonitorTrend[];
  signals?: readonly OrganicPerformanceSignal[];
  isOn: (watch: MonitorWatch) => boolean;
};

type PlacedDraft = { draft: OrganicCalendarDraft; dayId: string | null };

/** `dayId` moved by `count` calendar days. */
export function shiftDay(dayId: string, count: number): string {
  return new Date(Date.parse(`${dayId}T00:00:00Z`) + count * DAY_MS).toISOString().slice(0, 10);
}

/** Today's planner day. A brand still on the 'UTC' default follows the reader's own zone. */
export function plannerToday(now: number, brandTimeZone?: string | null): string {
  const zone = brandTimeZone === 'UTC' ? null : brandTimeZone;
  const iso = new Date(now).toISOString();
  return plannerDayIdInZone(iso, zone) ?? iso.slice(0, 10);
}

const draftKey = (draft: OrganicCalendarDraft) => draft.backendDraftId ?? draft.id;

function placedDrafts(planner: PlannerSnapshot): PlacedDraft[] {
  const placed = new Map<string, PlacedDraft>();
  for (const day of planner.days) {
    const dayId = day.id === UNSCHEDULED_DAY_ID ? null : day.id;
    for (const draft of day.slots) placed.set(draft.id, { draft, dayId });
  }
  for (const draft of planner.backlogDrafts) {
    if (!placed.has(draft.id)) placed.set(draft.id, { draft, dayId: null });
  }
  return [...placed.values()];
}

const isOpen = ({ draft }: PlacedDraft) => draft.status === 'draft' || draft.status === 'scheduled';

function isWithin(dayId: string | null, from: string, to: string): dayId is string {
  return dayId !== null && dayId >= from && dayId <= to;
}

function findFailures(input: MonitorInput, placed: PlacedDraft[]): MonitorFinding[] {
  const findings: MonitorFinding[] = [];
  const reported = new Set<string>();
  if (input.planner) {
    const oldest = shiftDay(input.planner.today, -FAILED_LOOKBACK_DAYS);
    for (const { draft: card, dayId } of placed) {
      if (dayId !== null && dayId < oldest) continue;
      for (const draft of groupMemberDrafts(card)) {
        const delivery = readPublishDelivery(draft);
        const publishFailed = delivery.state === 'failed';
        if (draft.status !== 'failed' && !publishFailed) continue;
        const key = draftKey(draft);
        reported.add(key);
        const failure = publishFailed
          ? explainPublishFailure(delivery.reason, draft.platforms[0]).kind
          : null;
        findings.push({
          kind: 'failedDraft',
          watch: 'failed',
          id: `failed:${key}:${failure ?? 'generation'}:${draft.updatedAt ?? ''}`,
          muteKey: `failed:${key}`,
          draft,
          failure,
        });
      }
    }
  }

  // Only the newest job per draft counts: a retry that worked settles the failure before it.
  const latest = new Map<string, OrganicGenerationSummary>();
  const startedAt = (job: OrganicGenerationSummary) =>
    Date.parse(job.enqueuedAt ?? job.completedAt ?? '');
  for (const job of input.jobs) {
    const key = job.draftId ?? job.jobId;
    const known = latest.get(key);
    if (!known || startedAt(job) > startedAt(known)) latest.set(key, job);
  }
  for (const [key, job] of latest) {
    const at = startedAt(job);
    if (job.status !== 'failed' || reported.has(key)) continue;
    if (!(input.now - at <= FAILED_JOB_LOOKBACK_DAYS * DAY_MS)) continue;
    findings.push({
      kind: 'failedJob',
      watch: 'failed',
      id: `failed:${key}:${job.jobId}`,
      muteKey: `failed:${key}`,
      title: job.title ?? null,
      platform: job.platform ?? null,
      at: new Date(at).toISOString(),
    });
  }
  return findings;
}

// Only unambiguous written deadlines. A past date on its own can be intentional.
const DEADLINE =
  /(?:^|\s)(?:ends?(?: on)?|expires?(?: on)?|valid (?:until|through)|termina(?: el| em)?|vence(?: el| em)?|hasta el|acaba em|até)\s+(\d{4}-\d{2}-\d{2})\b/iu;

function findExpired(planner: PlannerSnapshot, placed: PlacedDraft[]): MonitorFinding[] {
  const last = shiftDay(planner.today, LOOKAHEAD_DAYS);
  return placed.flatMap(({ draft, dayId }): MonitorFinding[] => {
    if (draft.status !== 'scheduled' || !isWithin(dayId, planner.today, last)) return [];
    const deadline = DEADLINE.exec(draft.captionPreview)?.[1];
    if (!deadline || deadline >= dayId || !parsePlannerDayId(deadline)) return [];
    const muteKey = `outdated:${draftKey(draft)}`;
    return [
      {
        kind: 'expired',
        watch: 'outdated',
        id: [muteKey, deadline, dayId].join(':'),
        muteKey,
        draft,
        deadline,
        dayId,
      },
    ];
  });
}

function findMissingMedia(planner: PlannerSnapshot, placed: PlacedDraft[]): MonitorFinding[] {
  const last = shiftDay(planner.today, LOOKAHEAD_DAYS);
  return placed.flatMap((item): MonitorFinding[] => {
    const { draft, dayId } = item;
    if (!isOpen(item) || !isWithin(dayId, planner.today, last)) return [];
    // A slot nobody has written yet is a planning matter, and media being made is not missing.
    if (draftCopyGap(draft) || draft.mediaStage === 'realizing') return [];
    const missing = evaluateDraftReadiness(draft).blockers.some(
      (issue) => issue.reason === 'media_missing',
    );
    if (!missing) return [];
    const key = draftKey(draft);
    return [
      {
        kind: 'media',
        watch: 'media',
        id: `media:${key}:${dayId}`,
        muteKey: `media:${key}`,
        draft,
        dayId,
      },
    ];
  });
}

/** The days from tomorrow through the lookahead that hold nothing at all. */
function emptyDays(planner: PlannerSnapshot, placed: PlacedDraft[]): string[] {
  const used = new Set(placed.map((item) => item.dayId));
  return Array.from({ length: LOOKAHEAD_DAYS }, (_, index) =>
    shiftDay(planner.today, index + 1),
  ).filter((dayId) => !used.has(dayId));
}

function findGaps(planner: PlannerSnapshot, placed: PlacedDraft[]): MonitorFinding[] {
  const runs: string[][] = [];
  for (const dayId of emptyDays(planner, placed)) {
    const run = runs.at(-1);
    if (run && shiftDay(run.at(-1) as string, 1) === dayId) run.push(dayId);
    else runs.push([dayId]);
  }
  const monthAgo = shiftDay(planner.today, -28);
  const yesterday = shiftDay(planner.today, -1);
  const plannedDays = new Set(
    placed.map((item) => item.dayId).filter((dayId) => isWithin(dayId, monthAgo, yesterday)),
  ).size;
  return runs
    .filter((run) => run.length >= MIN_GAP_DAYS)
    .map((run) => {
      const from = run[0] as string;
      const to = run.at(-1) as string;
      const id = `gaps:${from}:${to}`;
      return {
        kind: 'gap',
        watch: 'gaps',
        id,
        muteKey: id,
        from,
        to,
        days: run.length,
        plannedDays,
      };
    });
}

function findPlanning(planner: PlannerSnapshot, placed: PlacedDraft[]): MonitorFinding[] {
  const findings: MonitorFinding[] = [];
  const last = shiftDay(planner.today, LOOKAHEAD_DAYS);
  const unwritten = placed
    .filter(({ draft, dayId }) => isWithin(dayId, planner.today, last) && draftCopyGap(draft))
    .map(({ draft }) => draft);
  if (unwritten.length > 0) {
    findings.push({
      kind: 'copy',
      watch: 'planning',
      id: `planning:copy:${unwritten.map(draftKey).sort().join(',')}`,
      muteKey: 'planning:copy',
      drafts: unwritten,
      from: planner.today,
      to: last,
    });
  }
  const openDay = emptyDays(planner, placed)[0];
  if (openDay) {
    const ready = placed
      .filter(
        ({ draft, dayId }) =>
          dayId === null &&
          draft.status === 'draft' &&
          !draftCopyGap(draft) &&
          evaluateDraftReadiness(draft).ready,
      )
      .map(({ draft }) => draft);
    if (ready.length > 0) {
      findings.push({
        kind: 'ready',
        watch: 'planning',
        id: `planning:ready:${openDay}:${ready.map(draftKey).sort().join(',')}`,
        muteKey: 'planning:ready',
        drafts: ready,
        openDay,
      });
    }
  }
  return findings;
}

function distinctWords(text: string): Set<string> {
  return new Set(text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? []);
}

/** Share of the two sets' distinct words found in both, 0 to 1. */
export function wordOverlap(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  if (large.size === 0) return 0;
  // The overlap can never pass the size ratio, so most pairs need no counting.
  if (small.size / large.size < DUPLICATE_OVERLAP) return 0;
  let shared = 0;
  for (const word of small) if (large.has(word)) shared += 1;
  return shared / (a.size + b.size - shared);
}

function findDuplicates(planner: PlannerSnapshot, placed: PlacedDraft[]): MonitorFinding[] {
  const candidates = placed
    .filter((item) => isOpen(item) && (item.dayId === null || item.dayId >= planner.today))
    .map(({ draft }) => ({ draft, words: distinctWords(draft.captionPreview) }))
    .filter(({ words }) => words.size >= DUPLICATE_MIN_WORDS);
  const findings: MonitorFinding[] = [];
  const paired = new Set<string>();
  candidates.forEach((first, index) => {
    if (paired.has(first.draft.id)) return;
    for (const second of candidates.slice(index + 1)) {
      if (paired.has(second.draft.id)) continue;
      // One post on several networks is meant to share its words.
      if (first.draft.groupId && first.draft.groupId === second.draft.groupId) continue;
      const overlap = wordOverlap(first.words, second.words);
      if (overlap < DUPLICATE_OVERLAP) continue;
      paired.add(first.draft.id);
      paired.add(second.draft.id);
      const id = `duplicates:${[draftKey(first.draft), draftKey(second.draft)].sort().join(',')}`;
      findings.push({
        kind: 'duplicate',
        watch: 'duplicates',
        id,
        muteKey: id,
        draft: first.draft,
        other: second.draft,
        overlap: Math.floor(overlap * 100),
      });
      return;
    }
  });
  return findings;
}

function findDecline({ platform, accountId, kpis }: AccountReading): MonitorFinding[] {
  const comparison = kpis?.comparison;
  if (!kpis || !comparison) return [];
  const changes = MONITOR_METRICS.flatMap((metric): MetricChange[] => {
    const pair = comparison[metric];
    // A zero on either side is what a failed platform read looks like, so it is not a decline.
    if (!pair || pair.previous < DECLINE_MIN_PREVIOUS || pair.current <= 0) return [];
    if (pair.current > pair.previous * DECLINE_RATIO) return [];
    const change = (pair.current / pair.previous - 1) * 100;
    return [{ metric, current: pair.current, previous: pair.previous, change }];
  });
  if (changes.length === 0) return [];
  // The window rolls daily. One dismissal covers the week, not just that day's window.
  const week = Math.floor(Date.parse(kpis.range.until) / (7 * DAY_MS));
  const muteKey = `declines:${platform}:${accountId}`;
  return [
    {
      kind: 'decline',
      watch: 'declines',
      id: `${muteKey}:${week}`,
      muteKey,
      platform,
      changes,
      since: kpis.range.since,
      until: kpis.range.until,
      partial: (kpis.warnings?.length ?? 0) > 0,
    },
  ];
}

export function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? (sorted[middle] ?? 0)
    : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

const postFormat = (post: OrganicPost) =>
  (post.mediaProductType ?? post.mediaType ?? '').toLowerCase();

type MeasuredPost = PostMeasurement & { settled: boolean };

/**
 * Each organic post against the median of the account's other settled posts, same format when
 * there are enough of them. Boosted posts and trial reels reach people another way, so they are
 * neither judged nor part of the baseline.
 */
export function measurePosts(
  platform: OrganicMetricPlatform,
  posts: readonly OrganicPost[],
  now: number,
): MeasuredPost[] {
  const organic = posts.filter((post) => !post.isBoosted && !post.trial);
  for (const metric of MONITOR_METRICS) {
    const rows = organic.flatMap((post) => {
      const value = post.metrics?.[metric];
      const age = now - Date.parse(post.timestamp ?? '');
      if (!value || value <= 0 || !Number.isFinite(age)) return [];
      return [{ post, value, settled: age >= SETTLED_DAYS * DAY_MS, format: postFormat(post) }];
    });
    if (rows.filter((row) => row.settled).length <= MIN_PEERS) continue;
    return rows.flatMap((row): MeasuredPost[] => {
      const others = rows.filter((peer) => peer.settled && peer.post.id !== row.post.id);
      const alike = others.filter((peer) => row.format && peer.format === row.format);
      const sameFormat = alike.length >= MIN_PEERS;
      const peers = sameFormat ? alike : others;
      const baseline = median(peers.map((peer) => peer.value));
      if (peers.length < MIN_PEERS || baseline < MIN_BASELINE) return [];
      return [
        {
          platform,
          post: row.post,
          metric,
          value: row.value,
          baseline,
          peers: peers.length,
          sameFormat,
          ratio: row.value / baseline,
          settled: row.settled,
        },
      ];
    });
  }
  return [];
}

function findPostResults(input: MonitorInput, placed: PlacedDraft[]): MonitorFinding[] {
  const drafts = new Map<string, OrganicCalendarDraft>();
  for (const { draft: card } of placed) {
    for (const draft of groupMemberDrafts(card)) {
      const delivery = readPublishDelivery(draft);
      const platform = draft.platforms[0];
      if (delivery.state === 'verified' && platform)
        drafts.set(`${platform}:${delivery.postId}`, draft);
    }
  }
  const outcomes: Extract<MonitorFinding, { kind: 'outcome' }>[] = [];
  const outliers: Extract<MonitorFinding, { kind: 'outlier' }>[] = [];
  for (const { platform, posts } of input.accounts) {
    for (const { settled, ...measured } of measurePosts(platform, posts?.posts ?? [], input.now)) {
      const subject = `${platform}:${measured.post.id}`;
      // Keep the cached evidence and its dismissal stable when opening live analytics.
      if (
        input.isOn('outcomes') &&
        input.signals?.some(
          (signal) =>
            signal.kind === 'outcome' &&
            signal.platform === platform &&
            signal.postId === measured.post.id,
        )
      )
        continue;
      const age = input.now - Date.parse(measured.post.timestamp ?? '');
      const draft = drafts.get(subject);
      if (draft && settled && age <= OUTCOME_LOOKBACK_DAYS * DAY_MS && input.isOn('outcomes')) {
        const id = `outcomes:${subject}`;
        outcomes.push({ kind: 'outcome', watch: 'outcomes', id, muteKey: id, draft, ...measured });
        continue;
      }
      // A young post can already be ahead of older ones, but it cannot yet be behind them.
      const high = measured.ratio >= OUTLIER_HIGH;
      const low = settled && measured.ratio <= OUTLIER_LOW;
      if (!(high || low) || !input.isOn('outliers')) continue;
      const muteKey = `outliers:${subject}`;
      outliers.push({
        kind: 'outlier',
        watch: 'outliers',
        id: `${muteKey}:${high ? 'high' : 'low'}`,
        muteKey,
        ...measured,
      });
    }
  }
  const distance = (item: PostMeasurement) => Math.abs(Math.log(item.ratio));
  outliers.sort((a, b) => distance(b) - distance(a));
  outcomes.sort((a, b) => (b.post.timestamp ?? '').localeCompare(a.post.timestamp ?? ''));
  return [...outliers, ...outcomes];
}

function findUnusedTrends(
  planner: PlannerSnapshot,
  placed: PlacedDraft[],
  trends: readonly MonitorTrend[],
): MonitorFinding[] {
  const seeded = new Set(placed.map(({ draft }) => draft.seedTrendId));
  const texts = placed.map(({ draft }) =>
    `${draft.title} ${draft.titleTopic ?? ''} ${draft.captionPreview}`.toLowerCase(),
  );
  const chosen = new Set(planner.selectedTrendIds);
  return trends
    .filter(({ id, title }) => {
      const name = title.trim().toLowerCase();
      return name && !seeded.has(id) && !texts.some((text) => text.includes(name));
    })
    .sort((a, b) => Number(chosen.has(b.id)) - Number(chosen.has(a.id)))
    .map((trend) => {
      const id = `trends:${trend.id}`;
      return {
        kind: 'trend',
        watch: 'trends',
        id,
        muteKey: id,
        trend,
        draftsChecked: placed.length,
      };
    });
}

/**
 * Everything worth raising, by watch priority. `isHidden` is applied before the per-watch cap, so
 * dismissing one finding lets the next one through.
 */
export function detectFindings(
  input: MonitorInput,
  isHidden: (finding: MonitorFinding) => boolean = () => false,
): MonitorFinding[] {
  const { planner, isOn } = input;
  const placed = planner ? placedDrafts(planner) : [];
  const findings: MonitorFinding[] = [];
  if (isOn('failed')) findings.push(...findFailures(input, placed));
  if (planner) {
    if (isOn('outdated')) findings.push(...findExpired(planner, placed));
    if (isOn('media')) findings.push(...findMissingMedia(planner, placed));
    if (isOn('gaps')) findings.push(...findGaps(planner, placed));
    if (isOn('planning')) findings.push(...findPlanning(planner, placed));
    if (isOn('duplicates')) findings.push(...findDuplicates(planner, placed));
  }
  if (isOn('declines')) findings.push(...input.accounts.flatMap(findDecline));
  if (isOn('outliers') || isOn('outcomes')) findings.push(...findPostResults(input, placed));

  for (const signal of input.signals ?? []) {
    if (signal.kind === 'decline') {
      if (
        isOn('declines') &&
        !findings.some((f) => f.kind === 'decline' && f.platform === 'instagram')
      ) {
        const muteKey = 'declines:instagram:published';
        findings.push({
          kind: 'signal',
          watch: 'declines',
          id: muteKey + ':' + Math.floor(Date.parse(signal.until) / (7 * DAY_MS)),
          muteKey,
          signal,
        });
      }
    } else if (signal.kind === 'competitor') {
      if (!isOn('trends')) continue;
      const muteKey = `competitor:${signal.label}`;
      const id = [muteKey, signal.posts, signal.outliers].join(':');
      if (!findings.some((item) => item.id === id))
        findings.push({ kind: 'signal', watch: 'trends', id, muteKey, signal });
    } else if (isOn('outcomes')) {
      const id = ['outcomes', signal.platform, signal.postId].join(':');
      findings.push({ kind: 'signal', watch: 'outcomes', id, muteKey: id, signal });
    }
  }
  if (planner && isOn('trends')) findings.push(...findUnusedTrends(planner, placed, input.trends));
  const visible = findings.filter((finding) => !isHidden(finding));
  return MONITOR_WATCHES.flatMap((watch) =>
    visible.filter((finding) => finding.watch === watch).slice(0, MAX_PER_WATCH),
  );
}
