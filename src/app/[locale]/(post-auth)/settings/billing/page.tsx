import { getTranslations } from 'next-intl/server';
import { BrandBillingPanel } from '@/components/settings/brand/BrandBillingPanel';
import { SettingsPage, sectionMetadata, withBrand } from '@/components/settings/shell/SettingsPage';
import { SettingsSection } from '@/components/settings/shell/SettingsSection';

export const generateMetadata = () => sectionMetadata('billing');

export default function BillingSettingsPage() {
  return withBrand('billing', async ({ brandAccess }) => {
    const t = await getTranslations('settings');
    return (
      <SettingsPage section="billing">
        <SettingsSection title={t('m_1448f8b233')} description={t('m_051916a367')}>
          <BrandBillingPanel billingLive={brandAccess.billingLive} />
        </SettingsSection>
      </SettingsPage>
    );
  });
}
