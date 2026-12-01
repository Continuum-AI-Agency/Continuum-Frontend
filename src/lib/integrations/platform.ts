import type { PlatformKey } from '@/components/onboarding/platforms';

const TYPE_TO_PLATFORM_MAP: Record<string, PlatformKey> = {
  youtube_channel: 'youtube',
  youtube: 'youtube',
  google_ad_account: 'googleAds',
  google_ads_account: 'googleAds',
  googleads_account: 'googleAds',
  google_ads_customer: 'googleAds',
  // The Google OAuth enrichment persists Ads customers as `ads_customer`; an
  // unmapped type is dropped by the brand-side readers, so the accounts pull
  // fine and then never render.
  ads_customer: 'googleAds',
  dv360_advertiser: 'dv360',
  display_video_360_advertiser: 'dv360',
  displayvideo360_advertiser: 'dv360',
  ga4_property: 'googleAnalytics',
  instagram_business_account: 'instagram',
  instagram_account: 'instagram',
  meta_instagram_account: 'instagram',
  facebook_page: 'facebook',
  facebook_account: 'facebook',
  meta_ad_account: 'facebook',
  meta_page: 'facebook',
  threads_profile: 'threads',
  threads_account: 'threads',
  meta_threads_account: 'threads',
  tiktok_user: 'tiktok',
  tiktok_business: 'tiktok',
  tiktok_account: 'tiktok',
  linkedin_ad_account: 'linkedin',
  linkedin_organization: 'linkedin',
  linkedin_member: 'linkedin',
  linkedin_account: 'linkedin',
  x_user: 'x',
  x_account: 'x',
  twitter_user: 'x',
  // OpenAI Ads: one partner API key is scoped to one ad account, so there is exactly
  // one asset type and no organic sibling to disambiguate it from.
  openai_ad_account: 'openai',
};

/** The Settings tab an account is listed under: its platform, except that a LinkedIn ad
 *  account is LinkedIn Ads. It comes from the Ads connect and cannot publish, so filing it under
 *  LinkedIn made an Ads-only connection look like a publishable LinkedIn. The summaries still
 *  bucket it under `linkedin`, where the paid-media account pickers read it. */
export type IntegrationTabKey = PlatformKey | 'linkedinAds';

export function integrationTabKey(
  platformKey: PlatformKey,
  type?: string | null,
): IntegrationTabKey {
  return platformKey === 'linkedin' && type?.trim().toLowerCase() === 'linkedin_ad_account'
    ? 'linkedinAds'
    : platformKey;
}

export function mapIntegrationTypeToPlatformKey(type?: string | null): PlatformKey | null {
  if (!type) {
    return null;
  }
  const normalized = type.trim().toLowerCase();
  return TYPE_TO_PLATFORM_MAP[normalized] ?? null;
}
