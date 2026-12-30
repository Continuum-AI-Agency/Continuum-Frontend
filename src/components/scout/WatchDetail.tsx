'use client';

// One watch opened (plan 079): "What happened" links each check to its coverage, findings and
// evidence, and each decision to its answer and receipt; "Settings" is the same editable summary
// a new watch starts from. Pause stops new checks; Stop watching revokes it for good.

import type {
  AutomationCatalog,
  AutomationCheck,
  AutomationWatch,
} from '@continuum/contracts/scout/agent';
import { useState } from 'react';
import { ArrowLeft } from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { scopeName, useWatchCommand, useWatchHistory } from './useWatchCommand';
import { DecisionOutcome } from './WatchDecisionCard';
import { FindingDetail, IssueList, WatchEditor } from './WatchEditor';
import type { WatchLabels } from './watchLabels';

export function WatchDetail({
  brandId,
  watch,
  catalog,
  labels,
  initialTab = 'history',
  onBack,
  onOpen,
}: {
  brandId: string;
  watch: AutomationWatch;
  catalog: AutomationCatalog | undefined;
  labels: WatchLabels;
  initialTab?: 'history' | 'settings';
  onBack: () => void;
  onOpen: (watchId: string, tab?: 'history' | 'settings') => void;
}) {
  const { uiText } = labels;
  const [tab, setTab] = useState(initialTab);
  const command = useWatchCommand(brandId, uiText('watch_failed_title'));
  const base = { watchId: watch.id, revision: watch.revision };
  const active = watch.state === 'active';

  return (
    <div className="space-y-4">
      <Button variant="ghost" size="sm" onClick={onBack} className="-ml-2">
        <ArrowLeft className="size-4" aria-hidden />
        {uiText('watch_back_home')}
      </Button>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-semibold">
            {watch.draft.name}
            <Badge variant={active ? 'success' : 'secondary'}>{labels.state[watch.state]}</Badge>
          </h2>
          <p className="text-sm text-muted-foreground">
            {labels.detector[watch.draft.detector]} · {scopeName(catalog, watch.draft)} ·{' '}
            {uiText('watch_next_check', { when: labels.when(watch.nextAt) })}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {active ? (
            <>
              <Button
                size="sm"
                variant="outline"
                disabled={command.isPending}
                onClick={() => command.mutate({ op: 'check', ...base })}
              >
                {uiText('watch_check_now')}
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={command.isPending}
                onClick={() => command.mutate({ op: 'pause', ...base })}
              >
                {uiText('watch_pause')}
              </Button>
            </>
          ) : tab === 'history' ? (
            <Button size="sm" disabled={command.isPending} onClick={() => setTab('settings')}>
              {uiText('watch_turn_on')}
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="outline"
            disabled={command.isPending}
            onClick={() =>
              command.mutate(
                { op: 'duplicate', ...base },
                {
                  onSuccess: (result) => {
                    const copy = result.watches?.[0];
                    if (copy) onOpen(copy.id, 'settings');
                  },
                },
              )
            }
          >
            {uiText('watch_duplicate')}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="text-destructive"
            disabled={command.isPending}
            onClick={() => {
              if (window.confirm(uiText('watch_revoke_confirm', { name: watch.draft.name })))
                command.mutate({ op: 'revoke', ...base }, { onSuccess: onBack });
            }}
          >
            {uiText('watch_revoke')}
          </Button>
        </div>
      </div>

      <Tabs value={tab} onValueChange={(value) => setTab(value as 'history' | 'settings')}>
        <TabsList>
          <TabsTrigger value="history">{uiText('watch_tab_history')}</TabsTrigger>
          <TabsTrigger value="settings">{uiText('watch_tab_settings')}</TabsTrigger>
        </TabsList>
        <TabsContent value="history" className="pt-4">
          <WatchHistory brandId={brandId} watch={watch} labels={labels} />
        </TabsContent>
        <TabsContent value="settings" className="pt-4">
          <WatchEditor
            brandId={brandId}
            initial={watch.draft}
            watch={watch}
            catalog={catalog}
            onSaved={(saved) => {
              setTab('history');
              onOpen(saved.id, 'history');
            }}
            onCancel={() => setTab('history')}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function CheckRow({ labels, check }: { labels: WatchLabels; check: AutomationCheck }) {
  const { uiText } = labels;
  const scan = check.scan;
  const failed = check.error !== null || scan === null;
  const total = scan ? scan.checked + scan.skipped : 0;
  return (
    <li className="rounded-lg border p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={failed ? 'destructive' : scan?.findings.length ? 'default' : 'secondary'}>
          {failed
            ? uiText('watch_check_failed')
            : scan?.findings.length
              ? uiText('watch_check_found', { count: scan.findings.length })
              : uiText('watch_check_quiet')}
        </Badge>
        <span className="text-muted-foreground">{labels.when(check.at)}</span>
        {scan ? (
          <span className="text-muted-foreground">
            {uiText('watch_check_coverage', { checked: scan.checked, total })}
          </span>
        ) : null}
      </div>
      {check.error ? <p className="mt-1 text-destructive">{check.error}</p> : null}
      {scan?.findings.map((finding) => (
        <div key={`${finding.entityId}-${finding.episode}`} className="mt-2">
          <FindingDetail labels={labels} finding={finding} />
        </div>
      ))}
      {scan?.issues.length ? (
        <div className="mt-2">
          <IssueList labels={labels} issues={scan.issues} />
        </div>
      ) : null}
    </li>
  );
}

function WatchHistory({
  brandId,
  watch,
  labels,
}: {
  brandId: string;
  watch: AutomationWatch;
  labels: WatchLabels;
}) {
  const { uiText } = labels;
  const history = useWatchHistory(brandId, watch.id);
  if (history.isPending)
    return <p className="text-sm text-muted-foreground">{uiText('watch_loading')}</p>;
  if (history.isError)
    return <p className="text-sm text-destructive">{uiText('watch_history_failed')}</p>;
  const checks = [...(history.data.checks ?? [])].sort(
    (a, b) => Date.parse(b.at) - Date.parse(a.at),
  );
  const decisions = history.data.decisions ?? [];
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{uiText('watch_history_checks')}</CardTitle>
        </CardHeader>
        <CardContent>
          {checks.length ? (
            <ul className="space-y-2">
              {checks.map((check) => (
                <CheckRow key={check.id} labels={labels} check={check} />
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">{uiText('watch_history_no_checks')}</p>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{uiText('watch_history_decisions')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {decisions.length ? (
            decisions.map((decision) => (
              <DecisionOutcome key={decision.id} labels={labels} decision={decision} />
            ))
          ) : (
            <p className="text-sm text-muted-foreground">{uiText('watch_history_no_decisions')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
