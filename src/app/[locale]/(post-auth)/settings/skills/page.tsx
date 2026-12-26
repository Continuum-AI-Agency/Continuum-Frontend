import { getTranslations } from 'next-intl/server';
import { SkillsSettingsSection } from '@/components/settings/brand/SkillsSettingsSection';
import { LazyPromptsSettingsSection } from '@/components/settings/lazySections';
import { SettingsPage, sectionMetadata, withBrand } from '@/components/settings/shell/SettingsPage';
import { SettingsSection } from '@/components/settings/shell/SettingsSection';

export const generateMetadata = () => sectionMetadata('skills');

export default function SkillsSettingsPage() {
  return withBrand('skills', async ({ brand, access }) => {
    const t = await getTranslations('settings');
    return (
      <SettingsPage section="skills">
        <SettingsSection title={t('m_8d39314955')} description={t('m_7104f736cb')}>
          <SkillsSettingsSection brandId={brand.id} canEdit={access.canEditLibraries} />
        </SettingsSection>
        <SettingsSection id="prompts" title={t('m_f693e7340a')} description={t('m_78aaf9c185')}>
          <LazyPromptsSettingsSection brandId={brand.id} canEdit={access.canEditLibraries} />
        </SettingsSection>
      </SettingsPage>
    );
  });
}