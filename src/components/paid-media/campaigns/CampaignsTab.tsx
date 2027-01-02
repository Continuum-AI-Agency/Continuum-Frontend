'use client';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo } from 'react';
import type { UiLocale } from '@/i18n/config';
import { useUiErrorMessage } from '@/i18n/errors';

// Scale › Campaigns: every campaign on the Meta account, filtered to active and paused by
// default (so a scaffold's paused build shows up and archived history stays out), expandable
// to its ad sets and their ads, with Pause / Unpause on each row. A row action never writes: it opens EntityStatusSheet, whose only path to Meta is a Jaina
// approval a person answers. After it settles, the row shows Meta's read-back and its level is
// re-read past the edge cache.

import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as React from 'react';
import { ChevronRight, RotateCw } from '@/components/icons';
import { formatCurrency } from '@/components/paid-media/optimizer/format';
import { useAdAccountCurrency } from '@/components/paid-media/optimizer/useOptimizerData';
import { Button } from '@/components/ui/button';
import { Skeleton, SkeletonText } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { intlNumberFormat } from '@/lib/format/numberLocale';
import { formatRelativeTime } from '@/lib/time/relativeTime';
import { cn } from '@/lib/utils';
import {
  type BudgetDisplay,
  budgetDisplay,
  buildEntityStatusAction,
  CAMPAIGN_STATUS_BUCKETS,
  type CampaignStatusBucket,
  campaignStatusBucket,
  countCampaignBuckets,
  type EntityLevel,
  ensureOperationsSession,
  type ScaleEntitiesKey,
  type ScaleEntityRow,
  ScaleLoadError,
  type ScaleScope,
  scaleEntitiesKeyPrefix,
  scaleEntitiesQueryOptions,
  scaleLoadFailureWhy,
} from './campaignsClient';
import { humanizeStatus } from './EntityStatusPill';
import {
  type EntityStatusSettlement,
  EntityStatusSheet,
  type EntityStatusTarget,
} from './EntityStatusSheet';

type StatusOverride = { status: string; effectiveStatus: string | null; at: number };

type TableContext = {
  scope: ScaleScope;
  currency: string | null;
  /** A row as Meta last read it back, unless the page it came from was read after that. */
  present: (row: ScaleEntityRow, fetchedAt: string | null) => ScaleEntityRow;
  onAction: (row: ScaleEntityRow, level: EntityLevel, parentId: string | null) => void;
};

const CHILD_LEVEL: Record<EntityLevel, EntityLevel | null> = {
  campaign: 'adset',
  adset: 'ad',
  ad: null,
};

const ROW_TEST_ID: Record<EntityLevel, string> = {
  campaign: 'scale-campaign-row',
  adset: 'scale-adset-row',
  ad: 'scale-ad-row',
};

const INDENT = ['pl-1', 'pl-7', 'pl-[3.25rem]'];

/** ABO campaigns keep their budget on the ad sets: this many ACTIVE ones read their ad sets to
 *  sum it (the same read, and cache entry, as expanding the row). Past it — or paused — the
 *  cell says the budget is on the ad sets, and expanding the row shows each one. */
const ABO_BUDGET_READS = 25;

const DEFAULT_FILTER: ReadonlySet<CampaignStatusBucket> = new Set(['active', 'paused']);

const HEAD = 'h-8 font-normal text-2xs text-muted-foreground uppercase tracking-wider';

/** Quiet text action: shown on row hover or focus where a pointer can hover and the table is
 *  wide; always shown on touch screens and in narrow panels, where there is no hover to find it. */
const ROW_ACTION = cn(
  'text-muted-foreground hover:text-foreground transition-opacity motion-reduce:transition-none',
  '@lg/campaigns:[@media(hover:hover)]:opacity-0',
  '@lg/campaigns:[@media(hover:hover)]:group-hover/row:opacity-100',
  '@lg/campaigns:[@media(hover:hover)]:group-focus-within/row:opacity-100',
);

/** Meta budgets are in the currency's minor unit; zero-decimal currencies (JPY, KRW, ...) have
 *  none. ponytail: ISO minor units via Intl; Meta's own offset table differs for a few (e.g.
 *  HUF, TWD) — read it from the account if one of those ever shows up. */
function minorUnitDivisor(currency: string | null, uiLocale: UiLocale = 'en'): number {
  if (!currency) return 100;
  try {
    const digits = intlNumberFormat(uiLocale, {
      style: 'currency',
      currency,
    }).resolvedOptions().maximumFractionDigits;
    return 10 ** (digits ?? 2);
  } catch {
    return 100;
  }
}

export function CampaignsTab({ brandId, adAccountId }: { brandId: string; adAccountId: string }) {
  const uiText = useTranslations('scale');
  const uiLocale = useLocale();
  const formatUiError = useUiErrorMessage();
  const scope = React.useMemo(() => ({ brandId, adAccountId }), [adAccountId, brandId]);
  const queryClient = useQueryClient();
  const currency = useAdAccountCurrency(brandId, adAccountId);
  const campaigns = useQuery(scaleEntitiesQueryOptions('campaign', scope, null));

  const [overrides, setOverrides] = React.useState<Record<string, StatusOverride>>({});
  const [target, setTarget] = React.useState<EntityStatusTarget | null>(null);
  const [isRefreshing, setIsRefreshing] = React.useState(false);
  const [filter, setFilter] = React.useState<ReadonlySet<CampaignStatusBucket>>(DEFAULT_FILTER);

  // One conversation per mounted tab records every action taken here.
  const [sessionId] = React.useState(() => crypto.randomUUID());
  const sessionRef = React.useRef<Promise<string> | null>(null);
  const ensureSession = React.useCallback(() => {
    sessionRef.current ??= ensureOperationsSession({
      brandId,
      adAccountId,
      sessionId,
      uiTranslate: uiText,
    }).catch((error: unknown) => {
      sessionRef.current = null;
      throw error;
    });
    return sessionRef.current;
  }, [adAccountId, brandId, sessionId, uiText]);

  const refreshLevel = React.useCallback(
    (level: EntityLevel, parentId: string | null) =>
      queryClient.fetchQuery({
        ...scaleEntitiesQueryOptions(level, scope, parentId, { refresh: true }),
        staleTime: 0,
      }),
    [queryClient, scope],
  );

  const refreshAll = async () => {
    setIsRefreshing(true);
    const shown = queryClient
      .getQueryCache()
      .findAll({ queryKey: scaleEntitiesKeyPrefix(scope), type: 'active' });
    await Promise.allSettled(
      shown.map((query) => {
        const [, , , level, parentId] = query.queryKey as unknown as ScaleEntitiesKey;
        return refreshLevel(level, parentId);
      }),
    );
    setIsRefreshing(false);
  };

  const handleSettled = React.useCallback(
    (settled: EntityStatusTarget, settlement: EntityStatusSettlement) => {
      if (settlement.kind === 'denied') return;
      if (settlement.kind === 'read_back') {
        const { entity_id: entityId, status, effective_status: effective } = settlement.readBack;
        setOverrides((previous) => ({
          ...previous,
          [entityId]: {
            status: status.toUpperCase(),
            effectiveStatus: effective?.toUpperCase() ?? null,
            at: Date.now(),
          },
        }));
      }
      void refreshLevel(settled.level, settled.parentId).catch(() => undefined);
    },
    [refreshLevel],
  );

  const context = React.useMemo<TableContext>(
    () => ({
      scope,
      currency,
      present: (row, fetchedAt) => {
        const override = overrides[row.id];
        if (!override) return row;
        if (fetchedAt && Date.parse(fetchedAt) > override.at) return row;
        return { ...row, status: override.status, effectiveStatus: override.effectiveStatus };
      },
      onAction: (row, level, parentId) =>
        setTarget({ key: `${row.id}:${Date.now()}`, row, level, parentId }),
    }),
    [currency, overrides, scope],
  );

  const page = campaigns.data;
  const allRows = (page?.rows ?? []).map((row) => context.present(row, page?.fetchedAt ?? null));
  const counts = countCampaignBuckets(allRows);
  const rows = allRows.filter((row) => filter.has(campaignStatusBucket(row.status)));
  const pausedCount = rows.filter((row) => campaignStatusBucket(row.status) === 'paused').length;
  const aboReads = new Set(
    rows
      .filter((row) => row.status === 'ACTIVE')
      .filter((row) => budgetDisplay(row, 'campaign')?.kind === 'adsets')
      .slice(0, ABO_BUDGET_READS)
      .map((row) => row.id),
  );
  const state = page
    ? allRows.length > 0
      ? 'ready'
      : 'empty'
    : campaigns.isError
      ? 'error'
      : 'loading';

  return (
    <section
      data-testid="scale-campaigns-table"
      data-state={state}
      aria-busy={state === 'loading' || isRefreshing}
      aria-labelledby="scale-campaigns-heading"
      className="@container/campaigns grid h-full min-h-0 w-full max-w-6xl grid-rows-[auto_minmax(0,1fr)] overflow-hidden"
    >
      <header className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-1 pt-1 pb-3">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-0.5">
          <h2 id="scale-campaigns-heading" className="font-semibold text-base tabular-nums">
            {page ? uiText('campaign_count', { count: rows.length }) : uiText('campaigns_30e9a08')}
          </h2>
          {page ? (
            <span className="inline-flex items-center gap-1.5 text-muted-foreground text-xs tabular-nums">
              {pausedCount > 0 ? (
                <span>{uiText.rich('sentence_6ffb921a3fda', { v0: pausedCount })}</span>
              ) : null}
              {pausedCount > 0 && page.fetchedAt ? <span aria-hidden="true">·</span> : null}
              <CacheAge fetchedAt={page.fetchedAt} />
            </span>
          ) : null}
          {page && campaigns.isError ? (
            <span className="text-destructive text-xs">
              {uiText('refresh_failed_showing_the_last_read_99034c1')}
            </span>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          {page && allRows.length > 0 ? (
            <StatusFilter counts={counts} value={filter} onChange={setFilter} />
          ) : state === 'loading' ? (
            <StatusFilterSkeleton />
          ) : null}
          <Button
            type="button"
            variant="ghost"
            size="xs"
            className="text-muted-foreground"
            onClick={() => void refreshAll()}
            disabled={isRefreshing || state === 'loading'}
          >
            <RotateCw
              aria-hidden="true"
              className={cn(isRefreshing && 'motion-safe:animate-spin')}
            />
            {uiText('refresh_0e91610')}
          </Button>
        </div>
      </header>

      <div className="min-h-0 overflow-auto">
        {state === 'error' ? (
          <QuietState role="alert" title={uiText('campaigns_didn_t_load_0571532')}>
            {uiText.rich('sentence_31064f68c368', {
              v0: errorMessage(campaigns.error, formatUiError, uiText, uiLocale),
              v1: () => (
                <Button
                  type="button"
                  variant="link"
                  size="xs"
                  className="px-1"
                  onClick={() => void campaigns.refetch()}
                >
                  {uiText('retry_942087c')}
                </Button>
              ),
            })}
          </QuietState>
        ) : state === 'empty' ? (
          <QuietState title={uiText('no_active_or_paused_campaigns_9fe22f3')}>
            {uiText('campaigns_on_this_meta_ad_account_appear_here_b5951ef')}
          </QuietState>
        ) : page && rows.length === 0 ? (
          <QuietState title={uiText('no_campaigns_under_this_filter_e33035d')}>
            {uiText.rich('sentence_aa511ed6d4c8', { count: allRows.length })}
          </QuietState>
        ) : (
          <Table className="table-fixed">
            <colgroup>
              <col />
              <col className="hidden w-32 @md/campaigns:table-column" />
              <col className="w-36" />
              <col className="w-24" />
            </colgroup>
            <TableHeader className="sticky top-0 z-10 bg-background [&_tr]:border-border/60">
              <TableRow className="hover:bg-transparent">
                <TableHead className={cn(HEAD, 'pl-[2.875rem]')}>
                  {uiText('name_dcd1d52')}
                </TableHead>
                <TableHead className={cn(HEAD, 'hidden @md/campaigns:table-cell')}>
                  {uiText('status_920e413')}
                </TableHead>
                <TableHead className={cn(HEAD, 'text-right')}>
                  {uiText('budget_day_5c4fc4a')}
                </TableHead>
                <TableHead className="h-8 pr-1">
                  <span className="sr-only">{uiText('actions_ff8059d')}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {page
                ? rows.map((row) => (
                    <EntityBranch
                      key={row.id}
                      readsAdSetBudgets={aboReads.has(row.id)}
                      row={row}
                      level="campaign"
                      parentId={null}
                      fetchedAt={page.fetchedAt}
                      context={context}
                    />
                  ))
                : Array.from({ length: 6 }, (_, index) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: static placeholder rows
                    <SkeletonRow key={index} depth={0} />
                  ))}
            </TableBody>
          </Table>
        )}
      </div>

      <EntityStatusSheet
        target={target}
        scope={scope}
        ensureSession={ensureSession}
        onClose={() => setTarget(null)}
        onSettled={handleSettled}
      />
    </section>
  );
}

function QuietState({
  title,
  role,
  children,
}: {
  title: string;
  role?: 'alert';
  children: React.ReactNode;
}) {
  return (
    <div
      role={role}
      className="mx-auto flex max-w-sm flex-col items-center gap-1 px-4 py-16 text-center"
    >
      <p className="font-medium text-sm">{title}</p>
      <p className="text-muted-foreground text-xs">{children}</p>
    </div>
  );
}

/** The "why" the client attached (`toLoadError`), with the retry-after when Meta set one. */
function errorMessage(
  error: unknown,
  formatUiError: (error: unknown) => string,
  uiText: ReturnType<typeof useTranslations<'scale'>>,
  uiLocale: string,
): string {
  const message =
    error instanceof ScaleLoadError
      ? scaleLoadFailureWhy(error, uiText, uiLocale)
      : formatUiError(error);
  const retryAfter = (error as { retryAfter?: unknown } | null)?.retryAfter;
  return uiText('campaignRetryAfter', {
    message,
    hasRetry: typeof retryAfter === 'number' && retryAfter > 0 ? 'yes' : 'no',
    seconds: typeof retryAfter === 'number' ? Math.ceil(retryAfter) : 0,
  });
}

function CacheAge({ fetchedAt }: { fetchedAt: string | null }) {
  const uiText = useTranslations('scale');
  const formatUiError = useUiErrorMessage();
  const uiLocale = useLocale();
  if (!fetchedAt) return null;
  const isLive = Date.now() - Date.parse(fetchedAt) < 60_000;
  return (
    <span
      data-testid="scale-campaigns-cache-age"
      title={uiText('template_ce7b84b0fa1d', { v0: new Date(fetchedAt).toLocaleString(uiLocale) })}
      className="inline-flex items-center gap-1.5 text-muted-foreground text-xs tabular-nums"
    >
      <span
        aria-hidden="true"
        className={cn('size-1.5 rounded-full', isLive ? 'bg-success' : 'bg-muted-foreground/50')}
      />
      {isLive
        ? uiText('live_b64ac05')
        : uiText('template_a752a6c9958e', {
            v0: formatRelativeTime(fetchedAt, undefined, uiLocale),
          })}
    </span>
  );
}

function EntityBranch({
  row: read,
  level,
  parentId,
  fetchedAt,
  context,
  readsAdSetBudgets = false,
}: {
  row: ScaleEntityRow;
  level: EntityLevel;
  parentId: string | null;
  fetchedAt: string | null;
  context: TableContext;
  /** An ACTIVE ABO campaign: read its ad sets now, to sum the budget they hold. */
  readsAdSetBudgets?: boolean;
}) {
  const uiText = useTranslations('scale');
  const formatUiError = useUiErrorMessage();
  const [open, setOpen] = React.useState(false);
  const row = context.present(read, fetchedAt);
  const childLevel = CHILD_LEVEL[level];
  const depth = level === 'campaign' ? 0 : level === 'adset' ? 1 : 2;
  const action = buildEntityStatusAction(row, level);
  // Same key as the expanded rows, so expanding reuses this read and vice versa.
  const adSets = useQuery({
    ...scaleEntitiesQueryOptions('adset', context.scope, row.id),
    enabled: level === 'campaign' && (readsAdSetBudgets || open),
  });
  const budget = budgetDisplay(row, level, level === 'campaign' ? adSets.data?.rows : null);
  const delivery =
    row.effectiveStatus && row.effectiveStatus !== row.status
      ? humanizeStatus(row.effectiveStatus, uiText)
      : null;

  return (
    <>
      <TableRow
        data-testid={ROW_TEST_ID[level]}
        data-entity-id={row.id}
        data-status={row.status}
        className="group/row border-border/60 hover:bg-muted/30"
      >
        <TableCell className={cn('py-2', INDENT[depth])}>
          <div className="flex min-w-0 items-center gap-1.5">
            {childLevel ? (
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={
                  childLevel === 'adset'
                    ? uiText('show_ad_sets_de87bec')
                    : uiText('show_ads_7f24732')
                }
                aria-expanded={open}
                onClick={() => setOpen((value) => !value)}
                className="text-muted-foreground"
              >
                <ChevronRight
                  className={cn(
                    'transition-transform duration-150 ease-out motion-reduce:transition-none',
                    open && 'rotate-90',
                  )}
                />
              </Button>
            ) : (
              <span aria-hidden="true" className="size-6 shrink-0" />
            )}
            <StatusDot status={row.status} />
            <div className="flex min-w-0 flex-col">
              <span
                title={row.name}
                className={cn(
                  'truncate',
                  level === 'campaign' ? 'font-medium' : 'text-muted-foreground',
                )}
              >
                {row.name}
              </span>
              <span className="truncate text-2xs text-muted-foreground @md/campaigns:hidden">
                {humanizeStatus(row.status, uiText)}
                {delivery ? ` · ${delivery}` : ''}
              </span>
            </div>
          </div>
        </TableCell>
        <TableCell className="hidden py-2 @md/campaigns:table-cell">
          <div className="flex min-w-0 flex-col text-xs">
            <span className={cn(row.status !== 'ACTIVE' && 'text-muted-foreground')}>
              {humanizeStatus(row.status, uiText)}
            </span>
            {delivery ? (
              <span className="truncate text-2xs text-muted-foreground" title={delivery}>
                {delivery}
              </span>
            ) : null}
          </div>
        </TableCell>
        <TableCell
          className={cn(
            'py-2 text-right tabular-nums',
            (depth > 0 || row.status !== 'ACTIVE') && 'text-muted-foreground',
          )}
        >
          <BudgetCell budget={budget} currency={context.currency} />
        </TableCell>
        <TableCell className="py-2 pr-1 text-right">
          {action ? (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              data-testid={
                action.tool === 'pause_meta_entity' ? 'scale-row-pause' : 'scale-row-unpause'
              }
              aria-label={`${uiText('entityStatusActionLabel', {
                action: action.tool === 'pause_meta_entity' ? 'pause' : 'unpause',
                level,
              })} ${row.name}`}
              onClick={() => context.onAction(row, level, parentId)}
              className={ROW_ACTION}
            >
              {action.tool === 'pause_meta_entity'
                ? uiText('pause_858e4ba')
                : uiText('unpause_ccf1af7')}
            </Button>
          ) : null}
        </TableCell>
      </TableRow>
      {open && childLevel ? (
        <ChildRows level={childLevel} parentId={row.id} depth={depth + 1} context={context} />
      ) : null}
    </>
  );
}

/** The figure, then — muted — where it comes from when it is not a daily budget of the row's
 *  own: "lifetime", or "ad sets" for an ABO campaign's sum (or its bare marker). */
function BudgetCell({ budget, currency }: { budget: BudgetDisplay; currency: string | null }) {
  const uiLocale = useLocale();
  const uiText = useTranslations('scale');
  const formatUiError = useUiErrorMessage();
  if (!budget) return <span className="text-muted-foreground">—</span>;
  if (budget.kind === 'adsets') {
    return (
      <span
        className="text-muted-foreground text-xs"
        title={uiText('budget_is_set_on_each_ad_set_ddbe091')}
      >
        {uiText('ad_sets_5d00190')}
      </span>
    );
  }
  const note =
    budget.basis === 'lifetime'
      ? uiText('campaignLifetimeLabel')
      : budget.source === 'adsets'
        ? uiText('ad_sets_5d00190')
        : null;
  return (
    <span
      title={
        budget.source === 'adsets'
          ? uiText('template_e0bd86794848', {
              v0:
                budget.basis === 'lifetime'
                  ? uiText('campaignLifetimeLabel')
                  : uiText('daily_b36c261'),
            })
          : undefined
      }
    >
      {formatCurrency(budget.minor / minorUnitDivisor(currency, uiLocale), currency, uiLocale)}
      {note ? <span className="ml-1 text-2xs text-muted-foreground">{note}</span> : null}
    </span>
  );
}

/** Active · Paused · Archived toggle on and off together; All turns every one on. */
/** The filter's row while the first page loads, word for word its width: on a phone the filter
 *  wraps the header to a second line, and arriving late it pushed the whole table down. */
function StatusFilterSkeleton() {
  const uiText = useTranslations('scale');
  const labels = [
    `${uiText('active_9234069')} 0`,
    `${uiText('paused_e159b06')} 000`,
    `${uiText('archived_bdb8650')} 00`,
    `${uiText('all_a52ace4')} 000`,
  ];
  return (
    <span
      aria-hidden="true"
      className="flex items-center gap-0.5"
      data-testid="scale-campaigns-filter-skeleton"
    >
      {labels.map((words) => (
        <span className="px-2 py-0.5 text-xs" key={words}>
          <SkeletonText>{words}</SkeletonText>
        </span>
      ))}
    </span>
  );
}

function StatusFilter({
  counts,
  value,
  onChange,
}: {
  counts: Record<CampaignStatusBucket, number>;
  value: ReadonlySet<CampaignStatusBucket>;
  onChange: (next: ReadonlySet<CampaignStatusBucket>) => void;
}) {
  const uiText = useTranslations('scale');
  const formatUiError = useUiErrorMessage();
  const BUCKET_LABEL: Record<CampaignStatusBucket, string> = useMemo(
    () => ({
      active: uiText('active_9234069'),
      paused: uiText('paused_e159b06'),
      archived: uiText('archived_bdb8650'),
    }),
    [uiText],
  );

  const all = CAMPAIGN_STATUS_BUCKETS.every((bucket) => value.has(bucket));
  const toggle = (bucket: CampaignStatusBucket) => {
    const next = new Set(value);
    if (next.has(bucket)) next.delete(bucket);
    else next.add(bucket);
    if (next.size > 0) onChange(next);
  };
  const item = (pressed: boolean) =>
    cn(
      'hit-area rounded-md px-2 py-0.5 text-xs transition-colors motion-reduce:transition-none',
      pressed ? 'bg-muted text-foreground' : 'text-muted-foreground hover:text-foreground',
    );
  const total = counts.active + counts.paused + counts.archived;
  return (
    <fieldset
      aria-label={uiText('campaign_status_b03e9dc')}
      data-testid="scale-campaigns-filter"
      className="flex items-center gap-0.5"
    >
      {CAMPAIGN_STATUS_BUCKETS.map((bucket) => (
        <button
          key={bucket}
          type="button"
          aria-pressed={value.has(bucket)}
          onClick={() => toggle(bucket)}
          className={item(value.has(bucket))}
        >
          {BUCKET_LABEL[bucket]}{' '}
          <span className="font-mono text-muted-foreground tabular-nums">{counts[bucket]}</span>
        </button>
      ))}
      <button
        type="button"
        aria-pressed={all}
        onClick={() => onChange(new Set(CAMPAIGN_STATUS_BUCKETS))}
        className={item(all)}
      >
        {uiText.rich('sentence_ef381cd7c4ab', {
          v0: () => <span className="font-mono text-muted-foreground tabular-nums">{total}</span>,
        })}
      </button>
    </fieldset>
  );
}

/** Green when it delivers, muted when paused, red when deleted. The word sits beside it. */
function StatusDot({ status }: { status: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'size-1.5 shrink-0 rounded-full',
        status === 'ACTIVE'
          ? 'bg-success'
          : status === 'DELETED'
            ? 'bg-destructive/70'
            : status === 'PAUSED'
              ? 'bg-muted-foreground/60'
              : 'bg-muted-foreground/30',
      )}
    />
  );
}

function ChildRows({
  level,
  parentId,
  depth,
  context,
}: {
  level: EntityLevel;
  parentId: string;
  depth: number;
  context: TableContext;
}) {
  const uiText = useTranslations('scale');
  const uiLocale = useLocale();
  const formatUiError = useUiErrorMessage();
  const query = useQuery(scaleEntitiesQueryOptions(level, context.scope, parentId));

  if (query.data) {
    const { rows, fetchedAt } = query.data;
    if (rows.length === 0) {
      return (
        <MessageRow depth={depth}>
          {uiText.rich('sentence_47adcc3530c1', { level: level })}
        </MessageRow>
      );
    }
    return rows.map((row) => (
      <EntityBranch
        key={row.id}
        row={row}
        level={level}
        parentId={parentId}
        fetchedAt={fetchedAt}
        context={context}
      />
    ));
  }

  if (query.isError) {
    return (
      <MessageRow depth={depth}>
        <span role="alert" className="text-destructive">
          {uiText.rich('sentence_00750558038c', {
            level: level,
            error: errorMessage(query.error, formatUiError, uiText, uiLocale),
          })}
        </span>{' '}
        <Button
          type="button"
          variant="link"
          size="xs"
          className="px-1"
          onClick={() => void query.refetch()}
        >
          {uiText('retry_942087c')}
        </Button>
      </MessageRow>
    );
  }

  return (
    <>
      <SkeletonRow depth={depth} />
      <SkeletonRow depth={depth} />
    </>
  );
}

function MessageRow({ depth, children }: { depth: number; children: React.ReactNode }) {
  return (
    <TableRow className="border-border/60 hover:bg-transparent">
      <TableCell
        colSpan={4}
        className={cn('py-2.5 text-muted-foreground text-xs whitespace-normal', INDENT[depth])}
      >
        <span className="pl-[2.625rem]">{children}</span>
      </TableCell>
    </TableRow>
  );
}

function SkeletonRow({ depth }: { depth: number }) {
  return (
    <TableRow aria-hidden="true" className="border-border/60 hover:bg-transparent">
      <TableCell className={cn('py-3', INDENT[depth])}>
        <div className="flex items-center gap-2">
          <Skeleton className="size-5" />
          <Skeleton className="h-4 w-1/2" />
        </div>
      </TableCell>
      <TableCell className="hidden py-3 @md/campaigns:table-cell">
        <Skeleton className="h-4 w-14" />
      </TableCell>
      <TableCell className="py-3">
        <Skeleton className="ml-auto h-4 w-16" />
      </TableCell>
      <TableCell className="py-3 pr-1" />
    </TableRow>
  );
}
