import { Suspense } from 'react';
import { ClassicHomeNotice } from '@/components/dashboard/ClassicHomeNotice';
import { deriveDashboardSetup, hasAnyAccount } from '@/components/dashboard/first-run/setupState';
import { HomeBaseDashboard } from '@/components/dashboard/HomeBaseDashboard';
import { resolveHomePresentation } from '@/components/dashboard/home-board/homePresentation';
import { AllDashboardDataWrapper } from '@/components/dashboard/server/AllDashboardDataWrapper';
import { HomeBoardDataWrapper } from '@/components/dashboard/server/HomeBoardDataWrapper';
import { OrganicDashboardDataWrapper } from '@/components/dashboard/server/OrganicDashboardDataWrapper';
import {
  HomeBoardSkeleton,
  PaidWidgetSkeleton,
  WidgetSkeleton,
} from '@/components/dashboard/skeletons/DashboardSkeletons';
import { PaidDashboardView } from '@/components/dashboard/views/lazyViews';
import { fetchBrandBook } from '@/lib/brands/brandBook';
import { hasReadableAccount } from '@/lib/home/brandSignals';
import { fetchBrandIntegrationSummary } from '@/lib/integrations/brandProfile';
import { fetchUserIntegrationSummary } from '@/lib/integrations/userIntegrations';
import { BrandLanguageMessages } from './BrandLanguageMessages';

// The Home board as it was before Live, for a brand the Backend does not serve Live to yet (the
// beta allowlist answers `live_not_enabled`, or this Backend has no Live routes). Same URL, same
// components: the Backend's answer decides, not a flag. Every text on it reads in the brand's
// language (BrandLanguageMessages; the reading itself is written in it, brandReading.server.ts).

function resolveDashboardView(value: string | string[] | undefined) {
  return value === 'paid' || value === 'all' || value === 'organic' ? value : 'overview';
}

type ClassicHomeProps = {
  brandId: string;
  brandName: string | null;
  userId: string | null;
  view: string | string[] | undefined;
  homeDraft: string | string[] | undefined;
  /** /dashboard/classic while the old Inicio sits beside Live; /dashboard otherwise. */
  basePath?: string;
  /** Until when the old Inicio stays beside Live: the page then says so above itself. */
  classicHomeUntil?: string | null;
};

export async function ClassicHome({
  brandId,
  brandName,
  userId,
  view,
  homeDraft,
  basePath,
  classicHomeUntil = null,
}: ClassicHomeProps) {
  const presentation = resolveHomePresentation(homeDraft, process.env.NODE_ENV);
  // fetchBrandIntegrationSummary is React-cache()d and is called again inside
  // OrganicDashboardDataWrapper, so this does not add a second round-trip for the organic view.
  const [brandIntegrations, userIntegrations, brandBook] = await Promise.all([
    fetchBrandIntegrationSummary(brandId),
    userId ? fetchUserIntegrationSummary(userId) : Promise.resolve(null),
    fetchBrandBook(brandId),
  ]);

  const setup = deriveDashboardSetup({
    hasConnectedProviders: hasAnyAccount(userIntegrations),
    // The reading's own notion: an MCC or a GA4 property alone is not an account the Home reads.
    hasAssignedAccounts: hasReadableAccount(brandIntegrations),
    brandBook,
  });

  // A brand with nothing connected shows the board in setup mode (its setup tile leads, read from
  // what onboarding learned); views other than the Home wait for data.
  const activeView = setup.hasConnectedData ? resolveDashboardView(view) : 'overview';

  const activeViewSlot =
    activeView === 'paid' ? (
      <Suspense fallback={<PaidWidgetSkeleton />}>
        <PaidDashboardView brandId={brandId} />
      </Suspense>
    ) : activeView === 'all' ? (
      <Suspense fallback={<WidgetSkeleton />}>
        <AllDashboardDataWrapper brandId={brandId} />
      </Suspense>
    ) : activeView === 'organic' ? (
      <Suspense fallback={<WidgetSkeleton />}>
        <OrganicDashboardDataWrapper brandId={brandId} />
      </Suspense>
    ) : (
      <Suspense fallback={<HomeBoardSkeleton />}>
        <HomeBoardDataWrapper
          presentation={presentation}
          brandBookRefreshedAt={brandBook?.refreshed_at ?? null}
          brandId={brandId}
          brandName={brandName}
          setup={setup}
          userId={userId}
        />
      </Suspense>
    );

  return (
    <BrandLanguageMessages brandId={brandId}>
      <HomeBaseDashboard
        activeView={activeView}
        activeViewSlot={activeViewSlot}
        setup={setup}
        brandBookRefreshedAt={brandBook?.refreshed_at ?? null}
        basePath={basePath}
        notice={classicHomeUntil ? <ClassicHomeNotice until={classicHomeUntil} /> : null}
      />
    </BrandLanguageMessages>
  );
}
