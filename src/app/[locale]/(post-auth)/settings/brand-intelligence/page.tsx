import { getTranslations } from 'next-intl/server';
import { BrandGuidelineSection } from '@/components/settings/BrandGuidelineSection';
import { BrandBookEmptyState } from '@/components/settings/brand/BrandBookEmptyState';
import { BrandIntelligenceWorkspace } from '@/components/settings/brand/BrandIntelligenceWorkspace';
import { DesignSystemSection } from '@/components/settings/brand/DesignSystemSection';
import { LazyBrandDocumentsSection } from '@/components/settings/lazySections';
import { SettingsPage, sectionMetadata, withBrand } from '@/components/settings/shell/SettingsPage';
import { SettingsSection } from '@/components/settings/shell/SettingsSection';
import { RunStrategicAnalysisButton } from '@/components/strategic-analyses/RunStrategicAnalysisButton';
import { fetchBrandBook } from '@/lib/brands/brandBook';
import { fetchBrandIntelligenceOverview } from '@/lib/brands/brandIntelligence.server.ts';
import { fetchBrandDocuments } from '@/lib/brands/documents';
import type { AgentRequestPayload } from '@/lib/onboarding/agentClient';
import { mapOnboardingStateToAgentPayload } from '@/lib/onboarding/mapping';
import { fetchOnboardingState } from '@/lib/onboarding/storage';

export const generateMetadata = () => sectionMetadata('brand-intelligence');

export default function BrandIntelligenceSettingsPage() {
  return withBrand('brand-intelligence', async ({ brand, access, user }) => {
    const canEdit = access.canEditBrandDna;
    // The onboarding state builds the payload that starts the first-time run when the book is not
    // ready yet and a re-analysis once it is; read it alongside the book, not after it.
    const needsPayload = Boolean(user?.id);
    const [t, brandBook, overview, documents, onboardingState] = await Promise.all([
      getTranslations('settings'),
      fetchBrandBook(brand.id),
      fetchBrandIntelligenceOverview(brand.id),
      fetchBrandDocuments(brand.id),
      needsPayload ? fetchOnboardingState(brand.id) : Promise.resolve(null),
    ]);

    let generationPayload: AgentRequestPayload | null = null;
    if (user?.id && onboardingState && (!brandBook?.present || canEdit)) {
      const mapped = mapOnboardingStateToAgentPayload(brand.id, user.id, onboardingState);
      // The canonical brand record name over the mapper's derived fallback.
      const brandName = brand.name !== 'Untitled Brand' ? brand.name : mapped.runContext.brand_name;
      generationPayload = {
        ...mapped,
        brandProfile: { ...mapped.brandProfile, brand_name: brandName },
        runContext: { ...mapped.runContext, brand_name: brandName },
      };
    }

    return (
      <SettingsPage section="brand-intelligence">
        <SettingsSection title={t('m_3c41409a2e')} description={t('m_887acf7fca')}>
          <BrandIntelligenceWorkspace
            brandId={brand.id}
            brandName={brand.name}
            brandBook={brandBook}
            initialOverview={overview}
            canEdit={canEdit}
            reanalysisPayload={generationPayload}
          />
          {!brandBook?.present && generationPayload ? (
            <div className="mt-6 border-t border-border/60 pt-6">
              <BrandBookEmptyState
                brandId={brand.id}
                brandName={brand.name}
                payload={generationPayload}
              />
            </div>
          ) : null}
        </SettingsSection>
        {/* The approved Brand Book and Design System are the source layer; derived intelligence
            can guide them but does not silently rewrite them. */}
        <DesignSystemSection brandId={brand.id} />
        {/* What the Brand DNA is built from: the brand's documents, and the guideline made of them. */}
        <SettingsSection
          id="knowledge"
          title={t('m_dec1fccaba')}
          description={t('m_d4d6eb332b')}
          action={<RunStrategicAnalysisButton brandProfileId={brand.id} compact />}
        >
          <LazyBrandDocumentsSection brandId={brand.id} documents={documents} />
        </SettingsSection>
        <SettingsSection title={t('m_03693dc0e0')} description={t('m_cb4956899a')}>
          <BrandGuidelineSection brandId={brand.id} />
        </SettingsSection>
      </SettingsPage>
    );
  });
}
