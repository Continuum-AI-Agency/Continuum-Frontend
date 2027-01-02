import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import CampaignFlowCanvasPage from '@/CampaignCanvas';
import { ProductGate } from '@/components/billing/ProductGate';
import { getActiveBrandContext } from '@/lib/brands/active-brand-context';

export async function generateMetadata(): Promise<Metadata> {
  const uiText = await getTranslations('scale');
  return {
    title: uiText('campaignCanvasMetadataTitle'),
    description: uiText('campaignCanvasMetadataDescription'),
  };
}

type CampaignCanvasPageProps = {
  /**
   * `?scaffold=<paid_scaffolds.id>` — set by a Jaina scaffold card's "Open on canvas" — and
   * `?session=`, the thread that card sits in, so the canvas can lead back to it.
   */
  searchParams: Promise<{ scaffold?: string | string[]; session?: string | string[] }>;
};

export default async function Page({ searchParams }: CampaignCanvasPageProps) {
  const { activeBrandId } = await getActiveBrandContext();
  if (!activeBrandId) {
    redirect('/onboarding');
  }

  // A Performance+ surface, behind the same gate as every /scale page: a brand without the plan
  // landed on a working canvas here (PP-DT-C-campaign-canvas-skips-product-gate).
  const denied = await ProductGate('campaign-canvas');
  if (denied) return denied;

  const { scaffold, session } = await searchParams;
  return (
    <CampaignFlowCanvasPage
      requestedScaffoldId={typeof scaffold === 'string' ? scaffold : null}
      requestedSessionId={typeof session === 'string' ? session : null}
    />
  );
}
