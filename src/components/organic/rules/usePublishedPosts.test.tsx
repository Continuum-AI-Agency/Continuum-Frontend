import { afterAll, afterEach, beforeEach, describe, expect, mock, test } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { firstPostPage, postWindowRange } from '@/components/organic/organic-metrics-utils';
import type { OrganicPost } from '@/lib/schemas/organicMetrics';

type AnalyticsInput = { range: { custom: { from: string; to: string } }; postsLimit: number };

let pages: OrganicPost[][] = [];
const fetchOrganicAnalytics = mock(async (_input: AnalyticsInput) => ({
  posts: pages.shift() ?? [],
}));
mock.module('@/lib/api/organicAnalytics.client', () => ({ fetchOrganicAnalytics }));

const { usePublishedPosts } = await import('./usePublishedPosts');

afterAll(() => mock.restore());

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

function daysAgo(days: number, hour: number): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() - days);
  date.setUTCHours(hour, 0, 0, 0);
  return date.toISOString();
}

const ranges = () => fetchOrganicAnalytics.mock.calls.map(([input]) => input.range.custom);

describe('usePublishedPosts paging', () => {
  beforeEach(() => {
    pages = [];
    fetchOrganicAnalytics.mockClear();
  });
  afterEach(() => cleanup());

  test('a full page stays in its window, ending on its oldest post day', async () => {
    pages = [
      Array.from(
        { length: 25 },
        (_, index) => ({ id: `p${index}`, timestamp: daysAgo(2, index % 24) }) as OrganicPost,
      ),
    ];
    const { result } = renderHook(
      () => usePublishedPosts({ brandId: 'brand-1', accountId: 'account-1' }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.posts).toHaveLength(25));
    expect(result.current.hasMore).toBe(true);

    await act(async () => result.current.loadMore());
    await waitFor(() => expect(fetchOrganicAnalytics).toHaveBeenCalledTimes(2));

    const firstWindow = postWindowRange(0);
    expect(ranges()[1]).toEqual({ from: firstWindow?.from, to: daysAgo(2, 0).slice(0, 10) });
    expect(fetchOrganicAnalytics.mock.calls[1]?.[0].postsLimit).toBe(25);
  });

  test('reads past the 90-day boundaries until a page comes back short', async () => {
    const { result } = renderHook(
      () => usePublishedPosts({ brandId: 'brand-1', accountId: 'account-1' }),
      { wrapper },
    );
    await waitFor(
      () => {
        expect(fetchOrganicAnalytics.mock.calls.length).toBeGreaterThan(1);
        expect(result.current.isLoading).toBe(false);
        expect(result.current.hasMore).toBe(false);
      },
      { timeout: 3_000 },
    );

    const all = ranges();
    expect(all[0]?.to).toBe(firstPostPage().to);
    // The last read is open-ended history, not the last 90-day window.
    expect(all.at(-1)?.from).toBe('2010-10-06');
    expect(result.current.posts).toEqual([]);
  });
});
