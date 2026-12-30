import { useTranslations } from 'next-intl';
import {
  type AssignerTrackEvent,
  BrandAssetAssigner,
} from '@/components/integrations/BrandAssetAssigner';
import { useOnboarding } from '@/components/onboarding/providers/OnboardingContext';
import { type OnboardingEventName, trackOnboardingEvent } from '@/lib/onboarding/telemetry';

const ONBOARDING_EVENT_BY_ASSIGNER_EVENT: Record<AssignerTrackEvent, OnboardingEventName> = {
  asset_assigned: 'onboarding_asset_assigned',
  asset_unassigned: 'onboarding_asset_unassigned',
  assets_cleared: 'onboarding_assets_cleared',
  oauth_started: 'onboarding_oauth_started',
  oauth_completed: 'onboarding_oauth_completed',
  oauth_failed: 'onboarding_oauth_failed',
};

export function IntegrationsScreen() {
  const tUi = useTranslations('onboarding');

  const { brandId } = useOnboarding();

  return (
    <div className="flex w-full flex-1 flex-col">
      <BrandAssetAssigner
        inlineProviders
        className="space-y-2 [&>div:empty]:hidden"
        brandId={brandId}
        onTrack={(event, payload) =>
          trackOnboardingEvent(ONBOARDING_EVENT_BY_ASSIGNER_EVENT[event], payload)
        }
        renderHeader={({ assignedCount, clearAll, clearing }) => (
          <div className="flex flex-wrap items-start justify-between gap-2">
            <p className="max-w-prose text-sm text-muted-foreground">{tUi('m_83f03bc191')}</p>
            {assignedCount > 0 && (
              <button
                type="button"
                onClick={clearAll}
                disabled={clearing}
                className="min-h-8 rounded-sm px-2 text-sm text-muted-foreground underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring hover:text-foreground hover:underline disabled:opacity-50"
              >
                {clearing ? tUi('m_bc7a2b5869') : tUi('m_c043160a89')}
              </button>
            )}
          </div>
        )}
      />
    </div>
  );
}
