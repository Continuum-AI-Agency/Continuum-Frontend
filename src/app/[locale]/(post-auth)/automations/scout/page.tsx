import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { automationSections } from '@/components/automations/automationSections';
import { PageTopBar } from '@/components/navigation/PageTopBar';
import { ScoutOperator } from '@/components/scout/ScoutOperator';
import { SentinelEpisodes } from '@/components/scout/SentinelEpisodes';
import { getActiveBrandContext } from '@/lib/brands/active-brand-context';

export default async function ScoutPage() {
  const uiText = await getTranslations('automations');
  const { activeBrandId } = await getActiveBrandContext();
  if (!activeBrandId) redirect('/onboarding');

  return (
    <main className="min-h-dvh bg-background px-6 py-8 md:px-10">
      {/* One bar: the area's sections live in the app header, not in a title row here. What
        Scout may do, and who sees this page, stays as the page's first line. */}
      <PageTopBar
        sections={automationSections(uiText)}
        active="scout"
        label={uiText('topbarSections')}
        testIdPrefix="automations"
      />
      <div className="mx-auto max-w-4xl">
        <h1 className="sr-only">{uiText('watch_agents_title')}</h1>
        <p className="mb-8 max-w-2xl text-sm text-muted-foreground">
          {uiText('the_brand_s_always_on_agent_what_it_may_do_on_ae852ae')}
        </p>
        <ScoutOperator brandId={activeBrandId} />
        <SentinelEpisodes brandId={activeBrandId} />
      </div>
    </main>
  );
}
