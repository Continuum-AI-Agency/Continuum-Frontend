import { cookies } from 'next/headers';
import { getTranslations } from 'next-intl/server';
import { SignOutEverywhereSection } from '@/components/settings/account/SignOutEverywhereSection';
import { UserProfileSection } from '@/components/settings/account/UserProfileSection';
import {
  LazyNotificationPreferences,
  LazyOptimizerNotificationsSection,
} from '@/components/settings/lazySections';
import { SettingsPage, sectionMetadata } from '@/components/settings/shell/SettingsPage';
import { SettingsSection } from '@/components/settings/shell/SettingsSection';
import { isImpersonationMarked } from '@/lib/auth/impersonation';
import { getSettingsContext } from '@/lib/settings/context.server';

export const generateMetadata = () => sectionMetadata('profile');

export default async function ProfileSettingsPage() {
  const [t, { user, email, brand }, cookieStore] = await Promise.all([
    getTranslations('settings'),
    getSettingsContext(),
    cookies(),
  ]);
  return (
    <SettingsPage section="profile">
      <SettingsSection title={t('m_c1c9cbe699')} description={t('m_f6ce988030')}>
        <UserProfileSection
          email={email || 'Unknown'}
          name={user?.user_metadata?.full_name ?? null}
          lastSignIn={null}
        />
      </SettingsSection>
      <SettingsSection
        id="notifications"
        title={t('m_753a22b2eb')}
        description={t('m_014e36fa40')}
      >
        <LazyNotificationPreferences />
      </SettingsSection>
      {/* Yours, but per brand: whether Continuum messages you when it moves this brand's budgets. */}
      {brand ? (
        <SettingsSection
          title={t('notificationsForBrand', { brand: brand.name })}
          description={t('m_5723bb19c6')}
        >
          <LazyOptimizerNotificationsSection brandId={brand.id} brandName={brand.name} />
        </SettingsSection>
      ) : null}
      <SettingsSection title={t('sessions_6fa3cbf')}>
        <SignOutEverywhereSection impersonating={isImpersonationMarked(cookieStore)} />
      </SettingsSection>
    </SettingsPage>
  );
}
