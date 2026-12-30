// INVARIANT: renders only accounts already tagged into the brand
// (`brand_profile_integration_accounts`). To assign new ones, the user opens
// `AssignmentsDialog`. Never reach for the caller's full user_integrations list
// here — that's `UserConnectionsSwitcher`'s job. The one read of the caller's
// connections is `ownedConnections` (id/provider/status only), used to warn that a
// Meta connection was never shared with this brand and to flag a dead connection.
//
// The accounts are drawn as the connections board (BrandConnectionsBoard): one row per platform
// with its state, accounts, last sync and one fix. The connection lights come from the same
// integration_health_check reading Live uses; when that read is unavailable the board judges
// from the stored account statuses alone.
'use client';

import { useQuery } from '@tanstack/react-query';
import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { applyBrandIntegrationAssignmentsAction } from '@/app/[locale]/(post-auth)/settings/integrations/actions';
import { TriangleAlert } from '@/components/icons';
import { AssignmentsDialog } from '@/components/integrations/AssignmentsDialog';
import { useConnectionHealth } from '@/components/live/suggest/connectionHealth';
import type { PlatformKey } from '@/components/onboarding/platforms';
import { useActiveBrandContext } from '@/components/providers/ActiveBrandProvider';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useToastContext } from '@/components/ui/ToastProvider';
import { useBrandIntegrations } from '@/hooks/useBrandIntegrations';
import { capiQueryKeys, fetchCapiSources } from '@/lib/api/conversionsApi';
import { getMemberDisplayName } from '@/lib/brands/memberDisplay';
import type { BrandIntegrationSummary } from '@/lib/integrations/brandProfile';
import { needsMetaShareWarning } from '@/lib/integrations/metaShareWarning';
import type { OwnedConnection } from '@/lib/integrations/ownedConnections';
import type { BrandMemberRow } from '@/lib/brands/members';
import { BrandConnectionsBoard } from './BrandConnectionsBoard';
import { type BoardRowId, buildConnectionBoard, pickerPlatform } from './connectionBoard';
import { useBoardCopy } from './connectionBoardCopy';
import { useConnectionTwins } from './connectionTwins';

// The person's own Granola (every user): loaded on its own so /settings' first load does not
// carry Live's contracts.
const GranolaConnectionCard = dynamic(
  () =>
    import('@/components/live/granola/GranolaConnectionCard').then((m) => m.GranolaConnectionCard),
  { ssr: false },
);

type BrandIntegrationsSwitcherProps = {
  initialSummary?: BrandIntegrationSummary;
  members: BrandMemberRow[];
  currentUserId: string;
  /** The caller's own connections; drives the "Meta not shared with this brand" warning. */
  ownedConnections?: OwnedConnection[];
  /** integration account id → when it was last refreshed (server read; the caller's own only). */
  syncTimes?: Record<string, string>;
};

function extractAssignedIntegrationAccountIds(summary?: BrandIntegrationSummary): string[] {
  if (!summary) return [];

  const ids = new Set<string>();
  (Object.keys(summary) as PlatformKey[]).forEach((platformKey) => {
    summary[platformKey]?.accounts.forEach((account) => {
      ids.add(account.integrationAccountId);
    });
  });

  return Array.from(ids);
}

export function BrandIntegrationsSwitcher({
  initialSummary,
  members,
  currentUserId,
  ownedConnections = [],
  syncTimes,
}: BrandIntegrationsSwitcherProps) {
  const tUi = useTranslations('settings');

  const { activeBrandId } = useActiveBrandContext();
  const { integrations, isLoading, refresh } = useBrandIntegrations(activeBrandId, initialSummary);
  const [assignmentsOpen, setAssignmentsOpen] = useState(false);
  const [assignPlatform, setAssignPlatform] = useState<PlatformKey | null>(null);
  const resolvedSummary = integrations ?? initialSummary;

  const health = useConnectionHealth(activeBrandId ?? '');
  const twins = useConnectionTwins(activeBrandId);
  const toast = useToastContext();
  const { copy: boardCopy } = useBoardCopy();
  const [removing, setRemoving] = useState(false);
  const salesSources = useQuery({
    queryKey: capiQueryKeys.sources(activeBrandId ?? ''),
    queryFn: () => fetchCapiSources(activeBrandId ?? ''),
    enabled: Boolean(activeBrandId),
    retry: false,
  });

  const rows = useMemo(
    () =>
      buildConnectionBoard({
        summary: resolvedSummary,
        currentUserId,
        lights: health.data?.lights ?? null,
        ownedConnections,
        syncTimes,
        salesSources: salesSources.isError ? null : salesSources.data,
        twins: Array.isArray(twins.data) ? twins.data : null,
      }),
    [
      resolvedSummary,
      currentUserId,
      health.data,
      ownedConnections,
      syncTimes,
      salesSources.isError,
      salesSources.data,
      twins.data,
    ],
  );

  const assignedIds = useMemo(
    () => extractAssignedIntegrationAccountIds(resolvedSummary),
    [resolvedSummary],
  );

  const showMetaShareWarning = useMemo(
    () =>
      needsMetaShareWarning(ownedConnections, [
        ...(resolvedSummary?.facebook?.accounts ?? []),
        ...(resolvedSummary?.instagram?.accounts ?? []),
      ]),
    [ownedConnections, resolvedSummary],
  );

  /** Takes one link off the brand (the unused twin): every other assigned account stays. */
  const removeLink = async (accountId: string) => {
    if (!activeBrandId || removing) return;
    setRemoving(true);
    try {
      const result = await applyBrandIntegrationAssignmentsAction(
        activeBrandId,
        assignedIds.filter((id) => id !== accountId),
      );
      if ('denied' in result) throw new Error('denied');
      await Promise.all([refresh(), twins.refetch()]);
      toast?.show({ title: boardCopy.twin.removed, variant: 'success' });
    } catch {
      toast?.show({ title: boardCopy.twin.removeFailed, variant: 'error' });
    } finally {
      setRemoving(false);
    }
  };

  const openAssignments = (row?: BoardRowId) => {
    setAssignPlatform(row ? pickerPlatform(row) : null);
    setAssignmentsOpen(true);
  };

  return (
    <>
      {showMetaShareWarning ? (
        <Alert className="mb-4 border-warning/30 bg-warning/5">
          <TriangleAlert className="text-warning" aria-hidden="true" />
          <AlertTitle>{tUi('metaShareWarningTitle')}</AlertTitle>
          <AlertDescription>
            <p>{tUi('metaShareWarningBody')}</p>
            <Button
              variant="outline"
              size="sm"
              className="mt-2"
              onClick={() => openAssignments('metaAds')}
              disabled={!activeBrandId || isLoading}
            >
              {tUi('metaShareWarningCta')}
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}
      <BrandConnectionsBoard
        rows={rows}
        onAssign={openAssignments}
        onRemove={(id) => void removeLink(id)}
        assignDisabled={!activeBrandId || isLoading || removing}
        teammateName={(userId) => String(getMemberDisplayName(members, userId))}
      />
      <GranolaConnectionCard className="mt-3" />

      {activeBrandId ? (
        <AssignmentsDialog
          open={assignmentsOpen}
          onOpenChange={setAssignmentsOpen}
          brandProfileId={activeBrandId}
          summary={resolvedSummary ?? ({} as BrandIntegrationSummary)}
          assignedIds={assignedIds}
          members={members}
          currentUserId={currentUserId}
          platform={assignPlatform}
          onSaved={async () => {
            await refresh();
          }}
        />
      ) : null}
    </>
  );
}
