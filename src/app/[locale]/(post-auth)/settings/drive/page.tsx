import { getTranslations } from 'next-intl/server';
import { SettingsPage, sectionMetadata } from '@/components/settings/shell/SettingsPage';
import { getSettingsContext } from '@/lib/settings/context.server';
import { DriveSettings } from './DriveSettings';

export const generateMetadata = () => sectionMetadata('drive');

export default async function DriveSettingsPage() {
  const [t, { email }] = await Promise.all([getTranslations('settings'), getSettingsContext()]);
  return (
    <SettingsPage section="drive">
      <DriveSettings email={email || t('m_ba10ca9cf0')} />
    </SettingsPage>
  );
}
