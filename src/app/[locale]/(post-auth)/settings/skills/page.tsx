import { getTranslations } from 'next-intl/server';
import { SkillsSettingsSection } from '@/components/settings/brand/SkillsSettingsSection';
import { SettingsPage, sectionMetadata, withBrand } from '@/components/settings/shell/SettingsPage';
import { SettingsSection } from '@/components/settings/shell/SettingsSection';

export const generateMetadata = () => sectionMetadata('skills');

export default function SkillsSettingsPage() {
  return withBrand('skills', async ({ brand }) => {
    const t = await getTranslations('settings');
    return (
      <SettingsPage section="skills">
        <SettingsSection title={t('m_8d39314955')} description={t('m_7104f736cb')}>
          <SkillsSettingsSection brandId={brand.id} />
        </SettingsSection>
      </SettingsPage>
    );
  });
}
