import { getTranslations } from 'next-intl/server';
import { McpActivityTable } from '@/components/settings/account/McpActivityTable';
import { McpConnectionsSection } from '@/components/settings/account/McpConnectionsSection';
import { SettingsPage, sectionMetadata } from '@/components/settings/shell/SettingsPage';
import { SettingsSection } from '@/components/settings/shell/SettingsSection';
import { GlossaryTooltip } from '@/components/shared/glossary';
import { getSettingsContext } from '@/lib/settings/context.server';
import { DriveSettings } from './drive/DriveSettings';

export const generateMetadata = () => sectionMetadata('apps');

export default async function ConnectedAppsSettingsPage() {
  const [t, { email }] = await Promise.all([getTranslations('settings'), getSettingsContext()]);
  return (
    <SettingsPage section="apps">
      <SettingsSection
        title={t('m_8f5e8efc6c')}
        description={
          <>
            <GlossaryTooltip termKey="mcp">MCP</GlossaryTooltip>
            {t('m_6b83e2ea1c')}
          </>
        }
      >
        <McpConnectionsSection />
      </SettingsSection>
      <SettingsSection
        title={t('m_f12eb2ef76')}
        description={
          <>
            {t('m_25eb052cce')} <GlossaryTooltip termKey="mcp">MCP</GlossaryTooltip>
            {t('m_5281630551')}
          </>
        }
      >
        <McpActivityTable />
      </SettingsSection>
      <DriveSettings email={email || t('m_ba10ca9cf0')} />
    </SettingsPage>
  );
}
