import { getTranslations } from 'next-intl/server';
import { UserBrandsPanel } from '@/components/settings/account/UserBrandsPanel';
import { SettingsPage, sectionMetadata } from '@/components/settings/shell/SettingsPage';
import { SettingsSection } from '@/components/settings/shell/SettingsSection';
import { getSettingsContext } from '@/lib/settings/context.server';

export const generateMetadata = () => sectionMetadata('brands');

export default async function BrandsSettingsPage() {
  const [t, { permissions }] = await Promise.all([
    getTranslations('settings'),
    getSettingsContext(),
  ]);
  return (
    <SettingsPage section="brands">
      <SettingsSection title={t('m_4d9e35c63c')} description={t('m_03080d6fe4')}>
        <UserBrandsPanel permissions={permissions} />
      </SettingsSection>
    </SettingsPage>
  );
}
