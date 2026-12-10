'use client';

// The brand's published posts, for choosing which ones a rule watches.
//
// Reuses the analytics read the metrics tab already makes, with scope 'posts'.
// Nothing new is fetched from Instagram and no permission is added: the
// thumbnails, captions and dates a picker needs are already crossing the wire
// for the dashboard.
//
// Decisions worth knowing before changing this file:
// - 25 posts per request is the route's own ceiling. Asking for more is rejected
//   before the request reaches Instagram, which is how the picker first appeared
//   broken. More than 25 therefore has to come from more requests, not a bigger
//   one — a client who posts often would otherwise be unable to point a rule at
//   anything older than a couple of weeks.
// - The pages come from the metrics gallery's own cursor (firstPostPage /
//   nextPostPage), so the picker and the gallery read the same history: a full
//   page stays in its window ending on its oldest post's day, and past the 90-day
//   boundaries the read is open-ended until a page comes back short. Reading one
//   page per window instead dropped everything past a window's newest 25 posts and
//   everything older than 90 days.
// - Ids are de-duplicated on the way out: a full page's next read starts on its
//   oldest post's day, so that day's posts come back twice.
// - An empty page advances by itself. The first window is only the last seven
//   days, so an account that posted nine days ago opens to an empty grid and a
//   button — "show me my posts" must not require clicking past windows that hold
//   nothing. An account with no posts at all reads each window and the history
//   once, then stops.
// - The account id must be the METRICS `integrationAccountId`, which is what the
//   analytics route resolves posts by. The publisher's own account id is a
//   different identifier for the same account: passing it is accepted, returns
//   nothing, and reads as "this account has no posts".
// - A refresh that bypasses the cache is offered, not automatic. The analytics
//   read is cached upstream, so a post published minutes ago — or a window read
//   while a token was briefly dead — stays missing until someone asks again.
//   Forcing it on every open would spend an Instagram call each time the tab is
//   visited to learn nothing.
// - Published posts do not change, so this is kept fresh far longer than the
//   rules are. Re-fetching on every visit spends an Instagram call to learn
//   nothing.

import { useInfiniteQuery } from '@tanstack/react-query';
import React from 'react';
import {
  firstPostPage,
  nextPostPage,
  POST_PAGE_LIMIT,
  type PostPageCursor,
  postPageRange,
} from '@/components/organic/organic-metrics-utils';
import { fetchOrganicAnalytics } from '@/lib/api/organicAnalytics.client';
import type { OrganicPost } from '@/lib/schemas/organicMetrics';

const STALE_TIME = 15 * 60_000;

interface PostPage {
  posts: OrganicPost[];
  cursor: PostPageCursor;
}

export interface PublishedPosts {
  posts: OrganicPost[];
  /** Re-read past the upstream cache. */
  refresh: () => void;
  isRefreshing: boolean;
  /** False when no account was named, which is a different problem from an empty account. */
  hasAccount: boolean;
  isLoading: boolean;
  isError: boolean;
  hasMore: boolean;
  isLoadingMore: boolean;
  loadMore: () => void;
}

function dedupeById(posts: OrganicPost[]): OrganicPost[] {
  const seen = new Set<string>();
  return posts.filter((post) => {
    if (seen.has(post.id)) return false;
    seen.add(post.id);
    return true;
  });
}

export function usePublishedPosts(input: {
  brandId: string | null;
  accountId: string | null;
  enabled?: boolean;
}): PublishedPosts {
  const { brandId, accountId, enabled = true } = input;

  const [force, setForce] = React.useState(0);

  const query = useInfiniteQuery<PostPage>({
    queryKey: ['comment-rules', 'published-posts', brandId ?? 'none', accountId ?? 'none', force],
    enabled: enabled && brandId !== null && accountId !== null,
    staleTime: STALE_TIME,
    retry: 1,
    initialPageParam: firstPostPage(),
    queryFn: async ({ pageParam }) => {
      const cursor = pageParam as PostPageCursor;
      const result = await fetchOrganicAnalytics({
        brandId: brandId as string,
        integrationAccountId: accountId as string,
        platform: 'instagram',
        range: { preset: 'custom', custom: postPageRange(cursor) },
        scope: 'posts',
        postsLimit: POST_PAGE_LIMIT,
        forceRefresh: force > 0,
      });
      return { posts: result?.posts ?? [], cursor };
    },
    getNextPageParam: (last) => nextPostPage(last.cursor, last.posts) ?? undefined,
  });

  const posts = dedupeById((query.data?.pages ?? []).flatMap((page) => page.posts));

  const { isFetching, hasNextPage, fetchNextPage } = query;
  // The page count is a dependency because a page that answers before the fetching
  // state renders leaves every other dependency unchanged, and the walk would stall.
  const pageCount = query.data?.pages.length ?? 0;
  // biome-ignore lint/correctness/useExhaustiveDependencies: pageCount re-runs the walk after a page that landed without a visible fetching state
  React.useEffect(() => {
    if (posts.length === 0 && hasNextPage && !isFetching) void fetchNextPage();
  }, [pageCount, posts.length, hasNextPage, isFetching, fetchNextPage]);

  return {
    posts,
    hasAccount: accountId !== null,
    refresh: () => setForce((n) => n + 1),
    isRefreshing: force > 0 && query.isFetching,
    // Still "loading" while windows are being skipped: nothing has been found
    // yet, so an empty grid would be a wrong answer rather than a slow one.
    isLoading: query.isLoading || (posts.length === 0 && query.hasNextPage),
    isError: query.isError,
    hasMore: query.hasNextPage,
    isLoadingMore: query.isFetchingNextPage,
    loadMore: () => {
      void query.fetchNextPage();
    },
  };
}
