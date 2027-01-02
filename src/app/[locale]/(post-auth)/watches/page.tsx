import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { automationSections } from '@/components/automations/automationSections';
import { PageTopBar } from '@/components/navigation/PageTopBar';
import { WatchesHome } from '@/components/scout/WatchesHome';
import { getActiveBrandContext } from '@/lib/brands/active-brand-context';
import { readWatchPrefill } from '@/lib/scout/watchDraft';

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
      {/* One bar: the area's sections live in the app header, not in a title row here. */}
      <PageTopBar
        sections={automationSections(uiText)}
        active="watches"
        label={uiText('topbarSections')}
        testIdPrefix="automations"
      />
      <div className="mx-auto max-w-5xl">
        <h1 className="sr-only">{uiText('watch_page_title')}</h1>
        <WatchesHome
          key={JSON.stringify([activeBrandId, prefill])}
          brandId={activeBrandId}
          prefill={prefill}
        />
      </div>
    </main>
  );
}
