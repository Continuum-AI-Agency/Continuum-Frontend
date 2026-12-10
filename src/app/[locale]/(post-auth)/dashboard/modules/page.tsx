import { redirect } from 'next/navigation';
import { AllModulesView } from '@/components/live/shell/AllModulesView';
import { LIVE_PAGE_FRAME, LIVE_PAGE_INNER } from '@/components/live/shell/frame';
import { getActiveBrandContext } from '@/lib/brands/active-brand-context';
import { readLiveNowOnServer } from '@/lib/live/now.server';
import { LiveBrandMessages } from '../LiveBrandMessages';

// /dashboard/modules — every module Live can place, with "Add to Now". Only a brand Live is on for
// sees it; any other brand goes back to its Home, as /dashboard decides. Like the canvas, it speaks
// the brand's language.
export default async function LiveAllModulesPage() {
  const { activeBrandId } = await getActiveBrandContext();
  if (!activeBrandId) {
    redirect('/onboarding');
  }
  const live = await readLiveNowOnServer(activeBrandId);
  if (live.kind === 'not_enabled' || live.kind === 'not_deployed') {
    redirect('/dashboard');
  }
  return (
    <section className={LIVE_PAGE_FRAME}>
      <div className={LIVE_PAGE_INNER}>
        <LiveBrandMessages brandId={activeBrandId}>
          <AllModulesView brandId={activeBrandId} />
        </LiveBrandMessages>
      </div>
    </section>
  );
}
