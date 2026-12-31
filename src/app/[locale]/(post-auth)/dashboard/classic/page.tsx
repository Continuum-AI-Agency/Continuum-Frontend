import { redirect } from 'next/navigation';
import { getActiveBrandContext } from '@/lib/brands/active-brand-context';
import { classicHomeOpen } from '@/lib/live/rollout';
import { readClassicHomeUntil } from '@/lib/live/rollout.server';
import { ClassicHome } from '../ClassicHome';

// «Inicio anterior»: the old Inicio while it sits beside Live (owner decision 2026-12-30). From
// the rollout switch's date on (public.live_rollout.classic_home_until, lib/live/rollout.ts) the
// address opens Live instead, as does any visit before the old Inicio is offered at all.

type SearchValue = string | string[] | undefined;

type ClassicHomePageProps = {
  searchParams?: Promise<{ view?: SearchValue; homeDraft?: SearchValue }>;
};

export default async function ClassicHomePage({ searchParams }: ClassicHomePageProps) {
  const [params, { activeBrandId, brandSummaries, user }, until] = await Promise.all([
    searchParams,
    getActiveBrandContext(),
    readClassicHomeUntil(),
  ]);
  if (!activeBrandId) redirect('/onboarding');
  if (!until || !classicHomeOpen(until, new Date())) redirect('/dashboard');
  const brandName = brandSummaries.find((brand) => brand.id === activeBrandId)?.name ?? null;
  return (
    <ClassicHome
      brandId={activeBrandId}
      brandName={brandName}
      userId={user?.id ?? null}
      view={params?.view}
      homeDraft={params?.homeDraft}
      basePath="/dashboard/classic"
      classicHomeUntil={until}
    />
  );
}
