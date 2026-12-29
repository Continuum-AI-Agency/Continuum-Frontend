import { redirect } from 'next/navigation';
import { ConfirmInviteEmail } from '@/components/onboarding/ConfirmInviteEmail';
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

// Blocks on purpose: this address usually answers with a redirect, and streaming a frame first
// would turn that 307 into a page that redirects itself. See instantOptOuts.test.ts.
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
  // Every brand this person has is one they were invited to and have not joined. Setting one up
  // would create a second brand beside the one waiting for them.
  const invitedTo = activeBrandId ? undefined : brandSummaries.find((brand) => brand.isPending);
  if (invitedTo && user.email) {
    return <ConfirmInviteEmail email={user.email} brandName={invitedTo.name} />;
  }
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

  const defaultUrl = inferDomainFromEmail(user.email);

  return (
    <ActiveBrandProvider
      activeBrandId={brandId}
      brandSummaries={brandSummaries}
      user={user}
      permissions={permissions}
    >
      <OnboardingExperience
        brandId={brandId}
        initialState={state}
        defaultUrl={defaultUrl}
        planRequired={access.billingLive}
        staff={isStaffUser(user)}
      />
    </ActiveBrandProvider>
  );
}

const GENERIC_EMAIL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'outlook.com',
  'hotmail.com',
  'icloud.com',
  'proton.me',
  'protonmail.com',
  'aol.com',
  'live.com',
  'me.com',
]);

function inferDomainFromEmail(email: string | null | undefined): string | null {
  if (!email) return null;
  const at = email.lastIndexOf('@');
  if (at < 0) return null;
  const domain = email.slice(at + 1).toLowerCase();
  if (!domain || GENERIC_EMAIL_DOMAINS.has(domain)) return null;
  return domain;
}
