import { redirect } from 'next/navigation';
import { getActiveBrandContext } from '@/lib/brands/active-brand-context';
import { CLASSIC_HOME_HREF, classicHomeOffered } from '@/lib/live/classicHome';
import { ClassicHome } from '../ClassicHome';

// «Inicio anterior» (owner decision M11 a): the old Inicio for a brand whose home is Live. It is
// not in the left menu; the ⌘K palette opens it, through 7 February 2027 on Mexico City's calendar
// (lib/live/classicHome.ts). From the 8th this address opens Live instead, with no error page.

type SearchValue = string | string[] | undefined;

type ClassicHomePageProps = {
  searchParams?: Promise<{ view?: SearchValue; homeDraft?: SearchValue }>;
};

export default async function ClassicHomePage({ searchParams }: ClassicHomePageProps) {
  const [params, { activeBrandId, brandSummaries, user }] = await Promise.all([
    searchParams,
    getActiveBrandContext(),
  ]);
  // The clock is read after the request data, so the page renders per request.
  if (!classicHomeOffered(new Date())) redirect('/dashboard');
  if (!activeBrandId) redirect('/onboarding');
  const brandName = brandSummaries.find((brand) => brand.id === activeBrandId)?.name ?? null;
  return (
    <ClassicHome
      brandId={activeBrandId}
      brandName={brandName}
      userId={user?.id ?? null}
      view={params?.view}
      homeDraft={params?.homeDraft}
      basePath={CLASSIC_HOME_HREF}
    />
  );
}
