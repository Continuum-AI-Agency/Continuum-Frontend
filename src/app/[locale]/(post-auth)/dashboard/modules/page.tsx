import { redirect } from 'next/navigation';
import { LibraryView } from '@/components/live/library/LibraryView';
import { LIVE_PAGE_FRAME, LIVE_PAGE_INNER } from '@/components/live/shell/frame';
import { getActiveBrandContext } from '@/lib/brands/active-brand-context';
import { readLiveNowOnServer } from '@/lib/live/now.server';
import { LiveMessages } from '../LiveMessages';

// /dashboard/modules — the Module library: every module Live can run, previewed in its own form,
// configured and added to a canvas. Only a brand Live is on for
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
        <LiveMessages>
          <LibraryView brandId={activeBrandId} />
        </LiveMessages>
      </div>
    </section>
  );
}
