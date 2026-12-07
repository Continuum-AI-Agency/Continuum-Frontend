import { redirect } from 'next/navigation';
import type { LiveTab } from '@/components/live/header/LiveHeader';
import { LiveShell } from '@/components/live/shell/LiveShell';
import { getActiveBrandContext } from '@/lib/brands/active-brand-context';
import { readLiveNowOnServer } from '@/lib/live/now.server';
import { resolveInitialMetaAdAccountId } from '@/lib/paid-media/accountId';
import { fetchAssignedAdAccounts } from '@/lib/paid-media/paid-media-data.server.ts';
import { ClassicHome } from './ClassicHome';
import { LiveBrandMessages } from './LiveBrandMessages';

// /dashboard is Live: the canvas the agents feed (Now) and the conversations that fed it
// (Sessions). The Now read happens here so the canvas paints from the HTML; when the Backend says
// Live is not on for this brand (or does not serve Live), the classic Home renders instead. Live
// speaks the brand's language (LiveBrandMessages); the classic Home keeps the account's.

type SearchValue = string | string[] | undefined;

type DashboardPageProps = {
  searchParams?: Promise<{
    view?: SearchValue;
    homeDraft?: SearchValue;
    tab?: SearchValue;
    canvas?: SearchValue;
    session?: SearchValue;
  }>;
};

const single = (value: SearchValue): string | null =>
  typeof value === 'string' && value.length > 0 ? value : null;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function DashboardPage({ searchParams }: DashboardPageProps) {
  const params = await searchParams;
  const { activeBrandId, brandSummaries, user } = await getActiveBrandContext();
  if (!activeBrandId) {
    redirect('/onboarding');
  }
  const brandName = brandSummaries.find((brand) => brand.id === activeBrandId)?.name ?? null;

  const live = await readLiveNowOnServer(activeBrandId);

  if (live.kind === 'not_enabled' || live.kind === 'not_deployed') {
    return (
      <ClassicHome
        brandId={activeBrandId}
        brandName={brandName}
        userId={user?.id ?? null}
        view={params?.view}
        homeDraft={params?.homeDraft}
      />
    );
  }

  // Only Live's chat reads the ad account, so the classic Home never pays for it.
  const assignedAccounts = await fetchAssignedAdAccounts(activeBrandId);
  const canvasParam = single(params?.canvas);
  const tab: LiveTab = single(params?.tab) === 'sessions' ? 'sessions' : 'now';

  return (
    <LiveBrandMessages brandId={activeBrandId}>
      <LiveShell
        brandId={activeBrandId}
        brandName={brandName ?? ''}
        userId={user?.id ?? null}
        adAccountId={resolveInitialMetaAdAccountId([], assignedAccounts)}
        initialNow={live.kind === 'ready' ? live.now : null}
        initialTab={tab}
        initialCanvasId={canvasParam && UUID.test(canvasParam) ? canvasParam : null}
        initialSessionId={single(params?.session)}
      />
    </LiveBrandMessages>
  );
}
