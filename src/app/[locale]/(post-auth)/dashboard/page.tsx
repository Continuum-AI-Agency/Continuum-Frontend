import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { LiveTab } from '@/components/live/header/LiveHeader';
import { LiveNotOpen } from '@/components/live/shell/LiveNotOpen';
import { LiveShell } from '@/components/live/shell/LiveShell';
import { getActiveBrandContext } from '@/lib/brands/active-brand-context';
import { hintNamesBrand, LIVE_CANVAS_HINT_COOKIE } from '@/lib/live/canvasHint';
import { readLiveCanvasesOnServer, readLiveNowOnServer } from '@/lib/live/now.server';
import { resolveInitialMetaAdAccountId } from '@/lib/paid-media/accountId';
import { fetchAssignedAdAccounts } from '@/lib/paid-media/paid-media-data.server.ts';
import { LiveMessages } from './LiveMessages';

// /dashboard is Live: the canvas the agents feed (Now) and the conversations that fed it
// (Sessions). Live speaks the reader's Live language (LiveMessages): English unless they chose
// Spanish. It is every brand's home (owner, 2027-01-01: the old Inicio is gone): when the Backend
// says Live is not open for this brand yet (or does not serve Live), Live's not-yet state renders
// (LiveNotOpen), never the old Inicio and never a blank page.
//
// Two ways to send Live (speed lever 4):
//   - The browser keeps a canvas for this brand (the `continuum-live-canvas` hint, canvasHint.ts):
//     the shell goes out at once, without waiting for the Backend. The board reads start here and
//     stream to the page as promises (LiveShell `serverReads`); meanwhile the browser paints the
//     canvas it kept, and the reads reconcile it. A refusal heard then sends the page back here
//     without the hint, where the not-yet state is decided.
//   - Otherwise (a first visit on this browser) the Now read happens here, so the page knows Live
//     is on and the canvas paints from the HTML. The tab row's read starts beside it either way.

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
  const [params, { activeBrandId, brandSummaries, user }, cookieStore] = await Promise.all([
    searchParams,
    getActiveBrandContext(),
    cookies(),
  ]);
  if (!activeBrandId) {
    redirect('/onboarding');
  }
  const brandName = brandSummaries.find((brand) => brand.id === activeBrandId)?.name ?? null;

  // The Now read and the ad-account read only need the brand, so they run side by side instead of
  // one after the other. The account read is a cheap RPC that never throws; a brand without Live
  // drops its answer unread.
  const assignedAccountsRead = fetchAssignedAdAccounts(activeBrandId);
  const nowRead = readLiveNowOnServer(activeBrandId);
  const kept = hintNamesBrand(cookieStore.get(LIVE_CANVAS_HINT_COOKIE)?.value, activeBrandId);
  const live = kept ? null : await nowRead;

  if (live && (live.kind === 'not_enabled' || live.kind === 'not_deployed')) {
    return (
      <LiveMessages>
        <LiveNotOpen />
      </LiveMessages>
    );
  }

  // Started now, awaited by the browser's tab-row query instead of a request after hydration.
  const canvasesRead = readLiveCanvasesOnServer(activeBrandId);
  const assignedAccounts = await assignedAccountsRead;
  const canvasParam = single(params?.canvas);
  const asked = single(params?.tab);
  const tab: LiveTab = asked === 'sessions' || asked === 'execute' ? asked : 'now';

  return (
    <LiveMessages>
      {/* Keyed by brand: a brand switch (here or in another tab) re-renders this page in place, and
          the shell's board, tab and chat state belong to the brand it was opened for. Without the
          key the next brand asks for the previous brand's board (404) and shows «not enabled». */}
      <LiveShell
        key={activeBrandId}
        brandId={activeBrandId}
        brandName={brandName ?? ''}
        userId={user?.id ?? null}
        adAccountId={resolveInitialMetaAdAccountId(assignedAccounts)}
        initialNow={live?.kind === 'ready' ? live.now : null}
        serverReads={live ? { canvases: canvasesRead } : { now: nowRead, canvases: canvasesRead }}
        initialTab={tab}
        initialCanvasId={canvasParam && UUID.test(canvasParam) ? canvasParam : null}
        initialSessionId={single(params?.session)}
      />
    </LiveMessages>
  );
}
