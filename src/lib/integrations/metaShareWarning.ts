import type { BrandIntegrationAccountSummary } from '@/lib/integrations/brandProfile';
import type { OwnedConnection } from '@/lib/integrations/ownedConnections';

const META_PROVIDERS = new Set(['meta', 'facebook']);

type UserConnection = Pick<OwnedConnection, 'id' | 'provider' | 'status'>;
type BrandLink = Pick<BrandIntegrationAccountSummary, 'providerIntegrationId' | 'status'>;

const isActive = (status: string | null) => status?.toLowerCase() === 'active';

/**
 * True when the caller holds a working Meta connection but none of the brand's
 * Facebook/Instagram links run through a working connection — the state a
 * reconnect leaves behind when the new connection was never shared with the
 * brand. A link through the caller's own connection is judged by that
 * connection's status (an older, invalidated one does not count); a link
 * through a teammate's connection, whose row the caller cannot read, is judged
 * by the linked account's status.
 */
export function needsMetaShareWarning(
  userConnections: UserConnection[],
  brandLinks: BrandLink[],
): boolean {
  const ownMeta = userConnections.filter((c) => META_PROVIDERS.has(c.provider));
  if (!ownMeta.some((c) => isActive(c.status))) return false;

  const ownStatus = new Map(ownMeta.map((c) => [c.id, c.status]));
  return !brandLinks.some((link) =>
    ownStatus.has(link.providerIntegrationId)
      ? isActive(ownStatus.get(link.providerIntegrationId) ?? null)
      : link.status === null || isActive(link.status),
  );
}
