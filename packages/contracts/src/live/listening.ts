// Continuum Live V3 — lane listening: F36 Escucha en vivo. HTTP shapes and payloads for this lane (owned by the lane).
//
// One feed of what is being said about the brand and the competition, newest first, each item
// coloured by the sentiment the listening classifier stored for it:
//   - mentions of the brand, its tracked competitors and its custom keywords (the Trends+ listening
//     store behind listening_manage feed), and
//   - the comments and mentions on the brand's own Instagram account (organic_inbox_list).
// A reply is never sent from here: `POST reply` files ONE proposed Action in the inbox
// (organic_inbox_reply) and a person approves it there. Direct messages are private and never part
// of this feed.

import { z } from 'zod';
import {
  listeningPlatformSchema,
  listeningSentimentSchema,
  listeningTagSchema,
} from '../trends/listening';
import { liveInboxActionSchema } from './actions';

export const LIVE_LISTENING_HTTP_PATHS = {
  /** GET ?brandId=&sentiment=&scope=&limit=&locale= → LiveListeningFeedResponse. */
  feed: '/api/live/listening/feed',
  /** POST {brandId, inboxId, kind, message} → LiveListeningReplyResponse. Files a proposal only. */
  reply: '/api/live/listening/reply',
} as const;

/** The catalog type of the feed module. */
export const LIVE_LISTENING_FEED_TYPE = 'listening-live';

export const LIVE_LISTENING_DEFAULT_LIMIT = 50;
export const LIVE_LISTENING_MAX_LIMIT = 100;
export const LIVE_LISTENING_MAX_REPLY_CHARS = 2000;
/** How often an open feed is read again (the existing Live refresh pattern: a poll, no socket). */
export const LIVE_LISTENING_REFRESH_MS = 60_000;

/** Whose side the mention is on: the brand's own name or account, a tracked competitor, or a keyword. */
export const liveListeningScopeSchema = z.enum(['brand', 'competitor', 'custom']);
export type LiveListeningScope = z.infer<typeof liveListeningScopeSchema>;

export const liveListeningOriginSchema = z.enum(['listening', 'inbox']);
export type LiveListeningOrigin = z.infer<typeof liveListeningOriginSchema>;

/** The inbox kinds the feed carries (a DM is private, never listed). */
export const liveListeningReplyKindSchema = z.enum(['comment', 'mention']);
export type LiveListeningReplyKind = z.infer<typeof liveListeningReplyKindSchema>;

export const liveListeningItemSchema = z.object({
  /** `l:<mention id>` (listening) or `i:<inbox id>` (the Instagram inbox). */
  id: z.string().min(1),
  origin: liveListeningOriginSchema,
  platform: listeningPlatformSchema,
  scope: liveListeningScopeSchema,
  /** The keyword that found it (a competitor's name for a competitor mention); null for the inbox. */
  keyword: z.string().nullable(),
  author: z.string().nullable(),
  title: z.string().nullable(),
  text: z.string().nullable(),
  url: z.string().nullable(),
  /** ISO time it was published; null when the source gave none (such an item sorts last). */
  at: z.string().nullable(),
  /** What the classifier stored; null for an item nobody scored (every inbox item). */
  sentiment: listeningSentimentSchema.nullable(),
  tags: z.array(listeningTagSchema),
  /** Present when a reply can be proposed for it. */
  reply: z.object({ inboxId: z.string().min(1), kind: liveListeningReplyKindSchema }).nullable(),
});
export type LiveListeningItem = z.infer<typeof liveListeningItemSchema>;

export const liveListeningSourceStateSchema = z.object({
  origin: liveListeningOriginSchema,
  status: z.enum(['ok', 'empty', 'unavailable']),
  count: z.number().int().nonnegative(),
  /** Why a source has nothing (no keywords yet, no account linked, the read failed). */
  reason: z.string().optional(),
});
export type LiveListeningSourceState = z.infer<typeof liveListeningSourceStateSchema>;

export const liveListeningCountsSchema = z.object({
  positive: z.number().int().nonnegative(),
  neutral: z.number().int().nonnegative(),
  negative: z.number().int().nonnegative(),
  unscored: z.number().int().nonnegative(),
});
export type LiveListeningCounts = z.infer<typeof liveListeningCountsSchema>;

export const liveListeningFeedQuerySchema = z.object({
  brandId: z.string().uuid(),
  sentiment: listeningSentimentSchema.optional(),
  scope: liveListeningScopeSchema.optional(),
  limit: z.coerce.number().int().min(1).max(LIVE_LISTENING_MAX_LIMIT).optional(),
  locale: z.enum(['es', 'en']).optional(),
});
export type LiveListeningFeedQuery = z.infer<typeof liveListeningFeedQuerySchema>;

export const liveListeningFeedResponseSchema = z.object({
  brandId: z.string().uuid(),
  /** Newest first. */
  items: z.array(liveListeningItemSchema),
  /** Items that match the filters, before the limit. */
  matching: z.number().int().nonnegative(),
  /** Sentiment counts over everything that matches the scope filter (not the sentiment filter). */
  counts: liveListeningCountsSchema,
  sources: z.array(liveListeningSourceStateSchema),
  keywords: z.array(z.object({ keyword: z.string(), kind: liveListeningScopeSchema })),
  /** When the listening store last fetched; null when it never did. */
  lastFetchedAt: z.string().nullable(),
  readAt: z.string(),
});
export type LiveListeningFeedResponse = z.infer<typeof liveListeningFeedResponseSchema>;

export const liveListeningReplyRequestSchema = z.object({
  brandId: z.string().uuid(),
  inboxId: z.string().min(1).max(256),
  kind: liveListeningReplyKindSchema,
  message: z.string().trim().min(1).max(LIVE_LISTENING_MAX_REPLY_CHARS),
  locale: z.enum(['es', 'en']).optional(),
});
export type LiveListeningReplyRequest = z.infer<typeof liveListeningReplyRequestSchema>;

export const liveListeningReplyResponseSchema = z.object({ action: liveInboxActionSchema });
export type LiveListeningReplyResponse = z.infer<typeof liveListeningReplyResponseSchema>;
