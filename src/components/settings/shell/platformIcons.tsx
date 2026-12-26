import { ChartColumn, Sparkles } from '@/components/icons';
import type { PlatformKey } from '@/components/onboarding/platforms';
import {
  AmazonIcon,
  GoogleAdsIcon,
  GoogleIcon,
  type IconComponent,
  InstagramIcon,
  LinkedInIcon,
  MetaIcon,
  ThreadsIcon,
  TikTokIcon,
  XIcon,
  YouTubeIcon,
} from '@/components/shared/icons';

export type { IconComponent };

// `tiktokAds` is a summary key no picker lists (brandProfile.ts); the settings tabs still name it.
// `linkedinAds` is a settings tab only (integrationTabKey).
export const PLATFORM_LABELS: Record<PlatformKey | 'tiktokAds' | 'linkedinAds', string> = {
  youtube: 'YouTube',
  instagram: 'Instagram',
  facebook: 'Facebook',
  tiktok: 'TikTok',
  x: 'X',
  linkedin: 'LinkedIn',
  googleAds: 'Google Ads',
  amazonAds: 'Amazon Ads',
  dv360: 'DV360',
  googleAnalytics: 'Google Analytics',
  threads: 'Threads',
  openai: 'OpenAI Ads',
  tiktokAds: 'TikTok Ads',
  linkedinAds: 'LinkedIn Ads',
};

export const PLATFORM_ICONS: Record<PlatformKey | 'tiktokAds' | 'linkedinAds', IconComponent> = {
  youtube: YouTubeIcon,
  instagram: InstagramIcon,
  // Settings groups Facebook under the Meta mark, matching PROVIDER_GROUP_ICONS.
  facebook: MetaIcon,
  tiktok: TikTokIcon,
  x: XIcon,
  linkedin: LinkedInIcon,
  googleAds: GoogleAdsIcon,
  amazonAds: AmazonIcon,
  dv360: ChartColumn,
  googleAnalytics: GoogleIcon,
  threads: ThreadsIcon,
  // A lucide glyph rather than a brand mark, the same compromise dv360 makes above:
  // @/lib/brand-icons carries no OpenAI artwork yet. Swap it in there when it does.
  openai: Sparkles,
  tiktokAds: TikTokIcon,
  linkedinAds: LinkedInIcon,
};

export type ProviderGroup = 'facebook' | 'google' | 'tiktok' | 'linkedin' | 'x' | 'openai';

// Display order for every surface that offers a provider connect. Single list so
// a newly supported provider reaches Settings and onboarding at the same time.
export const PROVIDER_GROUPS: readonly ProviderGroup[] = [
  'facebook',
  'google',
  'tiktok',
  'linkedin',
  'x',
  'openai',
];

export const PROVIDER_GROUP_LABELS: Record<ProviderGroup, string> = {
  facebook: 'Meta',
  google: 'Google',
  tiktok: 'TikTok',
  linkedin: 'LinkedIn',
  x: 'X',
  openai: 'OpenAI Ads',
};

export const PROVIDER_GROUP_DESCRIPTIONS: Record<ProviderGroup, string> = {
  facebook: 'Facebook & Instagram',
  google: 'Google Ads & YouTube',
  tiktok: 'Creator profile (organic)',
  linkedin: 'LinkedIn Ads / Organic',
  x: 'X (Twitter)',
  openai: 'ChatGPT Ads (API key)',
};

export const PROVIDER_GROUP_ICONS: Record<ProviderGroup, IconComponent> = {
  facebook: MetaIcon,
  google: GoogleIcon,
  tiktok: TikTokIcon,
  linkedin: LinkedInIcon,
  x: XIcon,
  openai: Sparkles,
};

// Provider groups that are surfaced but not yet open to users. Rendered
// greyed-out / disabled across connect surfaces. Re-enable by removing the key.
export const COMING_SOON_PROVIDER_GROUPS: ReadonlySet<ProviderGroup> = new Set<ProviderGroup>();

export const isProviderComingSoon = (group: string): boolean =>
  COMING_SOON_PROVIDER_GROUPS.has(group as ProviderGroup);

export const providerDescriptionKeys = {
  facebook: 'providerFacebook',
  google: 'providerGoogle',
  tiktok: 'providerTiktok',
  linkedin: 'providerLinkedin',
  x: 'providerX',
  openai: 'providerOpenai',
} as const;
