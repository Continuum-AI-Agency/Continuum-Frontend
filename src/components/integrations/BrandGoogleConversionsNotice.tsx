import { GoogleConversionsReconnectBanner } from '@/components/integrations/GoogleConversionsReconnectBanner';
import { fetchGoogleConversionsAccess } from '@/lib/integrations/googleConversionsAccess.server';
import { googleConversionsNoticeOf } from '@/lib/integrations/googleConversionsNotice';

type BrandGoogleConversionsNoticeProps = {
  brandProfileId: string;
};

/** «Reconecta Google para enviar conversiones», resolved on the server from the Backend's read. */
export async function BrandGoogleConversionsNotice({
  brandProfileId,
}: BrandGoogleConversionsNoticeProps) {
  const notice = googleConversionsNoticeOf(await fetchGoogleConversionsAccess(brandProfileId));
  return notice ? (
    <GoogleConversionsReconnectBanner notice={notice} brandProfileId={brandProfileId} />
  ) : null;
}
