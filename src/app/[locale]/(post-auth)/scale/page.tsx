import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { ProductGate } from '@/components/billing/ProductGate';
import { resolveAutomationDeploymentEnvironment } from '@/lib/automations/access';
import { getActiveBrandContext } from '@/lib/brands/active-brand-context';
import { legacyJainaHref } from '@/lib/jaina/legacyRedirect';
import { resolveInitialMetaAdAccountId } from '@/lib/paid-media/accountId';
import { fetchAssignedAdAccounts } from '@/lib/paid-media/paid-media-data.server.ts';
import PaidMediaClientPage from './PaidMediaClient';

export default async function PaidMediaPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  // Jaina's tab moved to /jaina (one Jaina for paid and organic). Before the gate, so a brand with
  // only Organic Plus reaches Jaina instead of Billing.
  const jainaHref = legacyJainaHref('/scale', (await searchParams) ?? {});
  if (jainaHref) redirect(jainaHref);

  const { activeBrandId, brandSummaries } = await getActiveBrandContext();

  if (!activeBrandId) {
    redirect('/onboarding');
  }

  const denied = await ProductGate('scale');
  if (denied) return denied;

  const activeBrand = brandSummaries.find((brand) => brand.id === activeBrandId);
  const brandName = activeBrand?.name ?? (await getTranslations('scale'))('untitledBrand');

  // Campaign indexes load client-side after account selection to avoid a sequential
  // server waterfall.
  const assignedAccounts = await fetchAssignedAdAccounts(activeBrandId);

  // Seed the selection with an ASSIGNED account so first paint never pins one the
  // brand can merely reach (which the optimizer would then reject). With nothing
  // assigned, or the lookup unavailable, nothing is seeded and the account picker
  // auto-selects from the integration summary rather than dead-ending the page.
  const firstAccountId = resolveInitialMetaAdAccountId(assignedAccounts);

  return (
    <div className="h-[var(--app-content-h)] min-h-[var(--workspace-min-height)] w-full min-w-0 overflow-hidden">
      <PaidMediaClientPage
        brandProfileId={activeBrandId}
        brandName={brandName}
        brandLogoUrl={activeBrand?.logoUrl ?? null}
        initialAdAccountId={firstAccountId}
        deploymentEnvironment={resolveAutomationDeploymentEnvironment({
          nodeEnv: process.env.NODE_ENV,
          vercelEnv: process.env.VERCEL_ENV,
          siteUrl: process.env.NEXT_PUBLIC_SITE_URL,
        })}
      />
    </div>
  );
}
