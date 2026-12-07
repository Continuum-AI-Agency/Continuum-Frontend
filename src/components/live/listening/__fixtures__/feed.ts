// Shape fixtures for the listening feed (invented data: the Frontend repo is public). The real feed
// is proven on the Backend bench against real beta brands; these only fix the shapes the renderer
// draws, validated by the same contract schema the Backend answers with.

import { type LiveListeningFeedResponse, liveListeningFeedResponseSchema } from '../contract';

export const SYNTHETIC_BRAND_ID = '00000000-0000-4000-8000-000000000001';
export const SYNTHETIC_NOW = Date.parse('2026-12-03T12:00:00.000Z');

const hoursAgo = (hours: number) => new Date(SYNTHETIC_NOW - hours * 3_600_000).toISOString();

const base = {
  keyword: null,
  title: null,
  url: null,
  tags: [] as LiveListeningFeedResponse['items'][number]['tags'],
  reply: null,
};

export const SYNTHETIC_FEED: LiveListeningFeedResponse = liveListeningFeedResponseSchema.parse({
  brandId: SYNTHETIC_BRAND_ID,
  items: [
    {
      ...base,
      id: 'i:synthetic-comment-1',
      origin: 'inbox',
      platform: 'instagram',
      scope: 'brand',
      author: 'author_one',
      text: 'Synthetic comment on Brand A’s post.',
      at: hoursAgo(1),
      sentiment: null,
      reply: { inboxId: 'synthetic-comment-1', kind: 'comment' },
    },
    {
      ...base,
      id: 'l:00000000-0000-4000-8000-0000000000a1',
      origin: 'listening',
      platform: 'reddit',
      scope: 'competitor',
      keyword: 'competitor b',
      author: 'author_two',
      title: 'Synthetic thread title',
      text: 'Synthetic complaint about Competitor B.',
      url: 'https://example.com/thread/1',
      at: hoursAgo(3),
      sentiment: 'negative',
      tags: ['competitor_mention', 'complaint'],
    },
    {
      ...base,
      id: 'l:00000000-0000-4000-8000-0000000000a2',
      origin: 'listening',
      platform: 'web',
      scope: 'brand',
      keyword: 'brand a',
      author: null,
      text: 'Synthetic praise for Brand A.',
      url: 'https://example.com/article/2',
      at: hoursAgo(8),
      sentiment: 'positive',
      tags: ['brand_mention', 'praise'],
    },
    {
      ...base,
      id: 'l:00000000-0000-4000-8000-0000000000a3',
      origin: 'listening',
      platform: 'news',
      scope: 'custom',
      keyword: 'keyword c',
      author: 'author_three',
      text: 'Synthetic neutral mention.',
      url: 'javascript:alert(1)',
      at: null,
      sentiment: 'neutral',
    },
  ],
  matching: 4,
  counts: { positive: 1, neutral: 1, negative: 1, unscored: 1 },
  sources: [
    { origin: 'listening', status: 'ok', count: 3 },
    { origin: 'inbox', status: 'ok', count: 1 },
  ],
  keywords: [
    { keyword: 'brand a', kind: 'brand' },
    { keyword: 'competitor b', kind: 'competitor' },
  ],
  lastFetchedAt: hoursAgo(2),
  readAt: hoursAgo(0),
});

export const UNAVAILABLE_FEED: LiveListeningFeedResponse = liveListeningFeedResponseSchema.parse({
  brandId: SYNTHETIC_BRAND_ID,
  items: [],
  matching: 0,
  counts: { positive: 0, neutral: 0, negative: 0, unscored: 0 },
  sources: [
    { origin: 'listening', status: 'unavailable', count: 0, reason: 'Synthetic reason one.' },
    { origin: 'inbox', status: 'unavailable', count: 0, reason: 'Synthetic reason two.' },
  ],
  keywords: [],
  lastFetchedAt: null,
  readAt: hoursAgo(0),
});
