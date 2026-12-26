import { getTranslations } from 'next-intl/server';
import { ProjectsSettingsSection } from '@/components/settings/projects/ProjectsSettingsSection';
import { SettingsPage, sectionMetadata, withBrand } from '@/components/settings/shell/SettingsPage';
import { SettingsSection } from '@/components/settings/shell/SettingsSection';

export const generateMetadata = () => sectionMetadata('projects');

export default function ProjectsSettingsPage() {
  return withBrand('projects', async ({ brand }) => {
    const t = await getTranslations('settings');
    return (
      <SettingsPage section="projects">
        <SettingsSection title={t('m_53e890d5f0')} description={t('m_62af1136e7')}>
          <ProjectsSettingsSection brandId={brand.id} />
        </SettingsSection>
      </SettingsPage>
    );
  });
}
