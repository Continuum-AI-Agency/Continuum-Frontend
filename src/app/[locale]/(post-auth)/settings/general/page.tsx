import { PUBLISH_PROVENANCE_RELEASED } from '@continuum/contracts';
import { getTranslations } from 'next-intl/server';
import { BrandDangerZone } from '@/components/settings/brand/BrandDangerZone';
import { BrandIdentityHeader } from '@/components/settings/brand/BrandIdentityHeader';
import { BrandIdentitySection } from '@/components/settings/brand/BrandIdentitySection';
import { LazyPublishProvenanceSection } from '@/components/settings/brand/PublishProvenance/LazyPublishProvenanceSection';
import { SettingsPage, sectionMetadata, withBrand } from '@/components/settings/shell/SettingsPage';
import { SettingsSection } from '@/components/settings/shell/SettingsSection';
import { fetchBrandProfileDetails } from '@/lib/brands/profile';

export const generateMetadata = () => sectionMetadata('general');

export default function GeneralSettingsPage() {
  return withBrand('general', async ({ brand, access }) => {
    const [t, profile] = await Promise.all([
      getTranslations('settings'),
      // Rejects rather than returning empty (its test says so); the name falls back below, so an
      // unreadable brand row costs this card its details, not the whole section.
      fetchBrandProfileDetails(brand.id).catch((error) => {
        console.error(`[settings] Failed to load brand profile ${brand.id}`, error);
        return null;
      }),
    ]);
    const brandName = profile?.name ?? brand.name;
    const readOnly = access.canEditBrand ? null : t('readOnlyAdmins');

    return (
      <SettingsPage section="general">
        <BrandIdentityHeader brandId={brand.id} name={brandName} logoUrl={brand.logoUrl} />
        <SettingsSection
          title={t('m_4b1efd53a2')}
          description={t('m_6a1ca7f0a2')}
          readOnly={readOnly}
        >
          <BrandIdentitySection
            key={brand.id}
            brandName={brandName}
            logoPath={profile?.logoPath ?? null}
            profile={profile ?? undefined}
            canEdit={access.canEditBrand}
            contentLanguage={profile?.contentLanguage ?? null}
            timezone={profile?.timezone ?? 'UTC'}
          />
        </SettingsSection>
        {/* Hidden until the owner's recorded legal sign-off flips the contracts constant. */}
        {PUBLISH_PROVENANCE_RELEASED ? <LazyPublishProvenanceSection brandId={brand.id} /> : null}
        {access.canDeleteBrand ? (
          <SettingsSection
            title={t('m_963a652eae')}
            description={t('m_bc3d6d79a9')}
            variant="danger"
          >
            <BrandDangerZone brandName={brandName} hasProfile={Boolean(profile)} canDelete />
          </SettingsSection>
        ) : null}
      </SettingsPage>
    );
  });
}
