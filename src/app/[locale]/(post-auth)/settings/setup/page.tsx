import { BrandActivationSection } from '@/components/settings/brand/BrandActivationSection';
import { SetupChecklist } from '@/components/settings/brand/SetupChecklist';
import { SettingsPage, sectionMetadata, withBrand } from '@/components/settings/shell/SettingsPage';
import { getSetupProgress } from '@/lib/settings/context.server';

export const generateMetadata = () => sectionMetadata('setup');

export default function SetupSettingsPage() {
  return withBrand('setup', async () => {
    const progress = await getSetupProgress();
    return (
      <SettingsPage section="setup">
        {progress ? <SetupChecklist progress={progress} /> : null}
        <BrandActivationSection />
      </SettingsPage>
    );
  });
}
