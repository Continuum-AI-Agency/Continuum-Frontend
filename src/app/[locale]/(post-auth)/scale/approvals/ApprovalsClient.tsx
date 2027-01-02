'use client';

import { useTranslations } from 'next-intl';
import * as React from 'react';
import { FocusComposer } from '@/components/approvals/FocusComposer';
import { KeymapHint } from '@/components/approvals/KeymapHint';
import { LaneStrip } from '@/components/approvals/LaneStrip';
import { LiveStatusDot } from '@/components/approvals/LiveStatusDot';
import { QueueList } from '@/components/approvals/QueueList';
import { QueueTable } from '@/components/approvals/QueueTable';
import { List, Table as TableIcon } from '@/components/icons';
import { PageTopBar } from '@/components/navigation/PageTopBar';
import { ErrorRetryState } from '@/components/shared/state/ErrorRetryState';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { loadFailureMessage } from '@/lib/api/loadFailure';
import { useDryRunMode, usePendingActions } from '@/lib/approvals/queries';
import { useApprovalsStore } from '@/lib/approvals/store';

type Props = {
  brandProfileId: string;
  /** Shown by the app header's brand switcher; kept for the callers that pass it. */
  brandName?: string;
};

export default function ApprovalsClient({ brandProfileId }: Props) {
  const uiText = useTranslations('scale');
  const status = useApprovalsStore((s) => s.statusFilter);
  const viewMode = useApprovalsStore((s) => s.viewMode);
  const setViewMode = useApprovalsStore((s) => s.setViewMode);
  const focusedActionId = useApprovalsStore((s) => s.focusedActionId);
  const setFocusedActionId = useApprovalsStore((s) => s.setFocusedActionId);
  const optimistic = useApprovalsStore((s) => s.pendingDecisions);

  const list = usePendingActions(brandProfileId, status);
  const dryRun = useDryRunMode();

  const actions = React.useMemo(() => {
    const data = list.data?.data ?? [];
    return data.filter((row) => !optimistic[row.id]);
  }, [list.data?.data, optimistic]);

  React.useEffect(() => {
    if (!actions.length) {
      if (focusedActionId !== null) setFocusedActionId(null);
      return;
    }
    if (!focusedActionId || !actions.some((a) => a.id === focusedActionId)) {
      setFocusedActionId(actions[0]?.id ?? null);
    }
  }, [actions, focusedActionId, setFocusedActionId]);

  const focusedAction = React.useMemo(
    () => actions.find((a) => a.id === focusedActionId) ?? null,
    [actions, focusedActionId],
  );

  const advance = React.useCallback(() => {
    if (!actions.length) {
      setFocusedActionId(null);
      return;
    }
    const currentIndex = actions.findIndex((a) => a.id === focusedActionId);
    const nextIndex =
      currentIndex + 1 < actions.length ? currentIndex + 1 : Math.max(0, currentIndex - 1);
    const next = actions[nextIndex];
    setFocusedActionId(next?.id ?? null);
  }, [actions, focusedActionId, setFocusedActionId]);

  // T toggles queue view mode globally.
  React.useEffect(() => {
    function handler(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      )
        return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key.toLowerCase() === 't') {
        event.preventDefault();
        setViewMode(viewMode === 'focus' ? 'table' : 'focus');
      }
    }
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [setViewMode, viewMode]);

  const total = list.data?.total ?? actions.length;
  const isDryRun = dryRun.data?.enabled ?? false;
  // The queue never answered: nothing read, nothing to show as a queue.
  const queueUnavailable = list.isError && !list.data;

  return (
    <div className="flex h-full min-h-0 w-full flex-col gap-6 p-4">
      {/* One bar: the name, the live dot and the count sit in the app header. The brand is the
        header's brand switcher, so it is not repeated. */}
      <h1 className="sr-only">{uiText.rich('sentence_991fd304164d', { v0: () => null })}</h1>
      <PageTopBar
        testIdPrefix="approvals"
        title={uiText.rich('sentence_991fd304164d', { v0: () => null })}
        titleAddon={<LiveStatusDot isDryRun={isDryRun} isFetching={list.isFetching} />}
        tools={
          <>
            <span className="font-data text-xs text-muted-foreground">
              {uiText('approvalsTopbarCount', { count: total, status })}
            </span>
            <KeymapHint />
          </>
        }
        phoneTools={
          <span className="font-data pr-1 text-xs text-muted-foreground">
            {uiText('approvalsTopbarCount', { count: total, status })}
          </span>
        }
      />

      {queueUnavailable ? (
        <ErrorRetryState
          className="min-h-[220px]"
          message={loadFailureMessage('the approvals queue', list.error)}
          onRetry={() => void list.refetch()}
          title={uiText('couldn_t_load_the_approvals_queue_baf6f42')}
        />
      ) : (
        <>
          <LaneStrip actions={actions} focusedId={focusedActionId} onFocus={setFocusedActionId} />

          <FocusComposer
            action={focusedAction}
            brandId={brandProfileId}
            isLoading={list.isLoading}
            onAdvance={advance}
          />

          <Tabs value={viewMode} onValueChange={(value) => setViewMode(value as 'focus' | 'table')}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-2xs uppercase tracking-wider text-muted-foreground">
                {uiText.rich('sentence_2f9eddf9bb93', { v0: actions.length })}
              </span>
              <TooltipProvider delay={200}>
                <TabsList className="h-7 p-0.5">
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <TabsTrigger
                          value="focus"
                          className="size-6 p-0"
                          aria-label={uiText('list_view_5d8c3e1')}
                        >
                          <List className="h-3.5 w-3.5" strokeWidth={1.5} />
                        </TabsTrigger>
                      }
                    />
                    <TooltipContent side="bottom" className="text-xs">
                      {uiText('list_view_5d8c3e1')}
                    </TooltipContent>
                  </Tooltip>
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <TabsTrigger
                          value="table"
                          className="size-6 p-0"
                          aria-label={uiText('table_view_t_bcf43f3')}
                        >
                          <TableIcon className="h-3.5 w-3.5" strokeWidth={1.5} />
                        </TabsTrigger>
                      }
                    />
                    <TooltipContent side="bottom" className="text-xs">
                      {uiText('table_view_t_38a332b')}
                    </TooltipContent>
                  </Tooltip>
                </TabsList>
              </TooltipProvider>
            </div>
            <TabsContent value="focus" className="mt-2">
              <QueueList
                actions={actions}
                focusedId={focusedActionId}
                onFocus={setFocusedActionId}
              />
            </TabsContent>
            <TabsContent value="table" className="mt-2">
              <QueueTable actions={actions} onSelect={setFocusedActionId} />
            </TabsContent>
          </Tabs>
        </>
      )}
    </div>
  );
}
