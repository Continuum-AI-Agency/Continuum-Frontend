// INVARIANT: renders only accounts already tagged into the brand
// (`brand_profile_integration_accounts`). To assign new ones, the user opens
// `AssignmentsDialog`. Never reach for the caller's full user_integrations list
// here — that's `UserConnectionsSwitcher`'s job. The one read of the caller's
// connections is `ownedConnections` (id/provider/status only), used solely to
// warn that a Meta connection was never shared with this brand.
'use client';

import { Plug, Plus, TriangleAlert } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { AssignmentsDialog } from '@/components/integrations/AssignmentsDialog';
import { MetaPublishReconnectBanner } from '@/components/integrations/MetaPublishReconnectBanner';
import type { PlatformKey } from '@/components/onboarding/platforms';
import { useActiveBrandContext } from '@/components/providers/ActiveBrandProvider';
import {
  IntegrationSwitcher,
  type IntegrationSwitcherData,
  type IntegrationSwitcherItemStatus,
  type IntegrationSwitcherTab,
} from '@/components/shadcn-studio/card/integration-switcher';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useBrandIntegrations } from '@/hooks/useBrandIntegrations';
import { getMemberDisplayName } from '@/lib/brands/memberDisplay';
import type { BrandIntegrationSummary } from '@/lib/integrations/brandProfile';
import type { MetaPublishIssue } from '@/lib/integrations/metaPublishScopes';
import { needsMetaShareWarning } from '@/lib/integrations/metaShareWarning';
import type { OwnedConnection } from '@/lib/integrations/ownedConnections';
import { integrationTabKey } from '@/lib/integrations/platform';
import type { BrandMember } from '@/lib/onboarding/state';
import { PLATFORM_ICONS, PLATFORM_LABELS } from '../shell/platformIcons';

type BrandIntegrationsSwitcherProps = {
  initialSummary?: BrandIntegrationSummary;
  members: BrandMember[];
  currentUserId: string;
  /** The caller's own connections; drives the "Meta not shared with this brand" warning. */
  ownedConnections?: OwnedConnection[];
  /** Set when the brand's Instagram is linked only through connections that cannot publish. */
  metaPublishIssue?: MetaPublishIssue | null;
};

function statusFor(status: string | null): IntegrationSwitcherItemStatus {
  return status && status.toLowerCase() === 'active' ? 'checked' : 'copy';
}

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
  metaPublishIssue = null,
}: BrandIntegrationsSwitcherProps) {
  const tUi = useTranslations('settings');

  const { activeBrandId } = useActiveBrandContext();
  const { integrations, isLoading, refresh } = useBrandIntegrations(activeBrandId, initialSummary);
  const [assignmentsOpen, setAssignmentsOpen] = useState(false);
  const resolvedSummary = integrations ?? initialSummary;

  const { tabs, data, hasAny } = useMemo(() => {
    const summary = resolvedSummary ?? null;
    if (!summary)
      return {
        tabs: [] as IntegrationSwitcherTab[],
        data: {} as IntegrationSwitcherData,
        hasAny: false,
      };

    const tabs: IntegrationSwitcherTab[] = [];
    const data: IntegrationSwitcherData = {};

    (Object.keys(summary) as PlatformKey[]).forEach((platformKey) => {
      for (const account of summary[platformKey]?.accounts ?? []) {
        const tabKey = integrationTabKey(platformKey, account.type);
        if (!data[tabKey]) {
          data[tabKey] = [];
          tabs.push({
            id: tabKey,
            name: PLATFORM_LABELS[tabKey] ?? tabKey,
            icon: PLATFORM_ICONS[tabKey] ?? Plug,
          });
        }
        const isTeammate = account.ownerUserId !== null && account.ownerUserId !== currentUserId;
        data[tabKey].push({
          id:
            account.externalAccountId ?? account.alias ?? account.integrationAccountId.slice(0, 6),
          title: account.name || account.alias || tUi('m_5c0de372dc'),
          icon: PLATFORM_ICONS[tabKey] ?? Plug,
          status: statusFor(account.status),
          subtitle: isTeammate
            ? tUi('m_2895be94f7', {
                v0: String(getMemberDisplayName(members, account.ownerUserId)),
              })
            : undefined,
        });
      }
    });

    return { tabs, data, hasAny: tabs.length > 0 };
  }, [resolvedSummary, members, currentUserId, tUi]);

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

  const openAssignments = () => setAssignmentsOpen(true);

  const assignButton = (
    <Button
      variant="outline"
      size="sm"
      className="gap-1"
      onClick={openAssignments}
      disabled={!activeBrandId || isLoading}
    >
      <Plus className="h-4 w-4" />
      {tUi('m_4abf45a49c')}
    </Button>
  );

  return (
    <>
      {metaPublishIssue ? (
        <MetaPublishReconnectBanner issue={metaPublishIssue} brandProfileId={activeBrandId} />
      ) : null}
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
              onClick={openAssignments}
              disabled={!activeBrandId || isLoading}
            >
              {tUi('metaShareWarningCta')}
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}
      {hasAny ? (
        <div className="space-y-3">
          <IntegrationSwitcher
            integrations={tabs}
            data={data}
            className="max-w-none"
            tabBarTrailing={assignButton}
          />
        </div>
      ) : (
        <div className="rounded-lg border border-dashed border-border/60 bg-muted/10 px-5 py-10 text-center">
          <Plug className="mx-auto mb-2 h-5 w-5 text-muted-foreground" aria-hidden />
          <p className="text-sm font-medium text-foreground">{tUi('m_7dd6f2b491')}</p>
          <p className="mx-auto mt-1 max-w-sm text-xs text-muted-foreground">
            {tUi('m_29e259077a')}
          </p>
          <div className="mt-4 inline-block">{assignButton}</div>
        </div>
      )}

      {activeBrandId ? (
        <AssignmentsDialog
          open={assignmentsOpen}
          onOpenChange={setAssignmentsOpen}
          brandProfileId={activeBrandId}
          summary={resolvedSummary ?? ({} as BrandIntegrationSummary)}
          assignedIds={assignedIds}
          members={members}
          currentUserId={currentUserId}
          onSaved={async () => {
            await refresh();
          }}
        />
      ) : null}
    </>
  );
}
