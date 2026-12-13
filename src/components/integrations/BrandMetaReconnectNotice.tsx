import { MetaReconnectBanner } from '@/components/integrations/MetaReconnectBanner';
import {
  fetchBrandIntegrationSummary,
  fetchBrandMetaConnectionIssue,
} from '@/lib/integrations/brandProfile';

type BrandMetaReconnectNoticeProps = {
  brandProfileId: string;
  viewerId: string | null;
};

/**
 * The reconnect banner for the brand's Meta logins, resolved on the server: the summary read is
 * request-deduped with the page's own, and the login-status read needs the service role.
 */
export async function BrandMetaReconnectNotice({
  brandProfileId,
  viewerId,
}: BrandMetaReconnectNoticeProps) {
  const summary = await fetchBrandIntegrationSummary(brandProfileId);
  const issue = await fetchBrandMetaConnectionIssue(summary, viewerId);
  return issue ? <MetaReconnectBanner issue={issue} brandProfileId={brandProfileId} /> : null;
}
