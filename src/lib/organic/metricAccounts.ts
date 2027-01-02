import type { OnboardingConnectionState } from '@/lib/onboarding/state';

export type OrganicMetricAccountOption = {
  integrationAccountId: string;
  name: string;
  externalAccountId: string | null;
};

type IntegrationSummaryAccount = {
  integrationAccountId: string;
  name: string;
  externalAccountId: string | null;
};

type IntegrationSummaryPlatform = {
  accounts: IntegrationSummaryAccount[];
};

type MetricIntegrationSummary = {
  instagram: IntegrationSummaryPlatform;
  facebook: IntegrationSummaryPlatform;
  tiktok: IntegrationSummaryPlatform;
  youtube: IntegrationSummaryPlatform;
  linkedin?: IntegrationSummaryPlatform;
  x?: IntegrationSummaryPlatform;
};

type OrganicMetricAccountsByPlatform = {
  instagram: OrganicMetricAccountOption[];
  facebook: OrganicMetricAccountOption[];
  tiktok: OrganicMetricAccountOption[];
  youtube: OrganicMetricAccountOption[];
  linkedin: OrganicMetricAccountOption[];
  x: OrganicMetricAccountOption[];
};

function dedupeByIntegrationAccountId(
  accounts: OrganicMetricAccountOption[],
): OrganicMetricAccountOption[] {
  const seen = new Set<string>();
  return accounts.filter((account) => {
    if (!account.integrationAccountId || seen.has(account.integrationAccountId)) {
      return false;
    }
    seen.add(account.integrationAccountId);
    return true;
  });
}

export function toMetricAccountOptions(
  connection: OnboardingConnectionState,
  fallbackLabel: string,
): OrganicMetricAccountOption[] {
  const options = (connection.accounts ?? [])
    .map((account) => {
      const metadata = account.metadata as Record<string, unknown> | undefined;
      return {
        integrationAccountId: account.id,
        name: account.name || fallbackLabel,
        externalAccountId:
          typeof metadata?.externalAccountId === 'string' ? metadata.externalAccountId : null,
      };
    })
    .filter((account) => account.integrationAccountId.length > 0);

  if (options.length > 0) return dedupeByIntegrationAccountId(options);
  if (!connection.accountId) return [];

  return [
    {
      integrationAccountId: connection.accountId,
      name: fallbackLabel,
      externalAccountId: null,
    },
  ];
}

function fromIntegrationSummary(
  platform: IntegrationSummaryPlatform | undefined,
  fallbackLabel: string,
): OrganicMetricAccountOption[] {
  return dedupeByIntegrationAccountId(
    (platform?.accounts ?? [])
      .map((account) => ({
        integrationAccountId: account.integrationAccountId,
        name: account.name || fallbackLabel,
        externalAccountId: account.externalAccountId ?? null,
      }))
      .filter((account) => account.integrationAccountId.length > 0),
  );
}

/** What an account with no name of its own is called, per platform, in the reader's language. */
export type MetricAccountFallbackLabels = Record<keyof OrganicMetricAccountsByPlatform, string>;

const ENGLISH_FALLBACK_LABELS: MetricAccountFallbackLabels = {
  instagram: 'Instagram account',
  facebook: 'Facebook Page',
  tiktok: 'TikTok account',
  youtube: 'YouTube channel',
  linkedin: 'LinkedIn organization',
  x: 'X account',
};

export function deriveMetricAccountsByPlatform(params: {
  integrationSummary: MetricIntegrationSummary | null;
  onboardingConnections: {
    instagram: OnboardingConnectionState;
    facebook: OnboardingConnectionState;
    tiktok?: OnboardingConnectionState;
  };
  fallbackLabels?: MetricAccountFallbackLabels;
}): OrganicMetricAccountsByPlatform {
  const labels = params.fallbackLabels ?? ENGLISH_FALLBACK_LABELS;
  const summaryInstagram = params.integrationSummary
    ? fromIntegrationSummary(params.integrationSummary.instagram, labels.instagram)
    : [];
  const summaryFacebook = params.integrationSummary
    ? fromIntegrationSummary(params.integrationSummary.facebook, labels.facebook)
    : [];
  const summaryTikTok = params.integrationSummary
    ? fromIntegrationSummary(params.integrationSummary.tiktok, labels.tiktok)
    : [];
  const summaryYouTube = params.integrationSummary
    ? fromIntegrationSummary(params.integrationSummary.youtube, labels.youtube)
    : [];
  const summaryLinkedIn = params.integrationSummary
    ? fromIntegrationSummary(params.integrationSummary.linkedin, labels.linkedin)
    : [];
  const summaryX = params.integrationSummary
    ? fromIntegrationSummary(params.integrationSummary.x, labels.x)
    : [];

  return {
    instagram:
      summaryInstagram.length > 0
        ? summaryInstagram
        : toMetricAccountOptions(params.onboardingConnections.instagram, labels.instagram),
    facebook:
      summaryFacebook.length > 0
        ? summaryFacebook
        : toMetricAccountOptions(params.onboardingConnections.facebook, labels.facebook),
    tiktok:
      summaryTikTok.length > 0
        ? summaryTikTok
        : params.onboardingConnections.tiktok
          ? toMetricAccountOptions(params.onboardingConnections.tiktok, labels.tiktok)
          : [],
    // YouTube is connected via Google OAuth (no onboarding-connection lane), so it
    // is sourced from the integration summary only.
    youtube: summaryYouTube,
    linkedin: summaryLinkedIn,
    x: summaryX,
  };
}
