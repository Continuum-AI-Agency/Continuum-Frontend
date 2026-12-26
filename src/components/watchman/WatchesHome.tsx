'use client';

// The watches home (plan 079 "One place to set up repeating work"): decisions first, then what
// is broken, then active, paused and draft watches, each row with its last good check, coverage,
// latest result and next check. An ad's "Watch this ad" lands here with its selection prefilled
// in the same editable summary as "New watch". A person manages only their own watches; the
// Backend's owner gate answers everyone else with 403, shown as such rather than as an empty list.

import type { AutomationDraft, AutomationWatch } from '@continuum/contracts/watchman';
import { useState } from 'react';
import { Plus } from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  browserTimeZone,
  newWatchDraft,
  orderedWatches,
  type WatchDetector,
  type WatchPrefill,
  waitingDecisionGroups,
  watchHealth,
} from '@/lib/watchman/watchDraft';
import { scopeName, useWatchCatalog, useWatchCommand, useWatchDashboard } from './useWatchCommand';
import { isForbidden, useWatchErrorText } from './useWatchErrorText';
import { WatchDecisionCard } from './WatchDecisionCard';
import { WatchDetail } from './WatchDetail';
import { IssueList, WatchEditor } from './WatchEditor';
import { useWatchLabels, type WatchLabels } from './watchLabels';

type View =
  | { kind: 'home' }
  | { kind: 'new'; draft: AutomationDraft; entityName?: string }
  | { kind: 'watch'; id: string; tab: 'history' | 'settings' };

export function WatchesHome({
  brandId,
  prefill,
}: {
  brandId: string;
  prefill: WatchPrefill | null;
}) {
  const labels = useWatchLabels();
  const { uiText } = labels;
  const errorText = useWatchErrorText();
  const starter = (from: WatchPrefill): View => ({
    kind: 'new',
    draft: newWatchDraft(
      from,
      from.detector === 'fatigue'
        ? uiText('watch_default_name_fatigue', { name: from.name })
        : uiText('watch_default_name_cpl', { name: from.name }),
      browserTimeZone(),
    ),
    entityName: from.name,
  });
  const [view, setView] = useState<View>(() => (prefill ? starter(prefill) : { kind: 'home' }));
  const dashboard = useWatchDashboard(brandId);
  const catalog = useWatchCatalog(brandId, !dashboard.isError);
  const command = useWatchCommand(brandId, uiText('watch_failed_title'));

  if (dashboard.isPending)
    return <p className="text-sm text-muted-foreground">{uiText('watch_loading')}</p>;
  if (dashboard.isError)
    return (
      <Card>
        <CardHeader>
          <CardTitle>
            {isForbidden(dashboard.error)
              ? uiText('watch_forbidden_title')
              : uiText('watch_load_failed')}
          </CardTitle>
          <CardDescription>{errorText(dashboard.error)}</CardDescription>
        </CardHeader>
      </Card>
    );

  const watches = dashboard.data.watches ?? [];
  const checks = dashboard.data.checks ?? [];
  const decisions = dashboard.data.decisions ?? [];
  const catalogData = catalog.data?.catalog;
  const byId = new Map(watches.map((watch) => [watch.id, watch]));
  const goHome = () => setView({ kind: 'home' });
  const open = (id: string, tab: 'history' | 'settings' = 'history') =>
    setView({ kind: 'watch', id, tab });

  if (view.kind === 'new')
    return (
      <WatchEditor
        brandId={brandId}
        initial={view.draft}
        watch={null}
        catalog={catalogData}
        entityName={view.entityName}
        onSaved={(saved) => open(saved.id)}
        onCancel={goHome}
      />
    );
  if (view.kind === 'watch') {
    const watch = byId.get(view.id);
    if (watch)
      return (
        <WatchDetail
          key={`${watch.id}-${view.tab}`}
          brandId={brandId}
          watch={watch}
          catalog={catalogData}
          labels={labels}
          initialTab={view.tab}
          onBack={goHome}
          onOpen={open}
        />
      );
  }

  const firstScope =
    catalogData?.scopes.find((s) => s.scope === 'account') ?? catalogData?.scopes[0];
  const startNew = (detector: WatchDetector) => {
    if (!firstScope) return;
    setView(
      starter({
        detector,
        accountId: firstScope.accountId,
        scope: firstScope.scope,
        entityId: firstScope.entityId,
        name: firstScope.name,
      }),
    );
  };
  const groups = waitingDecisionGroups(decisions);
  const listed = orderedWatches(watches);
  const broken = listed.filter(
    (watch) => watch.state === 'active' && watchHealth(checks, watch.id).broken,
  );
  const issues = [...new Set([...(catalog.data?.issues ?? []), ...(catalogData?.issues ?? [])])];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-muted-foreground">{uiText('watch_home_intro')}</p>
        <Button disabled={!firstScope} onClick={() => startNew('fatigue')}>
          <Plus className="size-4" aria-hidden />
          {uiText('watch_new')}
        </Button>
      </div>

      {catalog.isError ? (
        <div role="alert" className="flex items-center gap-2 text-sm">
          <span>{errorText(catalog.error)}</span>
          <Button variant="outline" disabled={catalog.isFetching} onClick={() => catalog.refetch()}>
            {uiText('try_again_d8b8392')}
          </Button>
        </div>
      ) : null}
      {groups.length ? (
        <section aria-labelledby="watch-decisions" className="space-y-3">
          <h2 id="watch-decisions" className="text-lg font-semibold">
            {uiText('watch_decisions_title', { count: groups.length })}
          </h2>
          {groups.map(({ lead, also }) => {
            const watch = byId.get(lead.watchId);
            return (
              <WatchDecisionCard
                key={lead.id}
                labels={labels}
                decision={lead}
                also={also}
                watch={watch}
                watchName={watch?.draft.name ?? uiText('watch_removed')}
                busy={command.isPending}
                onDecide={(choice) =>
                  watch &&
                  command.mutate({
                    op: choice,
                    watchId: watch.id,
                    revision: watch.revision,
                    decisionId: lead.id,
                  })
                }
              />
            );
          })}
        </section>
      ) : null}

      {broken.length || issues.length ? (
        <section aria-labelledby="watch-attention" className="space-y-2">
          <h2 id="watch-attention" className="text-lg font-semibold">
            {uiText('watch_attention_title')}
          </h2>
          {broken.map((watch) => (
            <p key={watch.id} role="alert" className="text-sm text-destructive">
              {uiText('watch_broken', {
                name: watch.draft.name,
                error:
                  watchHealth(checks, watch.id).lastCheck?.error ?? uiText('watch_check_failed'),
              })}
            </p>
          ))}
          <IssueList labels={labels} issues={issues} />
        </section>
      ) : null}

      <section aria-labelledby="watch-list" className="space-y-3">
        <h2 id="watch-list" className="text-lg font-semibold">
          {uiText('watch_list_title')}
        </h2>
        {listed.length ? (
          <ul className="space-y-2">
            {listed.map((watch) => (
              <WatchRow
                key={watch.id}
                labels={labels}
                watch={watch}
                health={watchHealth(checks, watch.id)}
                name={scopeName(catalogData, watch.draft)}
                busy={command.isPending}
                onOpen={() => open(watch.id)}
                onPause={() =>
                  command.mutate({ op: 'pause', watchId: watch.id, revision: watch.revision })
                }
                onTurnOn={() => open(watch.id, 'settings')}
              />
            ))}
          </ul>
        ) : (
          <Starters
            labels={labels}
            ready={Boolean(firstScope)}
            loaded={catalog.isSuccess}
            onStart={startNew}
          />
        )}
      </section>
    </div>
  );
}

function WatchRow({
  labels,
  watch,
  health,
  name,
  busy,
  onOpen,
  onPause,
  onTurnOn,
}: {
  labels: WatchLabels;
  watch: AutomationWatch;
  health: ReturnType<typeof watchHealth>;
  name: string;
  busy: boolean;
  onOpen: () => void;
  onPause: () => void;
  onTurnOn: () => void;
}) {
  const { uiText } = labels;
  const total = health.checked + health.skipped;
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
      <button
        type="button"
        onClick={onOpen}
        className="min-w-0 flex-1 text-left focus-visible:outline-2 focus-visible:outline-primary"
      >
        <span className="flex items-center gap-2 font-medium">
          {watch.draft.name}
          <Badge variant={watch.state === 'active' ? 'success' : 'secondary'}>
            {labels.state[watch.state]}
          </Badge>
          {health.broken ? (
            <Badge variant="destructive">{uiText('watch_check_failed')}</Badge>
          ) : null}
        </span>
        <span className="mt-0.5 block text-xs text-muted-foreground">
          {name} · {uiText('watch_last_success', { when: labels.when(health.lastSuccess?.at) })}
          {total ? ` · ${uiText('watch_check_coverage', { checked: health.checked, total })}` : ''}
          {health.lastCheck && !health.broken
            ? ` · ${
                health.findings
                  ? uiText('watch_check_found', { count: health.findings })
                  : uiText('watch_check_quiet')
              }`
            : ''}
          {watch.state === 'active'
            ? ` · ${uiText('watch_next_check', { when: labels.when(watch.nextAt) })}`
            : ''}
        </span>
      </button>
      <div className="flex gap-2">
        {watch.state === 'active' ? (
          <Button size="sm" variant="outline" disabled={busy} onClick={onPause}>
            {uiText('watch_pause')}
          </Button>
        ) : (
          <Button size="sm" variant="outline" disabled={busy} onClick={onTurnOn}>
            {uiText('watch_turn_on')}
          </Button>
        )}
      </div>
    </li>
  );
}

/** Familiar requests first; the ones no detector supports yet say so instead of faking it. */
function Starters({
  labels,
  ready,
  loaded,
  onStart,
}: {
  labels: WatchLabels;
  ready: boolean;
  loaded: boolean;
  onStart: (detector: WatchDetector) => void;
}) {
  const { uiText } = labels;
  const available: Array<{ detector: WatchDetector; title: string; detail: string }> = [
    {
      detector: 'fatigue',
      title: uiText('watch_starter_fatigue'),
      detail: uiText('watch_starter_fatigue_detail'),
    },
    {
      detector: 'cpl',
      title: uiText('watch_starter_cpl'),
      detail: uiText('watch_starter_cpl_detail'),
    },
  ];
  const unavailable = [uiText('watch_starter_calendar'), uiText('watch_starter_report')];
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">{uiText('watch_empty')}</p>
      {!ready && loaded ? (
        <p className="text-sm text-amber-700 dark:text-amber-400">{uiText('watch_no_scopes')}</p>
      ) : null}
      <div className="grid gap-3 md:grid-cols-2">
        {available.map((item) => (
          <button
            key={item.detector}
            type="button"
            disabled={!ready}
            onClick={() => onStart(item.detector)}
            className="rounded-xl border p-4 text-left transition-colors hover:border-primary/50 focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-60"
          >
            <span className="block font-medium">{item.title}</span>
            <span className="mt-1 block text-sm text-muted-foreground">{item.detail}</span>
          </button>
        ))}
        {unavailable.map((title) => (
          <div key={title} className="rounded-xl border border-dashed p-4 opacity-70" aria-disabled>
            <span className="block font-medium">{title}</span>
            <span className="mt-1 block text-sm text-muted-foreground">
              {uiText('watch_starter_unavailable')}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
