import { getTranslations } from 'next-intl/server';
import { ChatConnectionsSection } from '@/components/settings/account/ChatConnectionsSection';
import { BrandPulseSection } from '@/components/settings/brand/BrandPulseSection';
import { BrandSlackRoomsSection } from '@/components/settings/brand/BrandSlackRoomsSection';
import { BrandSlackWorkspacesSection } from '@/components/settings/brand/BrandSlackWorkspacesSection';
import { SettingsPage, sectionMetadata, withBrand } from '@/components/settings/shell/SettingsPage';
import { SettingsSection } from '@/components/settings/shell/SettingsSection';
import { fetchBrandProfileDetails } from '@/lib/brands/profile';
import { fetchPulseRecipients } from '@/lib/brands/pulseRecipients';

export const generateMetadata = () => sectionMetadata('messaging');

export default function MessagingSettingsPage() {
  return withBrand('messaging', async ({ brand, access }) => {
    const [t, profile, pulseRecipients] = await Promise.all([
      getTranslations('settings'),
      fetchBrandProfileDetails(brand.id).catch((error) => {
        console.error(`[settings] Failed to load brand profile ${brand.id}`, error);
        return null;
      }),
      fetchPulseRecipients(brand.id),
    ]);

    return (
      <SettingsPage section="messaging">
        <SettingsSection
          title={t('m_b0317efbf5')}
          description={t('m_c124d3fb89')}
          readOnly={access.canManageSlackWorkspaces ? null : t('readOnlyAdmins')}
        >
          <BrandSlackWorkspacesSection
            key={brand.id}
            brandId={brand.id}
            canManage={access.canManageSlackWorkspaces}
          />
        </SettingsSection>
        {/* Operator-gated, unlike installing a workspace: an operator runs day-to-day delivery
            without owning the install. */}
        <SettingsSection
          title={t('m_600ba8d6dd')}
          description={t('m_1042ccfbfd')}
          readOnly={access.canManageSlackRooms ? null : t('readOnlyOperators')}
        >
          <BrandSlackRoomsSection
            key={brand.id}
            brandId={brand.id}
            canManage={access.canManageSlackRooms}
          />
        </SettingsSection>
        <SettingsSection title={t('m_6c017c7903')} description={t('m_fcf432b361')}>
          <ChatConnectionsSection brandId={brand.id} brandName={brand.name} />
        </SettingsSection>
        <SettingsSection
          title={t('m_b1730daf81')}
          description={t('m_7343c12bb1')}
          readOnly={access.canEditBrand ? null : t('readOnlyAdmins')}
        >
          <BrandPulseSection
            brandId={brand.id}
            optIn={profile?.emailReportOptIn ?? true}
            recipients={pulseRecipients}
            ownerUserId={profile?.createdBy ?? null}
            canEdit={access.canEditBrand}
          />
        </SettingsSection>
      </SettingsPage>
    );
  });
}
