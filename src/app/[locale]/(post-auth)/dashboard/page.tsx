import { redirect } from 'next/navigation';
import type { LiveTab } from '@/components/live/header/LiveHeader';
import { LiveShell } from '@/components/live/shell/LiveShell';
import { getActiveBrandContext } from '@/lib/brands/active-brand-context';
import { readLiveNowOnServer } from '@/lib/live/now.server';
import { resolveInitialMetaAdAccountId } from '@/lib/paid-media/accountId';
import { fetchAssignedAdAccounts } from '@/lib/paid-media/paid-media-data.server.ts';
import { ClassicHome } from './ClassicHome';
import { LiveMessages } from './LiveMessages';

// /dashboard is Live: the canvas the agents feed (Now) and the conversations that fed it
// (Sessions). The Now read happens here so the canvas paints from the HTML; when the Backend says
// Live is not on for this brand (or does not serve Live), the classic Home renders instead. Live
// speaks the reader's Live language (LiveMessages): English unless they chose Spanish.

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
  const [params, { activeBrandId, brandSummaries, user }] = await Promise.all([
    searchParams,
    getActiveBrandContext(),
  ]);
  if (!activeBrandId) {
    redirect('/onboarding');
  }
  const brandName = brandSummaries.find((brand) => brand.id === activeBrandId)?.name ?? null;

  // The Now read and the ad-account read only need the brand, so they run side by side instead of
  // one after the other. The account read is a cheap RPC that never throws; a brand without Live
  // drops its answer unread.
  const assignedAccountsRead = fetchAssignedAdAccounts(activeBrandId);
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

  const assignedAccounts = await assignedAccountsRead;
  const canvasParam = single(params?.canvas);
  const asked = single(params?.tab);
  const tab: LiveTab = asked === 'sessions' || asked === 'execute' ? asked : 'now';

  return (
    <LiveMessages>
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
    </LiveMessages>
  );
}
