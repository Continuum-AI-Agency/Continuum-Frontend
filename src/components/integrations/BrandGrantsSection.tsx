import { Plug } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { RevokeGrantButton } from '@/components/integrations/RevokeGrantButton';
import { ShareWithThisBrand } from '@/components/integrations/ShareWithThisBrand';
import { ConnectProviderPopover } from '@/components/settings/account/ConnectProviderPopover';
import { Button } from '@/components/ui/button';
import { GlassPanel } from '@/components/ui/GlassPanel';
import { getActiveBrandContext } from '@/lib/brands/active-brand-context';
import { fetchBrandIntegrationGrants } from '@/lib/integrations/grants';
import { fetchOwnedConnections } from '@/lib/integrations/ownedConnections';
import { fetchUserIntegrationSummary } from '@/lib/integrations/userIntegrations';
import { formatRelativeTime } from '@/lib/time/relativeTime';

const PROVIDER_LABEL: Record<string, string> = {
  meta: 'Meta (Facebook & Instagram)',
  google: 'Google',
  google_ads: 'Google Ads',
  googleAds: 'Google Ads',
  youtube: 'YouTube',
  tiktok: 'TikTok',
  linkedin: 'LinkedIn',
  threads: 'Threads',
  amazon: 'Amazon Ads',
  amazonAds: 'Amazon Ads',
  dv360: 'Display & Video 360',
  googleAnalytics: 'Google Analytics',
};

// The grant RPC takes owners and admins of the brand, each sharing a connection they own, so
// they share in place. With nothing left to share, they connect one here: the popup's return
// refreshes this card, and the new connection is offered to share.
function formatProvider(provider: string): string {
  return (
    PROVIDER_LABEL[provider] ?? provider.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
  );
}

type BrandGrantsSectionProps = {
  brandProfileId: string;
};

export async function BrandGrantsSection({ brandProfileId }: BrandGrantsSectionProps) {
  const tUi = await getTranslations('common');
  const tSettings = await getTranslations('settings');

  const [{ user, permissions }, grants] = await Promise.all([
    getActiveBrandContext(),
    fetchBrandIntegrationGrants(brandProfileId),
  ]);

  const callerId = user?.id ?? null;
  const myRole = (permissions ?? []).find((p) => p.brand_profile_id === brandProfileId)?.role;
  const isOwner = myRole === 'owner';
  const canShare = myRole === 'owner' || myRole === 'admin';

  const granted = new Set(grants.map((grant) => grant.integrationId));
  const shareable =
    canShare && callerId
      ? (await fetchOwnedConnections(callerId))
          .filter((connection) => !granted.has(connection.id))
          .map((connection) => ({
            id: connection.id,
            label: connection.identity
              ? `${formatProvider(connection.provider)} · ${connection.identity}`
              : formatProvider(connection.provider),
          }))
      : [];
  const shareControl = !canShare ? null : shareable.length > 0 ? (
    <ShareWithThisBrand brandProfileId={brandProfileId} connections={shareable} />
  ) : callerId ? (
    <ConnectProviderPopover integrations={await fetchUserIntegrationSummary(callerId)}>
      <Button variant="outline" size="sm" className="gap-1.5">
        <Plug className="size-3.5" aria-hidden />
        {tSettings('grantsConnectFirst')}
      </Button>
    </ConnectProviderPopover>
  ) : null;

  if (grants.length === 0) {
    return (
      <GlassPanel className="flex flex-wrap items-center justify-between gap-3 p-[var(--card-pad)]">
        <p className="text-sm text-muted-foreground">{tUi('m_985ab5985b')}</p>
        {shareControl}
      </GlassPanel>
    );
  }

  return (
    <GlassPanel className="p-[var(--card-pad)]">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">{tUi('m_f3b464a3d3')}</p>
        {shareControl}
      </div>

      <ul className="flex flex-col gap-2">
        {grants.map((grant) => {
          const label = formatProvider(grant.provider);
          const isCallerGranter = callerId !== null && callerId === grant.grantedBy;
          const canRevoke = isCallerGranter || isOwner;
          const inheritedLabel = isCallerGranter
            ? tUi('integrationGrantedByYou')
            : tUi('integrationInherited');

          return (
            <li
              key={grant.grantId}
              className="flex items-center justify-between rounded-md border border-border/60 bg-background/30 px-4 py-2.5"
            >
              <div className="flex flex-col">
                <span className="text-sm font-medium text-foreground">{label}</span>
                <span className="text-xs text-muted-foreground">
                  {inheritedLabel} · {formatRelativeTime(grant.grantedAt)}
                </span>
              </div>
              {canRevoke ? (
                <RevokeGrantButton
                  grantId={grant.grantId}
                  brandProfileId={brandProfileId}
                  integrationLabel={label}
                />
              ) : null}
            </li>
          );
        })}
      </ul>
    </GlassPanel>
  );
}
