'use client';

import type { InspirationSort, OrganicPostPlatform } from '@continuum/contracts';
import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useMemo, useState } from 'react';
import { localizeCompetitorCopy } from '@/i18n/competitorCopy';

import { useInstagramCompetitorSearch, useInstagramPosts } from '@/lib/api/competitorSpy';
import { type InstagramLookupErrorKind, instagramLookupErrorKind } from '@/lib/api/errors';
import { cn } from '@/lib/utils';
import { FilterablePostGrid } from './CompetitorPostGrid';
import { CompetitorSearchBar } from './CompetitorSearchBar';
import { type CompetitorPostView, searchResultToViews, sortByOutlier } from './competitorPostView';
import { Segmented } from './inspirationControls';

const SORT_OPTIONS: Array<{ id: InspirationSort; label: string }> = [
  { id: 'recent', label: 'Recent' },
  { id: 'outlier', label: 'Outlier' },
  { id: 'relevance', label: 'For your brand' },
];

// YouTube's policies allow raw "sorted by views" but no channel-average multiplier
// and no merging with our brand data, so it has neither Outlier nor For your brand.
const YOUTUBE_SORT_OPTIONS: Array<{ id: InspirationSort; label: string }> = [
  { id: 'recent', label: 'Newest' },
  { id: 'views', label: 'Most viewed' },
];

// Graph gives Facebook Page posts no view count, and only Instagram posts are analysed.
const FACEBOOK_SORT_OPTIONS: Array<{ id: InspirationSort; label: string }> = [
  { id: 'recent', label: 'Recent' },
  { id: 'outlier', label: 'Outlier' },
];

const PLATFORM_SORTS: Record<OrganicPostPlatform, Array<{ id: InspirationSort; label: string }>> = {
  instagram: SORT_OPTIONS,
  youtube: YOUTUBE_SORT_OPTIONS,
  facebook: FACEBOOK_SORT_OPTIONS,
};

const PLATFORM_OPTIONS: Array<{ id: OrganicPostPlatform; label: string }> = [
  { id: 'instagram', label: 'Instagram' },
  { id: 'facebook', label: 'Facebook' },
  { id: 'youtube', label: 'YouTube' },
];

const EMPTY_FEED_TEXT: Record<OrganicPostPlatform, string> = {
  instagram: 'No competitor posts yet — tag competitors in Brand Spy.',
  facebook: "No Facebook posts yet — tag a competitor's Facebook Page in Brand Spy.",
  youtube: 'No YouTube videos yet — add a YouTube channel to a competitor in Brand Spy.',
};

// Copy mirrors the shared Instagram lookup taxonomy (see instagramLookupErrorKind),
// phrased for competitor search. The 503 "reduce data" case is folded into
// lookup_unavailable — common for mega-accounts Graph refuses to enumerate.
const SEARCH_ERROR_COPY: Record<InstagramLookupErrorKind, string> = {
  account_required: 'Connect an Instagram business account to this brand to look up competitors.',
  permission_denied:
    'Instagram Business Discovery is not permitted for your connected account — competitor lookups read other profiles through your own Instagram Business account and need a permission your own analytics do not. Reconnecting will not fix it.',
  facebook_login_required:
    "Competitor lookups need this brand's Instagram connected through Facebook. It is connected with Instagram only, which Meta does not allow to read other accounts.",
  rate_limited:
    'Instagram is rate-limiting your account — nothing needs reconnecting, try again in a few minutes.',
  lookup_unavailable:
    'That account is too large or temporarily unavailable — try again or pick another handle.',
  not_found:
    'Instagram did not share that account. It only shares Business and Creator accounts, so a personal, private or misspelled username looks the same from here. Check the spelling.',
  generic: "Couldn't load that competitor — try the exact @handle (e.g. @nike).",
};

// Feed + search-override explorer: shows the tracked competitors' posts as a card
// grid sorted by recency, by outlier multiple, or by fit to the brand (the Backend
// sorts), filtered by post type and format. Looking up any public handle (Graph
// business_discovery, the same path as the AI Studio unfurl) temporarily replaces
// the feed; those posts are unscored for the brand, so only Recent/Outlier apply.
// YouTube and Facebook are each their own grid, never interleaved with Instagram,
// and have no handle lookup.
export function CompetitorOrganicExplorer({
  brandId,
  competitorId,
  feedLimit = 12,
  gridClassName,
  renderActions,
  compact = false,
  className,
}: {
  brandId: string;
  competitorId?: string;
  feedLimit?: number;
  gridClassName?: string;
  renderActions?: (view: CompetitorPostView) => ReactNode;
  compact?: boolean;
  className?: string;
}) {
  const uiText = useTranslations('competitor');
  const uiLocale = useLocale();
  const [input, setInput] = useState('');
  const [activeQuery, setActiveQuery] = useState<string | null>(null);
  const [sort, setSort] = useState<InspirationSort>('recent');
  const [platform, setPlatform] = useState<OrganicPostPlatform>('instagram');

  const instagram = platform === 'instagram';
  const isSearching = instagram && activeQuery !== null;
  const platformSorts = PLATFORM_SORTS[platform];
  // A sort picked on the other platform falls back to newest instead of a 400.
  const feedSort = platformSorts.some((option) => option.id === sort) ? sort : 'recent';
  const feed = useInstagramPosts({
    brandId,
    competitorId,
    limit: feedLimit,
    sort: feedSort,
    platform,
  });
  const search = useInstagramCompetitorSearch(brandId, activeQuery ?? '');

  const searchViews = useMemo(() => {
    const views = search.data ? searchResultToViews(search.data) : [];
    return sort === 'outlier' ? sortByOutlier(views) : views;
  }, [search.data, sort]);

  const searchError =
    isSearching && search.isError
      ? localizeCompetitorCopy(SEARCH_ERROR_COPY[instagramLookupErrorKind(search.error)], uiText)
      : null;

  // Tracked-feed staleness: the rows are served for metrics, but their IG CDN
  // preview URLs expired because the last sync failed. Banner the connection
  // fault so a dead tile reads as actionable, not broken.
  const syncFaults = instagram ? (feed.data?.syncFaults ?? []) : [];
  const firstFault = syncFaults[0];
  const syncFaultNotice =
    !isSearching && !feed.isLoading && firstFault
      ? uiText('m_681791360b', {
          accounts: new Intl.ListFormat(uiLocale).format(
            syncFaults.map((fault) => `@${fault.instagramUsername}`),
          ),
          guidance: localizeCompetitorCopy(SEARCH_ERROR_COPY[firstFault.kind], uiText),
        })
      : null;

  const submit = () => {
    const clean = input.replace(/^@/, '').trim();
    if (clean.length < 2) return;
    setActiveQuery(clean);
  };

  const clear = () => {
    setActiveQuery(null);
    setInput('');
  };

  return (
    <div className={cn('flex flex-col gap-3', className)}>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Segmented
          label={uiText('platform_c78ffe1')}
          value={platform}
          options={PLATFORM_OPTIONS}
          onChange={setPlatform}
          size={compact ? 'sm' : 'md'}
        />
        {instagram ? (
          <CompetitorSearchBar
            value={input}
            onChange={setInput}
            onSubmit={submit}
            onClear={clear}
            active={isSearching}
            className="min-w-0 flex-1"
          />
        ) : null}
        <Segmented
          label={uiText('sort_posts_83e975a')}
          value={isSearching && feedSort === 'relevance' ? 'recent' : feedSort}
          options={
            isSearching
              ? platformSorts.filter((option) => option.id !== 'relevance')
              : platformSorts
          }
          onChange={setSort}
          size={compact ? 'sm' : 'md'}
        />
      </div>

      {isSearching && activeQuery ? (
        <p className="text-xs text-muted-foreground">
          {uiText('m_db944daf18', { query: activeQuery ?? '' })}
        </p>
      ) : null}

      {syncFaultNotice ? (
        <p className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-muted-foreground">
          {syncFaultNotice}
        </p>
      ) : null}

      {searchError ? (
        <p className="rounded-md border border-border/70 bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
          {searchError}
        </p>
      ) : (
        <FilterablePostGrid
          brandId={brandId}
          showFilters={!compact}
          views={isSearching ? searchViews : (feed.data?.items ?? [])}
          isLoading={isSearching ? search.isLoading : feed.isLoading}
          isError={isSearching ? false : feed.isError}
          gridClassName={gridClassName}
          renderActions={renderActions}
          emptyText={
            isSearching
              ? uiText('no_posts_found_for_that_account_9eb3636')
              : localizeCompetitorCopy(EMPTY_FEED_TEXT[platform], uiText)
          }
        />
      )}
    </div>
  );
}
