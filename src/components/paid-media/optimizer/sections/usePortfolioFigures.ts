'use client';
import { useLocale, useTranslations } from 'next-intl';

// Every listed portfolio's headline figure (see ./portfolioFigure), from the reads the
// portfolio detail makes — the account snapshot read and each portfolio's enrolled roster (and
// a Google, TikTok or mixed portfolio's metrics read), under the detail's own query keys — so a list row and the detail hero are fed the same
// data and priced by the same function. The rosters come from one read per ad account.

import type {
  EfficiencySeriesPoint,
  PortfolioLevel,
  PortfolioListItem,
} from '@continuum/contracts';
import { getOptimizationMetricDefinition } from '@continuum/contracts';
import { useQueries } from '@tanstack/react-query';
import { useMemo } from 'react';
import {
  accountSnapshotsQuery,
  useMetaReadAccount,
  useOptimizerRosters,
} from '../useOptimizerData';
import { todayIso } from './detail/rangeModel';
import { type GoalRead, readPortfolioGoal } from './goal/goalReadModel';
import { usePortfolioMemberStates } from './platforms/portfolioPlatforms';
import {
  holdsOtherPlatforms,
  type PortfolioFigure,
  portfolioFigureFromReads,
} from './portfolioFigure';

export type PortfolioFigures = {
  figures: Map<string, PortfolioFigure>;
  /** Whether each portfolio will reach its goal; absent until its daily rows are read. */
  goals: Map<string, GoalRead>;
  /** A live read is still in flight: a figure painted now could flip from the snapshot to
   *  the live one under the reader's eyes. */
  pending: boolean;
};

const levelOf = (portfolio: PortfolioListItem): PortfolioLevel =>
  (portfolio.level as PortfolioLevel | null | undefined) ?? 'adset';

export function usePortfolioFigures(args: {
  brandId: string;
  adAccountId: string | null;
  portfolios: readonly PortfolioListItem[];
  /** Each portfolio's efficiency series, in the order of `portfolios` (the snapshot). */
  series: readonly (readonly EfficiencySeriesPoint[])[];
}): PortfolioFigures {
  const uiLocale = useLocale();
  const uiText = useTranslations('scale');
  const { brandId, adAccountId, portfolios, series } = args;
  const levels = useMemo(() => [...new Set(portfolios.map(levelOf))], [portfolios]);
  // A Google customer selected on Scale's Google platform has no Meta snapshots to read.
  const meta = useMetaReadAccount(brandId, adAccountId);
  const snapshotReads = useQueries({
    queries: levels.map((level) => ({
      ...accountSnapshotsQuery(brandId, adAccountId ?? '', level),
      enabled: Boolean(brandId && meta.accountId),
    })),
  });
  const rosters = useOptimizerRosters(brandId, adAccountId, portfolios);
  // A Google, TikTok or mixed portfolio is priced from its metrics read; same query key as the
  // rows' platform chips, so it is the same request.
  const otherPlatformIds = useMemo(
    () => portfolios.filter((portfolio) => holdsOtherPlatforms(portfolio)).map(({ id }) => id),
    [portfolios],
  );
  const metricsById = usePortfolioMemberStates(otherPlatformIds);

  const reading = Boolean(brandId && adAccountId);
  const pending =
    (reading &&
      (!meta.settled ||
        (meta.accountId != null && snapshotReads.some((read) => read.isPending)) ||
        rosters.pending)) ||
    otherPlatformIds.some((id) => metricsById.get(id)?.status === 'loading');

  const figures = new Map<string, PortfolioFigure>();
  const goals = new Map<string, GoalRead>();
  const today = todayIso();
  portfolios.forEach((portfolio, index) => {
    const read = snapshotReads[levels.indexOf(levelOf(portfolio))]?.data;
    const memberIds = rosters.memberIds.get(portfolio.id) ?? null;
    const metrics = metricsById.get(portfolio.id);
    const figure = portfolioFigureFromReads(
      {
        portfolio,
        snapshots: read?.snapshots ?? null,
        inactiveWindows: read?.inactiveWindows,
        readAt: read?.fetchedAt ?? null,
        memberIds,
        series: series[index] ?? [],
        metrics: metrics?.status === 'ready' ? metrics.metrics : null,
      },
      uiLocale,
      uiText,
    );
    if (figure) figures.set(portfolio.id, figure);
    if (read && memberIds) {
      goals.set(
        portfolio.id,
        readPortfolioGoal({
          portfolio,
          costTarget: portfolio.cpa_target ?? null,
          metric: getOptimizationMetricDefinition(portfolio.objective),
          snapshots: read.snapshots,
          enrolledIds: memberIds,
          today,
        }),
      );
    }
  });
  return { figures, goals, pending };
}
