import { getTranslations } from 'next-intl/server';
import { NotificationPreferences } from '@/components/notifications/NotificationPreferences';
import { OptimizerNotificationsSection } from '@/components/settings/account/OptimizerNotificationsSection';
import { SettingsPage, sectionMetadata } from '@/components/settings/shell/SettingsPage';
import { SettingsSection } from '@/components/settings/shell/SettingsSection';
import { getSettingsContext } from '@/lib/settings/context.server';

export const generateMetadata = () => sectionMetadata('notifications');

export default async function NotificationsSettingsPage() {
  const [t, { brand }] = await Promise.all([getTranslations('settings'), getSettingsContext()]);
  return (
    <SettingsPage section="notifications">
      <SettingsSection title={t('m_753a22b2eb')} description={t('m_014e36fa40')}>
        <NotificationPreferences />
      </SettingsSection>
      {/* Yours, but per brand: whether Continuum messages you when it moves this brand's budgets. */}
      {brand ? (
        <SettingsSection
          title={t('notificationsForBrand', { brand: brand.name })}
          description={t('m_5723bb19c6')}
        >
          <OptimizerNotificationsSection brandId={brand.id} brandName={brand.name} />
        </SettingsSection>
      ) : null}
    </SettingsPage>
  );
}
