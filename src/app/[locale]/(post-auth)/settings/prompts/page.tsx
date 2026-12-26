import { getTranslations } from 'next-intl/server';
import { PromptsSettingsSection } from '@/components/settings/brand/PromptsSettingsSection';
import { SettingsPage, sectionMetadata, withBrand } from '@/components/settings/shell/SettingsPage';
import { SettingsSection } from '@/components/settings/shell/SettingsSection';

export const generateMetadata = () => sectionMetadata('prompts');

export default function PromptsSettingsPage() {
  return withBrand('prompts', async ({ brand }) => {
    const t = await getTranslations('settings');
    return (
      <SettingsPage section="prompts">
        <SettingsSection title={t('m_f693e7340a')} description={t('m_78aaf9c185')}>
          <PromptsSettingsSection brandId={brand.id} />
        </SettingsSection>
      </SettingsPage>
    );
  });
}
