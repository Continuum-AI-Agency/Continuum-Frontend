// A finding as words: what was observed, what is only inferred from it, the request it prepares,
// and the references that let a person check it.

import { plannerDayIdInZone } from '@continuum/contracts';
import type { useTranslations } from 'next-intl';
import type { OrganicCalendarDraft } from '@/components/organic/primitives/types';
import type { AgentMentionReference, AgentMentionSuggestion } from '@/lib/agent-references';
import { intlNumberLocale } from '@/lib/format/numberLocale';
import { organicPlatformLabel } from '@/lib/organic/platforms';
import { PUBLISH_FAILURE_COPY } from '@/lib/organic/publishFailure';
import type { OrganicPost } from '@/lib/schemas/organicMetrics';
import type {
  MetricChange,
  MonitorFinding,
  MonitorMetric,
  MonitorWatch,
  PostMeasurement,
} from './monitorModel';

type Translate = ReturnType<typeof useTranslations<'organic'>>;

export const WATCH_LABELS = {
  failed: 'monitorWatchFailed',
  outdated: 'monitorWatchOutdated',
  media: 'monitorWatchMedia',
  gaps: 'monitorWatchGaps',
  planning: 'monitorWatchPlanning',
  duplicates: 'monitorWatchDuplicates',
  declines: 'monitorWatchDeclines',
  outliers: 'monitorWatchOutliers',
  outcomes: 'monitorWatchOutcomes',
  trends: 'monitorWatchTrends',
} as const satisfies Record<MonitorWatch, string>;

const METRIC_LABELS = {
  views: 'monitorMetricViews',
  reach: 'monitorMetricReach',
  impressions: 'monitorMetricImpressions',
  totalInteractions: 'monitorMetricInteractions',
} as const satisfies Record<MonitorMetric, string>;

export type FindingView = {
  title: string;
  action?: string;
  /** Measured or read directly from the brand's data. */
  observed: string;
  /** A possible reading of it. Absent when there is nothing to infer. */
  inferred?: string;
  /** What Act puts in the composer. */
  request: string;
  references: AgentMentionSuggestion[];
  /** Drafts to open in the planner. */
  drafts: { id: string; name: string }[];
  /** The published post itself. */
  permalink?: string;
};

const MAX_REFERENCES = 5;
const NEAR_BASELINE = 0.15;

function suggestion(
  reference: Omit<AgentMentionReference, 'source'>,
  group: string,
): AgentMentionSuggestion {
  const full: AgentMentionReference = { ...reference, source: 'organic' };
  return {
    key: `${full.type}:${full.id}`,
    label: full.label,
    type: full.type,
    source: full.source,
    group,
    reference: full,
  };
}

function shorten(text: string, max = 60): string {
  const line = text.replace(/\s+/g, ' ').trim();
  return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line;
}

export function presentFinding(finding: MonitorFinding, t: Translate, locale: string): FindingView {
  const number = (value: number) =>
    new Intl.NumberFormat(intlNumberLocale(locale), { maximumFractionDigits: 0 }).format(value);
  const ratio = (value: number) =>
    new Intl.NumberFormat(intlNumberLocale(locale), { maximumFractionDigits: 1 }).format(value);
  const list = (items: string[]) =>
    new Intl.ListFormat(locale, { type: 'conjunction' }).format(items);
  // Day ids name a calendar day, so they are printed in UTC whatever the reader's zone.
  const day = (dayId: string) => {
    const date = new Date(`${dayId.slice(0, 10)}T00:00:00Z`);
    if (Number.isNaN(date.getTime())) return dayId;
    return new Intl.DateTimeFormat(locale, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    }).format(date);
  };

  const nameOf = (draft: OrganicCalendarDraft) =>
    shorten(draft.title || draft.captionPreview || draft.summary) || t('monitorUntitled');
  const postName = (post: OrganicPost) =>
    shorten(post.title || post.caption || '') || t('monitorUntitledPost');

  // Only a saved draft can be looked up by the agent; an unsaved one is named in the text alone.
  const draftReferences = (drafts: OrganicCalendarDraft[]) =>
    drafts.slice(0, MAX_REFERENCES).flatMap((draft) =>
      draft.backendDraftId
        ? [
            suggestion(
              {
                id: draft.backendDraftId,
                type: 'draft',
                label: nameOf(draft),
                metadata: {
                  draftId: draft.backendDraftId,
                  backendDraftId: draft.backendDraftId,
                  status: draft.status,
                  platforms: draft.platforms,
                  format: draft.format,
                  captionPreview: draft.captionPreview.slice(0, 240),
                },
              },
              'Drafts',
            ),
          ]
        : [],
    );
  const draftLinks = (drafts: OrganicCalendarDraft[]) =>
    drafts
      .slice(0, 2)
      .map((draft) => ({ id: draft.backendDraftId ?? draft.id, name: nameOf(draft) }));
  const aboutDrafts = (drafts: OrganicCalendarDraft[]) => ({
    references: draftReferences(drafts),
    drafts: draftLinks(drafts),
  });
  const names = (drafts: OrganicCalendarDraft[]) =>
    list(drafts.slice(0, MAX_REFERENCES).map((draft) => `“${nameOf(draft)}”`));

  const postReference = (platform: string, post: OrganicPost) =>
    suggestion(
      {
        id: post.id,
        type: 'organic_post',
        label: postName(post),
        metadata: {
          platform,
          publishedAt: post.timestamp,
          mediaType: post.mediaType,
          permalink: post.permalink,
        },
      },
      'Published',
    );
  const measured = (item: PostMeasurement) =>
    t(item.sameFormat ? 'monitorMeasuredFormat' : 'monitorMeasured', {
      value: number(item.value),
      metric: t(METRIC_LABELS[item.metric]),
      baseline: number(item.baseline),
      ratio: ratio(item.ratio),
      peers: item.peers,
    });
  const published = (post: OrganicPost) => {
    const dayId = plannerDayIdInZone(post.timestamp ?? '');
    return dayId ? t('monitorPublishedOn', { day: day(dayId) }) : '';
  };
  const aboutPost = (item: PostMeasurement) => ({
    references: [postReference(item.platform, item.post)],
    permalink: item.post.permalink?.startsWith('https://') ? item.post.permalink : undefined,
  });
  const withEvidence = (request: string, observed: string, permalink?: string) =>
    [request, t('monitorEvidence', { observed }), permalink].filter(Boolean).join(' ');

  switch (finding.kind) {
    case 'failedDraft': {
      const name = nameOf(finding.draft);
      const observed = finding.failure
        ? t('monitorFailedPublish', { reason: t(PUBLISH_FAILURE_COPY[finding.failure][0]) })
        : t('monitorFailedCreate');
      return {
        title: t('monitorFailedTitle', { name }),
        observed,
        request: withEvidence(t('monitorFailedRequest', { name }), observed),
        ...aboutDrafts([finding.draft]),
      };
    }
    case 'failedJob': {
      const name = shorten(finding.title ?? '') || t('monitorUntitled');
      const observed = t('monitorJobObserved', {
        day: day(plannerDayIdInZone(finding.at) ?? finding.at),
      });
      return {
        title: t('monitorFailedTitle', { name }),
        observed,
        request: withEvidence(t('monitorFailedRequest', { name }), observed),
        references: [],
        drafts: [],
      };
    }
    case 'expired': {
      const name = nameOf(finding.draft);
      const observed = t('monitorExpiredObserved', {
        deadline: day(finding.deadline),
        day: day(finding.dayId),
      });
      return {
        title: t('monitorExpiredTitle', { name }),
        action: t('monitorReplace'),
        observed,
        request: withEvidence(t('monitorExpiredRequest', { name }), observed),
        ...aboutDrafts([finding.draft]),
      };
    }
    case 'signal': {
      const { signal } = finding;
      if (signal.kind === 'decline') {
        const platform = organicPlatformLabel('instagram');
        const observed = t('monitorPostDecline', {
          from: day(signal.since),
          to: day(signal.until),
          current: ratio(signal.current),
          previous: ratio(signal.previous),
          posts: signal.posts,
          prior: signal.priorPosts,
        });
        return {
          title: t('monitorDeclineTitle', { platform }),
          action: t('monitorInvestigate'),
          observed,
          inferred: t('monitorDeclineInferred'),
          request: withEvidence(t('monitorDeclineRequest', { platform }), observed),
          references: [],
          drafts: [],
        };
      }
      const name = shorten(signal.label) || t('monitorUntitledPost');
      if (signal.kind === 'competitor') {
        const observed = t('monitorCompetitorObserved', {
          outliers: signal.outliers,
          posts: signal.posts,
          lift: ratio(signal.lift),
        });
        return {
          title: t('monitorCompetitorTitle', { name }),
          action: t('monitorRespond'),
          observed,
          request: withEvidence(t('monitorCompetitorRequest', { name }), observed),
          references: [],
          drafts: [],
        };
      }
      const platform = organicPlatformLabel(signal.platform);
      const high = signal.interactions > signal.median;
      const observed = t('monitorBrandObserved', {
        day: day(signal.date),
        current: number(signal.interactions),
        median: ratio(signal.median),
      });
      return {
        title: t('monitorOutcomeTitle', { name, platform, result: high ? 'above' : 'below' }),
        action: t(high ? 'monitorVariations' : 'monitorReview'),
        observed,
        request: withEvidence(
          t(high ? 'monitorOutlierHighRequest' : 'monitorOutlierLowRequest', { name, platform }),
          observed,
        ),
        references: [
          postReference(signal.platform, {
            id: signal.postId,
            title: name,
            timestamp: signal.date,
          }),
        ],
        drafts: [],
      };
    }
    case 'media': {
      const name = nameOf(finding.draft);
      const observed = t('monitorMediaObserved', { day: day(finding.dayId) });
      return {
        title: t('monitorMediaTitle', { name }),
        observed,
        request: withEvidence(t('monitorMediaRequest', { name }), observed),
        ...aboutDrafts([finding.draft]),
      };
    }
    case 'gap': {
      const range = { from: day(finding.from), to: day(finding.to) };
      const observed = t('monitorGapObserved', {
        days: finding.days,
        planned: finding.plannedDays,
      });
      return {
        title: t('monitorGapTitle', range),
        action: t('monitorFill'),
        observed,
        request: withEvidence(t('monitorGapRequest', range), observed),
        references: [],
        drafts: [],
      };
    }
    case 'copy': {
      const observed = t('monitorCopyObserved', { from: day(finding.from), to: day(finding.to) });
      return {
        title: t('monitorCopyTitle', { count: finding.drafts.length }),
        observed,
        request: withEvidence(t('monitorCopyRequest', { names: names(finding.drafts) }), observed),
        ...aboutDrafts(finding.drafts),
      };
    }
    case 'ready': {
      const openDay = day(finding.openDay);
      const observed = t('monitorReadyObserved', { day: openDay });
      return {
        title: t('monitorReadyTitle', { count: finding.drafts.length }),
        observed,
        request: withEvidence(
          t('monitorReadyRequest', { names: names(finding.drafts), day: openDay }),
          observed,
        ),
        ...aboutDrafts(finding.drafts),
      };
    }
    case 'duplicate': {
      const pair = { first: nameOf(finding.draft), second: nameOf(finding.other) };
      const observed = t('monitorDuplicateObserved', { overlap: finding.overlap });
      return {
        title: t('monitorDuplicateTitle', pair),
        observed,
        inferred: t('monitorDuplicateInferred'),
        request: withEvidence(t('monitorDuplicateRequest', pair), observed),
        ...aboutDrafts([finding.draft, finding.other]),
      };
    }
    case 'decline': {
      const platform = organicPlatformLabel(finding.platform);
      const change = (item: MetricChange) =>
        t('monitorDeclineMetric', {
          metric: t(METRIC_LABELS[item.metric]),
          change: number(Math.abs(item.change)),
          current: number(item.current),
          previous: number(item.previous),
        });
      const observed = [
        t('monitorDeclineObserved', {
          from: day(finding.since),
          to: day(finding.until),
          changes: list(finding.changes.map(change)),
        }),
        ...(finding.partial ? [t('monitorDeclinePartial')] : []),
      ].join(' ');
      return {
        title: t('monitorDeclineTitle', { platform }),
        action: t('monitorInvestigate'),
        observed,
        inferred: t('monitorDeclineInferred'),
        request: withEvidence(t('monitorDeclineRequest', { platform }), observed),
        references: finding.changes.map((item) =>
          suggestion(
            {
              id: `monitor:${finding.platform}:${item.metric}:${finding.since}:${finding.until}`,
              type: 'organic_insight',
              label: `${platform} · ${t(METRIC_LABELS[item.metric])}`,
              metadata: {
                source: 'monitor',
                metric: item.metric,
                value: item.current,
                delta: `${item.change.toFixed(1)}%`,
                text: change(item),
                platform: finding.platform,
                windowStart: finding.since,
                windowEnd: finding.until,
              },
            },
            'KPIs',
          ),
        ),
        drafts: [],
      };
    }
    case 'outlier': {
      const high = finding.ratio > 1;
      const name = postName(finding.post);
      const platform = organicPlatformLabel(finding.platform);
      const observed = [measured(finding), published(finding.post)].filter(Boolean).join(' ');
      const about = aboutPost(finding);
      return {
        action: t(high ? 'monitorVariations' : 'monitorReview'),
        title: t(high ? 'monitorOutlierHighTitle' : 'monitorOutlierLowTitle', { name, platform }),
        observed,
        inferred: t(high ? 'monitorOutlierHighInferred' : 'monitorOutlierLowInferred'),
        request: withEvidence(
          t(high ? 'monitorOutlierHighRequest' : 'monitorOutlierLowRequest', { name, platform }),
          observed,
          about.permalink,
        ),
        ...about,
        drafts: [],
      };
    }
    case 'outcome': {
      const name = nameOf(finding.draft);
      const platform = organicPlatformLabel(finding.platform);
      const result =
        Math.abs(finding.ratio - 1) <= NEAR_BASELINE
          ? 'near'
          : finding.ratio > 1
            ? 'above'
            : 'below';
      const observed = [measured(finding), published(finding.post)].filter(Boolean).join(' ');
      const about = aboutPost(finding);
      const drafts = aboutDrafts([finding.draft]);
      return {
        title: t('monitorOutcomeTitle', { name, platform, result }),
        action: t(result === 'above' ? 'monitorVariations' : 'monitorReview'),
        observed,
        inferred: t('monitorOutcomeInferred', { result }),
        request: withEvidence(
          result === 'above'
            ? t('monitorOutlierHighRequest', { name, platform })
            : t('monitorOutcomeRequest', { name, platform, result }),
          observed,
          about.permalink,
        ),
        ...about,
        references: [...drafts.references, ...about.references],
        drafts: drafts.drafts,
      };
    }
    case 'trend': {
      const name = finding.trend.title;
      const observed = t('monitorTrendObserved', { count: finding.draftsChecked });
      return {
        title: t('monitorTrendTitle', { name }),
        observed,
        inferred: t('monitorTrendInferred'),
        request: withEvidence(t('monitorTrendRequest', { name }), observed),
        references: [suggestion({ id: finding.trend.id, type: 'trend', label: name }, 'Trends')],
        drafts: [],
      };
    }
  }
}
