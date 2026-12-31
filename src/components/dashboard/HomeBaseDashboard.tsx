'use client';

import { motion, useReducedMotion } from 'motion/react';
import { useTranslations } from 'next-intl';
import React from 'react';
import { FirstRunSetup } from '@/components/dashboard/first-run/FirstRunSetup';
import type { DashboardSetupState } from '@/components/dashboard/first-run/setupState';
import { useRouter } from '@/i18n/navigation';
import { cn } from '@/lib/utils';

type Props = {
  activeView: DashboardView;
  activeViewSlot: React.ReactNode;
  // Absent = treat the brand as fully set up (render the normal data dashboard).
  // Present + incomplete = surface the first-run guided setup.
  setup?: DashboardSetupState;
  brandBookRefreshedAt?: string | null;
  /** Where the views live: /dashboard, or /dashboard/classic while the old Inicio sits beside
   *  Live (the view switch keeps the reader on the page they are on). */
  basePath?: string;
  /** A line above the page (the old Inicio's notice that Live is the home now). */
  notice?: React.ReactNode;
};

type DashboardView = 'overview' | 'paid' | 'organic' | 'all';

// Catalog keys, not text: the view's label, title and microcopy are said in the UI language.
const DASHBOARD_VIEWS = {
  overview: {
    label: 'overview_d4b1ea5',
    title: 'your_home_5840e59',
    microcopy: 'what_moves_your_goal_first_read_from_your_pai_a5bf26c',
  },
  organic: {
    label: 'organic_89b8cb6',
    title: 'social_metrics_trend_signals_43be161',
    microcopy: 'social_performance_audience_insights_and_tren_a7026ec',
  },
  paid: {
    label: 'paid_fb81b96',
    title: 'performance_dco_actions_1a8f40c',
    microcopy: 'ad_performance_budget_pacing_and_dco_actions_bcde198',
  },
  all: {
    label: 'all_a52ace4',
    title: 'organic_paid_22671bf',
    microcopy: 'organic_reach_beside_paid_spend_for_the_same__e5fe985',
  },
} as const satisfies Record<DashboardView, { label: string; title: string; microcopy: string }>;

export function HomeBaseDashboard({
  activeView,
  activeViewSlot,
  setup,
  brandBookRefreshedAt = null,
  basePath = '/dashboard',
  notice = null,
}: Props) {
  const uiText = useTranslations('dashboard');
  const router = useRouter();
  const [, startTransition] = React.useTransition();
  const shouldReduceMotion = useReducedMotion();
  const activeConfig = DASHBOARD_VIEWS[activeView];

  const hasData = setup === undefined || setup.hasConnectedData;
  // Narrow to the value (not a boolean) so `firstRunSetup` is a concrete
  // DashboardSetupState wherever it is truthy — the FirstRunSetup prop is
  // non-optional and a boolean flag would not narrow `setup` at the call site.
  // A brand with nothing connected gets its checklist from the Home board's setup tile, so the
  // separate checklist shows only for a brand that has data but has not finished setup.
  const firstRunSetup = setup !== undefined && hasData && !setup.isComplete ? setup : null;

  const handleViewChange = React.useCallback(
    (nextView: DashboardView) => {
      if (nextView === activeView) return;
      const params = new URLSearchParams(window.location.search);
      if (nextView === 'overview') {
        params.delete('view');
      } else {
        params.set('view', nextView);
      }
      const query = params.toString();
      startTransition(() => {
        router.replace(query ? `${basePath}?${query}` : basePath, { scroll: false });
      });
    },
    [activeView, basePath, router],
  );

  React.useEffect(() => {
    router.prefetch(activeView === 'overview' ? `${basePath}?view=paid` : basePath);
  }, [activeView, basePath, router]);

  return (
    <section
      data-tour-id="dashboard-overview"
      className="flex h-[var(--app-content-h)] min-h-[var(--workspace-min-height,600px)] w-full min-w-0 flex-col overflow-hidden bg-background"
    >
      {notice}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-[var(--app-shell-gap)] border-b border-border bg-muted/20 px-[var(--card-pad)] py-[var(--app-shell-pad-block)]">
        {hasData ? (
          <>
            <div className="flex min-w-0 flex-col">
              <h1 className="min-w-0 truncate text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {uiText(activeConfig.title)}
              </h1>
              <p className="min-w-0 truncate text-xs text-muted-foreground">
                {uiText(activeConfig.microcopy)}
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <span className="text-2xs font-semibold uppercase tracking-wide text-muted-foreground">
                {uiText('dashboard_view_f9d4b29')}
              </span>
              {/* The segments touch, so the row caps each pad at its own edge: under a coarse
                  pointer a 44 px pad reached into the next segment's drawn box. */}
              <nav
                className="hit-area-row inline-flex rounded-md border border-border bg-background p-0.5"
                aria-label={uiText('dashboard_view_options_f3d55db')}
              >
                {(Object.keys(DASHBOARD_VIEWS) as DashboardView[]).map((view) => {
                  const config = DASHBOARD_VIEWS[view];
                  const isActive = activeView === view;

                  return (
                    <button
                      key={view}
                      type="button"
                      data-tour-id={view === 'paid' ? 'dashboard-paid-toggle' : undefined}
                      title={uiText(config.microcopy)}
                      onClick={() => handleViewChange(view)}
                      className={cn(
                        'hit-area h-6 rounded px-2.5 text-xs font-medium transition-colors active:scale-[0.96]',
                        isActive
                          ? 'bg-muted/60 text-foreground'
                          : 'text-muted-foreground hover:text-foreground',
                      )}
                      style={{ transitionProperty: 'background-color, color, scale' }}
                      aria-pressed={isActive}
                    >
                      {uiText(config.label)}
                    </button>
                  );
                })}
              </nav>
            </div>
          </>
        ) : (
          <h1 className="min-w-0 truncate text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {uiText('get_started_61e8d44')}
          </h1>
        )}
      </div>

      {/* No inline padding: the panes inside own their own gutter, so adding one
          here charges the shell gutter a second time and misaligns nothing. */}
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain">
        {firstRunSetup ? (
          <FirstRunSetup setup={firstRunSetup} brandBookRefreshedAt={brandBookRefreshedAt} />
        ) : null}

        {firstRunSetup ? (
          <div className="flex items-center gap-2 px-[var(--card-pad)]">
            <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {uiText('your_live_data_a338995')}
            </span>
            <span className="h-px flex-1 bg-border/70" aria-hidden="true" />
          </div>
        ) : null}
        <motion.div
          key={activeView}
          data-dashboard-panel={activeView}
          className="min-w-0"
          initial={shouldReduceMotion ? false : { opacity: 0.96 }}
          animate={shouldReduceMotion ? undefined : { opacity: 1 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        >
          {activeViewSlot}
        </motion.div>
      </div>
    </section>
  );
}
