import { cookies } from 'next/headers';
import { getTranslations } from 'next-intl/server';
import { SignOutEverywhereSection } from '@/components/settings/account/SignOutEverywhereSection';
import { UserProfileSection } from '@/components/settings/account/UserProfileSection';
import { SettingsPage, sectionMetadata } from '@/components/settings/shell/SettingsPage';
import { SettingsSection } from '@/components/settings/shell/SettingsSection';
import { isImpersonationMarked } from '@/lib/auth/impersonation';
import { getSettingsContext } from '@/lib/settings/context.server';

export const generateMetadata = () => sectionMetadata('profile');

export default async function ProfileSettingsPage() {
  const [t, { user, email }, cookieStore] = await Promise.all([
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
      <SettingsSection title={t('sessions_6fa3cbf')}>
        <SignOutEverywhereSection impersonating={isImpersonationMarked(cookieStore)} />
      </SettingsSection>
    </SettingsPage>
  );
}
