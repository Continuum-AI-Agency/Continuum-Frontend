import { describe, expect, it } from 'bun:test';
import type { OrganicGenerationSummary } from '@continuum/contracts';
import { makeCalendarDay } from '@/components/organic/primitives/calendar-utils';
import type { OrganicCalendarDraft } from '@/components/organic/primitives/types';
import type { OrganicMetricsResponse, OrganicPost } from '@/lib/schemas/organicMetrics';
import {
  detectFindings,
  type MonitorInput,
  type MonitorWatch,
  measurePosts,
  plannerToday,
} from './monitorModel';

const NOW = Date.parse('2026-12-22T12:00:00Z');
const TODAY = '2026-12-22';
const CAPTION = 'Our winter roast is back with notes of cocoa orange and toasted hazelnut';

const draft = (id: string, patch: Partial<OrganicCalendarDraft> = {}): OrganicCalendarDraft => ({
  id,
  backendDraftId: `srv-${id}`,
  title: id,
  summary: '',
  timeLabel: '',
  dateLabel: '',
  status: 'draft',
  platforms: ['instagram'],
  format: 'post',
  objective: '',
  captionPreview: `Caption for ${id}`,
  tags: [],
  mediaCount: 0,
  ...patch,
});
const image: OrganicCalendarDraft['publishingAssets'] = [
  { role: 'primary', kind: 'image', storagePath: 'a.png', storageUrl: 'https://cdn.test/a.png' },
];

function planner(
  days: Record<string, OrganicCalendarDraft[]>,
  backlogDrafts: OrganicCalendarDraft[] = [],
) {
  return {
    days: Object.entries(days).map(([id, slots]) => ({ ...makeCalendarDay(id), slots })),
    backlogDrafts,
    selectedTrendIds: [],
    today: TODAY,
  };
}

function detect(watch: MonitorWatch | MonitorWatch[], input: Partial<MonitorInput>) {
  const on = new Set([watch].flat());
  return detectFindings({
    now: NOW,
    planner: null,
    jobs: [],
    accounts: [],
    trends: [],
    isOn: (item) => on.has(item),
    ...input,
  });
}

const post = (
  id: string,
  views: number,
  daysOld: number,
  patch: Partial<OrganicPost> = {},
): OrganicPost => ({
  id,
  timestamp: new Date(NOW - daysOld * 86_400_000).toISOString(),
  mediaType: 'IMAGE',
  metrics: { views },
  ...patch,
});
const usual = [100, 110, 90, 105, 95].map((views, index) => post(`u${index}`, views, 10 + index));

const response = (patch: Partial<OrganicMetricsResponse>) =>
  ({
    platform: 'instagram',
    accountId: 'x',
    range: { preset: 'last_7d', since: '2026-12-15', until: '2026-12-21' },
    metrics: {},
    ...patch,
  }) as OrganicMetricsResponse;
const account = (patch: { kpis?: OrganicMetricsResponse; posts?: OrganicMetricsResponse }) => [
  { platform: 'instagram' as const, accountId: 'ig', ...patch },
];

describe('planner findings', () => {
  it('says nothing about a planner that was not read', () => {
    expect(
      detect(['gaps', 'media', 'planning', 'trends'], { trends: [{ id: 't', title: 'T' }] }),
    ).toEqual([]);
  });

  it('reports runs of two or more empty days, never a single one', () => {
    const [gap, ...rest] = detect('gaps', {
      planner: planner({
        '2026-12-10': [draft('past')],
        '2026-12-23': [draft('a')],
        '2026-12-25': [draft('b')],
        '2026-12-26': [draft('c')],
      }),
    });
    expect(rest).toEqual([]);
    expect(gap).toMatchObject({ from: '2026-12-27', to: '2026-12-29', days: 3, plannedDays: 1 });
  });

  it('suggests replacements only for clearly expired offers on upcoming scheduled posts', () => {
    const captionPreview = 'Offer ends 2026-12-23. Try it today!';
    const plannerData = planner({
      '2026-12-23': [draft('valid', { status: 'scheduled', captionPreview })],
      '2026-12-24': [
        draft('expired', { status: 'scheduled', captionPreview }),
        draft('not-scheduled', { captionPreview }),
        draft('past-event', { status: 'scheduled', captionPreview: 'We opened 2025-04-03.' }),
        draft('invalid', { status: 'scheduled', captionPreview: 'Ends 2026-02-30.' }),
      ],
    });
    expect(detect('outdated', { planner: plannerData })).toMatchObject([
      { kind: 'expired', draft: { id: 'expired' }, deadline: '2026-12-23', dayId: '2026-12-24' },
    ]);
  });

  it.each(['Termina el', 'Acaba em'])('recognizes an explicit deadline after %s', (prefix) => {
    const scheduled = draft('sale', {
      status: 'scheduled',
      captionPreview: `${prefix} 2026-12-22`,
    });
    expect(detect('outdated', { planner: planner({ '2026-12-23': [scheduled] }) })).toHaveLength(1);
  });

  it('flags upcoming written drafts without media, not ones with media or still being made', () => {
    const findings = detect('media', {
      planner: planner({
        '2026-12-23': [
          draft('bare'),
          draft('making', { mediaStage: 'realizing' }),
          draft('done', { publishingAssets: image }),
        ],
        '2027-02-01': [draft('later')],
      }),
    });
    expect(findings.map((finding) => finding.muteKey)).toEqual(['media:srv-bare']);
  });

  it('suggests copy for empty slots and a date for finished drafts', () => {
    const findings = detect('planning', {
      planner: planner({ '2026-12-23': [draft('blank', { captionPreview: '' })] }, [
        draft('ready', { publishingAssets: image }),
        draft('unfinished'),
      ]),
    });
    expect(findings).toMatchObject([
      { kind: 'copy', drafts: [{ id: 'blank' }] },
      { kind: 'ready', drafts: [{ id: 'ready' }], openDay: '2026-12-24' },
    ]);
  });

  it('pairs near duplicates but not the networks of one post', () => {
    const near = [
      draft('one', { captionPreview: CAPTION }),
      draft('two', { captionPreview: `${CAPTION}!` }),
      draft('other', {
        captionPreview: 'Meet the farmers who grow our beans high above the valley',
      }),
    ];
    expect(detect('duplicates', { planner: planner({}, near) })).toMatchObject([
      { draft: { id: 'one' }, other: { id: 'two' }, overlap: 100 },
    ]);
    const grouped = near.map((item) => ({ ...item, groupId: 'g' }));
    expect(detect('duplicates', { planner: planner({}, grouped) })).toEqual([]);
  });

  it('offers a trend only when no draft is linked to it or names it', () => {
    const findings = detect('trends', {
      planner: planner({}, [
        draft('a', { seedTrendId: 't1' }),
        draft('b', { title: 'Cozy Season' }),
      ]),
      trends: [
        { id: 't1', title: 'Latte art' },
        { id: 't2', title: 'cozy season' },
        { id: 't3', title: 'Cold brew' },
      ],
    });
    expect(findings).toMatchObject([{ trend: { id: 't3' }, draftsChecked: 2 }]);
  });
});

describe('failed work', () => {
  const job = (jobId: string, status: string, enqueuedAt: string) =>
    ({ jobId, brandId: 'b', draftId: 'd1', status, enqueuedAt }) as OrganicGenerationSummary;

  it('reads a stored publish failure as its kind', () => {
    const failed = draft('x', { status: 'failed', publishError: '(#4) Application request limit' });
    expect(detect('failed', { planner: planner({ [TODAY]: [failed] }) })).toMatchObject([
      { kind: 'failedDraft', failure: 'rate_limited' },
    ]);
  });

  it('drops a failed job once a later attempt worked', () => {
    const failure = job('j1', 'failed', '2026-12-21T10:00:00Z');
    expect(detect('failed', { jobs: [failure] })).toHaveLength(1);
    const retried = job('j2', 'completed', '2026-12-21T11:00:00Z');
    expect(detect('failed', { jobs: [failure, retried] })).toEqual([]);
  });
});

describe('results', () => {
  it('reports a decline from the two values and ignores zeros and small baselines', () => {
    const comparison = {
      views: { current: 600, previous: 1000, percentageChange: 0 },
      reach: { current: 0, previous: 900, percentageChange: -100 },
      totalInteractions: { current: 5, previous: 20, percentageChange: -75 },
    };
    const [decline, ...rest] = detect('declines', {
      accounts: account({ kpis: response({ comparison }) }),
    });
    expect(rest).toEqual([]);
    expect(decline).toMatchObject({ kind: 'decline', partial: false });
    if (decline?.kind !== 'decline') throw new Error('expected a decline');
    expect(decline.changes.map((item) => item.metric)).toEqual(['views']);
    expect(decline.changes[0]?.change).toBeCloseTo(-40);
  });

  it('judges a post against the others, leaving boosted posts out', () => {
    const rows = measurePosts(
      'instagram',
      [...usual, post('hit', 400, 5), post('ad', 9000, 5, { isBoosted: true })],
      NOW,
    );
    expect(rows.find((row) => row.post.id === 'hit')).toMatchObject({
      baseline: 100,
      peers: 5,
      ratio: 4,
    });
    expect(rows.some((row) => row.post.id === 'ad')).toBe(false);
  });

  it('stays silent without enough posts to compare', () => {
    expect(measurePosts('instagram', [...usual.slice(0, 4), post('hit', 900, 5)], NOW)).toEqual([]);
  });

  it('does not call a young post an underperformer', () => {
    const posts = (young: number) =>
      account({
        posts: response({ posts: [...usual, post('extra', 100, 9), post('low', 10, young)] }),
      });
    expect(detect('outliers', { accounts: posts(1) })).toEqual([]);
    expect(detect('outliers', { accounts: posts(6) })).toMatchObject([
      { id: 'outliers:instagram:low:low' },
    ]);
  });

  it('deduplicates outcomes and respects disabled watches across sources', () => {
    const input: Partial<MonitorInput> = {
      accounts: account({ posts: response({ posts: [...usual, post('hit', 400, 5)] }) }),
      signals: [
        {
          kind: 'outcome',
          platform: 'instagram',
          postId: 'hit',
          date: '2026-12-17',
          label: 'Hit',
          interactions: 300,
          median: 50,
        },
        { kind: 'competitor', label: 'Hold', posts: 6, outliers: 3, lift: 2 },
      ],
    };
    expect(detect(['outliers', 'outcomes'], input)).toMatchObject([
      { kind: 'signal', watch: 'outcomes' },
    ]);
    expect(detect('outliers', input)).toMatchObject([{ kind: 'outlier' }]);
    expect(detect(['outcomes'], input)).toMatchObject([{ kind: 'signal', watch: 'outcomes' }]);
    expect(detect([], input)).toEqual([]);
  });

  it('follows up a planned post once, as an outcome', () => {
    const published = draft('p', { status: 'published', platform_post_id: 'hit' });
    const findings = detect(['outliers', 'outcomes'], {
      planner: planner({ '2026-12-17': [published] }),
      accounts: account({ posts: response({ posts: [...usual, post('hit', 400, 5)] }) }),
    });
    expect(findings).toMatchObject([{ kind: 'outcome', draft: { id: 'p' }, ratio: 4 }]);
  });
});

it('buckets today in the brand zone', () => {
  expect(plannerToday(Date.parse('2026-12-22T03:00:00Z'), 'America/Bogota')).toBe('2026-12-21');
});
it('surfaces a stored interaction drop only when its watch is enabled', () => {
  const input: Partial<MonitorInput> = {
    signals: [
      {
        kind: 'decline',
        since: '2026-12-11',
        until: '2026-12-17',
        posts: 4,
        priorPosts: 4,
        current: 100,
        previous: 180,
      },
    ],
  };
  expect(detect(['declines'], input)).toMatchObject([{ kind: 'signal', watch: 'declines' }]);
  expect(detect(['trends'], input)).toEqual([]);
});
