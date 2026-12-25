import { getTranslations } from 'next-intl/server';
import { BrandGrantsSection } from '@/components/integrations/BrandGrantsSection';
import { ElevenLabsKeySection } from '@/components/settings/account/ElevenLabsKeySection';
import { BrandAdNamingSection } from '@/components/settings/brand/BrandAdNamingSection';
import { BrandIntegrationsSwitcher } from '@/components/settings/brand/BrandIntegrationsSwitcher';
import { SettingsPage, sectionMetadata, withBrand } from '@/components/settings/shell/SettingsPage';
import { SettingsSection } from '@/components/settings/shell/SettingsSection';
import { fetchBrandAdNamingSchema } from '@/lib/brands/adNaming';
import { fetchAccountSyncTimes } from '@/lib/integrations/accountSyncTimes';
import { fetchBrandIntegrationSummary } from '@/lib/integrations/brandProfile';
import { fetchOwnedConnections } from '@/lib/integrations/ownedConnections';
import { ensureOnboardingState } from '@/lib/onboarding/storage';
import { createBrandProfileRepository } from '@/lib/repositories/brandProfile';

export const generateMetadata = () => sectionMetadata('integrations');

export default function IntegrationsSettingsPage() {
  return withBrand('integrations', async ({ brand, access, user }) => {
    const [t, integrationSummary, members, adNamingSchema, ownedConnections] = await Promise.all([
      getTranslations('settings'),
      fetchBrandIntegrationSummary(brand.id),
      createBrandProfileRepository().fetchMembers(brand.id),
      fetchBrandAdNamingSchema(brand.id, 'meta'),
      user ? fetchOwnedConnections(user.id) : [],
      ensureOnboardingState(brand.id),
    ]);
    // Sync times are per assigned account, so they need the summary first.
    const syncTimes = await fetchAccountSyncTimes(integrationSummary);

    return (
      <SettingsPage section="integrations">
        <SettingsSection title={t('m_b3d2a2c0b3')} description={t('m_85e84b359e')}>
          <BrandIntegrationsSwitcher
            initialSummary={integrationSummary}
            members={members}
            currentUserId={user?.id ?? ''}
            ownedConnections={ownedConnections}
            syncTimes={syncTimes}
          />
        </SettingsSection>
        <SettingsSection title={t('m_ed20ee5ffe')} description={t('m_3df65c88be')}>
          <BrandGrantsSection brandProfileId={brand.id} />
        </SettingsSection>
        <SettingsSection
          title={t('m_7b3ee90365')}
          description={t('m_b3fd19e480')}
          readOnly={access.canEditAdNaming ? null : t('readOnlyOperators')}
        >
          <BrandAdNamingSection
            key={brand.id}
            brandId={brand.id}
            platform="meta"
            initial={adNamingSchema}
            canEdit={access.canEditAdNaming}
          />
        </SettingsSection>
        <SettingsSection title={t('m_5165369124')} description={t('m_b77bfe2289')}>
          <ElevenLabsKeySection key={brand.id} brandId={brand.id} />
        </SettingsSection>
      </SettingsPage>
    );
  });
}
