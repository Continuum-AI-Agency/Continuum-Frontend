import { getTranslations } from 'next-intl/server';
import { BrandDocumentsSection } from '@/components/settings/BrandDocumentsSection';
import { BrandGuidelineSection } from '@/components/settings/BrandGuidelineSection';
import { SettingsPage, sectionMetadata, withBrand } from '@/components/settings/shell/SettingsPage';
import { SettingsSection } from '@/components/settings/shell/SettingsSection';
import { RunStrategicAnalysisButton } from '@/components/strategic-analyses/RunStrategicAnalysisButton';
import { fetchBrandDocuments } from '@/lib/brands/documents';

export const generateMetadata = () => sectionMetadata('knowledge');

export default function KnowledgeSettingsPage() {
  return withBrand('knowledge', async ({ brand }) => {
    const [t, documents] = await Promise.all([
      getTranslations('settings'),
      fetchBrandDocuments(brand.id),
    ]);
    return (
      <SettingsPage section="knowledge">
        <SettingsSection
          title={t('m_dec1fccaba')}
          description={t('m_d4d6eb332b')}
          action={<RunStrategicAnalysisButton brandProfileId={brand.id} compact />}
        >
          <BrandDocumentsSection brandId={brand.id} documents={documents} />
        </SettingsSection>
        <SettingsSection title={t('m_03693dc0e0')} description={t('m_cb4956899a')}>
          <BrandGuidelineSection brandId={brand.id} />
        </SettingsSection>
      </SettingsPage>
    );
  });
}
