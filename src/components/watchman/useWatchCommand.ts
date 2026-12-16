'use client';

// The reads and the one write path every watch screen shares. Every command goes through
// runAutomation and refreshes the whole brand's watch cache, so a pause in a row, a decision in
// the queue and the detail's history never disagree.

import type {
  AutomationCatalog,
  AutomationCommand,
  AutomationDraft,
  AutomationResult,
} from '@continuum/contracts/watchman';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from '@/components/ui/toast-imperative';
import { automationQueryKeys, runAutomation } from '@/lib/watchman/automation';
import { isForbidden, useWatchErrorText } from './useWatchErrorText';

// Check now and Approve queue work. Refresh while it runs, including a batch accepted before pause.
function refreshAfter(data?: AutomationResult) {
  if (
    data?.decisions?.some(
      (d) => d.state === 'approved' || d.state === 'running' || d.receipt?.status === 'pending',
    )
  )
    return 10_000;
  const active = data?.watches?.filter((watch) => watch.state === 'active');
  if (!active?.length) return false;
  return active.some((watch) => watch.nextAt && Date.parse(watch.nextAt) <= Date.now())
    ? 10_000
    : 60_000;
}

export function useWatchDashboard(brandId: string) {
  return useQuery({
    queryKey: automationQueryKeys.dashboard(brandId),
    queryFn: () => runAutomation(brandId, { op: 'dashboard' }),
    refetchInterval: (query) => refreshAfter(query.state.data),
    retry: (count, error) => !isForbidden(error) && count < 2,
  });
}

export function useWatchCatalog(brandId: string, enabled: boolean) {
  return useQuery({
    queryKey: automationQueryKeys.capabilities(brandId),
    queryFn: () => runAutomation(brandId, { op: 'capabilities' }),
    enabled,
    staleTime: 5 * 60_000,
    retry: (count, error) => !isForbidden(error) && count < 2,
  });
}

export function useWatchHistory(brandId: string, watchId: string) {
  return useQuery({
    queryKey: automationQueryKeys.history(brandId, watchId),
    queryFn: () => runAutomation(brandId, { op: 'history', watchId }),
    refetchInterval: (query) => refreshAfter(query.state.data),
  });
}

export function useWatchCommand(brandId: string, failureTitle: string) {
  const queryClient = useQueryClient();
  const errorText = useWatchErrorText();
  return useMutation({
    mutationFn: (command: AutomationCommand) => runAutomation(brandId, command),
    onSettled: () => queryClient.invalidateQueries({ queryKey: automationQueryKeys.all(brandId) }),
    onError: (error) => toast.error(failureTitle, { description: errorText(error) }),
  });
}

/** The name a watch's selection goes by: the catalog's, else the id it was saved with. */
export function scopeName(catalog: AutomationCatalog | undefined, draft: AutomationDraft): string {
  return (
    catalog?.scopes.find((s) => s.accountId === draft.accountId && s.entityId === draft.entityId)
      ?.name ?? draft.entityId
  );
}
