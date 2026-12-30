import { redirect } from 'next/navigation';
import { isPlaceholderBrandName } from '@/components/onboarding/v2/brandName';
import { OnboardingExperience } from '@/components/onboarding/v2/OnboardingExperience';
import { ActiveBrandProvider } from '@/components/providers/ActiveBrandProvider';
import { claimsIdentityOf } from '@/lib/auth/claims';
import { isStaffUser } from '@/lib/auth/staff';
import { readBrandAccess } from '@/lib/billing/brandAccess.server';
import { getActiveBrandContext } from '@/lib/brands/active-brand-context';
import { log } from '@/lib/observability/logger';
import { completeOnboarding } from '@/lib/onboarding/complete.server';
import { completesOnLoad } from '@/lib/onboarding/resumeScreen';
import { isOnboardingComplete } from '@/lib/onboarding/state';
import { ensureOnboardingState } from '@/lib/onboarding/storage';
import { createSupabaseServerClient } from '@/lib/supabase/server';

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

type OnboardingPageProps = {
  searchParams?: Promise<{ brand?: string }>;
};

export default async function OnboardingPage({ searchParams }: OnboardingPageProps) {
  const supabase = await createSupabaseServerClient();
  const user = await claimsIdentityOf(supabase);

  if (!user) {
    redirect('/login');
  }

  const { brand: brandIdParam } = (searchParams ? await searchParams : {}) as { brand?: string };
  const { activeBrandId, brandAccess, brandSummaries, permissions } = await getActiveBrandContext();
  const { brandId, state } = await ensureOnboardingState(brandIdParam);

  if (isOnboardingComplete(state)) {
    redirect('/dashboard');
  }
  // The brand context already read the active brand's access; any other brand reads its own.
  const access = activeBrandId === brandId ? brandAccess : await readBrandAccess(brandId);
  if (completesOnLoad(state, access)) {
    // On failure the plan screen renders and its Continue button retries.
    const completed = await completeOnboarding(brandId).then(
      () => true,
      (error: unknown) => {
        log.warn('[onboarding] completing an entitled brand on load failed', {
          brandId,
          error: String(error),
        });
        return false;
      },
    );
    if (completed) redirect('/dashboard');
  }

  // Without the name it was created under, the switcher labels this brand with what is known.
  const emails = user.email ? [user.email] : [];
  const listed = brandSummaries.filter(
    (brand) => brand.id !== brandId || !isPlaceholderBrandName(brand.name ?? '', emails),
  );

  return (
    <ActiveBrandProvider
      activeBrandId={brandId}
      brandSummaries={listed}
      user={user}
      permissions={permissions}
    >
      <OnboardingExperience
        // Another brand starts clean: no state, run or draft of this one carries over.
        key={brandId}
        brandId={brandId}
        initialState={state}
        accountId={user.id}
        accountEmail={user.email ?? null}
        // A brand that already holds a product goes straight in; completion verifies it again.
        planRequired={access.billingLive && access.products.length === 0}
        staff={isStaffUser(user)}
      />
    </ActiveBrandProvider>
  );
}
