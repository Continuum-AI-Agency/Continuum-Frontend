import { notFound } from 'next/navigation';
import { getActiveBrandContext } from '@/lib/brands/active-brand-context';
import { GoogleDriveHandoff } from './GoogleDriveHandoff';

// The MCP's brand_knowledge drive_import_begin link: Google's Picker only runs in a browser, so
// the agent hands the user here to pick files for the agent's brand. The brand need not have
// finished onboarding (an MCP-onboarded brand may not have); the Backend re-checks edit access
// on every call.
export const instant = false;

type GoogleDriveHandoffPageProps = {
  searchParams: Promise<{ brandId?: string | string[] }>;
};

export default async function GoogleDriveHandoffPage({ searchParams }: GoogleDriveHandoffPageProps) {
  const query = await searchParams;
  const brandId = Array.isArray(query.brandId) ? query.brandId[0] : query.brandId;
  const { brandSummaries, permissions } = await getActiveBrandContext();
  const permittedIds = new Set(permissions.map((permission) => permission.brand_profile_id));
  const brand = brandSummaries.find(
    (candidate) =>
      candidate.id === brandId && !candidate.isPending && permittedIds.has(candidate.id),
  );
  if (!brand) notFound();

  return <GoogleDriveHandoff brandId={brand.id} brandName={brand.name} />;
}
