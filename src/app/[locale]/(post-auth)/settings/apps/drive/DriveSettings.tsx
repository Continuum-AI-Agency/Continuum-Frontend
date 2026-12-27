import { useTranslations } from 'next-intl';
import { SettingsSection } from '@/components/settings/shell/SettingsSection';
import { LazyDriveAppTokens, LazyDriveBrands, LazyDriveCliDownloads } from './lazyDrive';

/** Everything Drive, on Connected apps. #storage is the anchor the Library storage meter links to. */
export function DriveSettings({ email }: { email: string }) {
  const tUi = useTranslations('settings');

  return (
    <section
      id="drive"
      aria-labelledby="settings-drive-title"
      className="scroll-mt-4 space-y-[var(--page-section-gap)] pt-2"
    >
      <header className="space-y-1">
        <h2
          id="settings-drive-title"
          className="text-base font-semibold tracking-tight text-foreground"
        >
          {tUi('sectionDrive')}
        </h2>
        <p className="max-w-prose text-pretty text-sm text-muted-foreground">
          {tUi('sectionDriveDescription')}
        </p>
      </header>
      <SettingsSection title={tUi('m_a975cb8282')} description={tUi('m_9e42f5ce48')}>
        <LazyDriveAppTokens />
      </SettingsSection>
      <div id="storage" className="scroll-mt-4">
        <LazyDriveBrands email={email} />
      </div>
      <SettingsSection title={tUi('m_f0184918ee')} description={tUi('m_d37284ffa7')}>
        <LazyDriveCliDownloads />
      </SettingsSection>
    </section>
  );
}
