import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { WatchesHome } from '@/components/watchman/WatchesHome';
import { getActiveBrandContext } from '@/lib/brands/active-brand-context';
import { readWatchPrefill } from '@/lib/watchman/watchDraft';

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

export default async function WatchesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const uiText = await getTranslations('automations');
  const { activeBrandId } = await getActiveBrandContext();
  if (!activeBrandId) redirect('/onboarding');
  const prefill = readWatchPrefill(await searchParams);

  return (
    <main className="min-h-dvh bg-background px-[var(--page-pad-inline)] py-8 md:px-10">
      <div className="mx-auto max-w-5xl">
        <p className="text-xs font-medium uppercase tracking-[0.16em] text-violet-500">
          {uiText('automations_ad1fb9e')}
        </p>
        <h1 className="mt-2 mb-6 text-3xl font-semibold tracking-tight">
          {uiText('watch_page_title')}
        </h1>
        <WatchesHome
          key={prefill ? JSON.stringify(prefill) : 'home'}
          brandId={activeBrandId}
          prefill={prefill}
        />
      </div>
    </main>
  );
}
