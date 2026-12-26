import { getTranslations } from 'next-intl/server';
import { MyConnectionsSharingSection } from '@/components/integrations/MyConnectionsSharingSection';
import { UserConnectionsSwitcher } from '@/components/settings/account/UserConnectionsSwitcher';
import { SettingsPage, sectionMetadata } from '@/components/settings/shell/SettingsPage';
import { SettingsSection } from '@/components/settings/shell/SettingsSection';
import {
  createEmptyUserIntegrationSummary,
  fetchFigmaAccountNames,
  fetchProviderReconnectPrompts,
  fetchUserIntegrationSummary,
} from '@/lib/integrations/userIntegrations';
import { getSettingsContext } from '@/lib/settings/context.server';

export const generateMetadata = () => sectionMetadata('connections');

export default async function ConnectionsSettingsPage() {
  const [t, { user }] = await Promise.all([getTranslations('settings'), getSettingsContext()]);
  // Reconnect prompts read the summary; the Figma names do not, so they load beside it.
  const [summary, figmaAccounts] = user
    ? await Promise.all([fetchUserIntegrationSummary(user.id), fetchFigmaAccountNames(user.id)])
    : [createEmptyUserIntegrationSummary(), []];
  const reconnectPrompts = user ? await fetchProviderReconnectPrompts(user.id, summary) : [];

  return (
    <SettingsPage section="connections">
      <SettingsSection title={t('m_0e0a6ba495')} description={t('m_f385058e96')}>
        <UserConnectionsSwitcher
          integrations={summary}
          reconnectPrompts={reconnectPrompts}
          figmaAccounts={figmaAccounts}
        />
      </SettingsSection>
      {user?.id ? <MyConnectionsSharingSection userId={user.id} /> : null}
    </SettingsPage>
  );
}
