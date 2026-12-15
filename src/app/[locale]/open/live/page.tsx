import { notFound, redirect } from 'next/navigation';
import { getActiveBrandContext } from '@/lib/brands/active-brand-context';
import { setActiveBrandPreference } from '@/lib/brands/preferences';
import { resolveLiveHandoff } from '@/lib/live/live-handoff';
import { LiveAccountMismatch } from './LiveAccountMismatch';

// The MCP Live panel's "Open in Live" link. The browser has its own Continuum session, which is
// not necessarily the account connected in Claude, and its own active brand. So the link names
// the brand: switch to it when this account can open it (as /open/planner does), and otherwise
// say which account is signed in, instead of drawing another brand's (or an empty) board.
export const instant = false;

type LiveHandoffPageProps = {
  searchParams: Promise<{ brandId?: string | string[]; canvas?: string | string[] }>;
};

function first(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '');
}

export default async function LiveHandoffPage({ searchParams }: LiveHandoffPageProps) {
  const query = await searchParams;
  const { brandSummaries, permissions, user } = await getActiveBrandContext();
  const permittedIds = new Set(permissions.map((permission) => permission.brand_profile_id));
  const accessibleBrandIds = brandSummaries
    .filter((brand) => !brand.isPending && permittedIds.has(brand.id))
    .map((brand) => brand.id);

  const canvasId = first(query.canvas) || undefined;
  const handoff = resolveLiveHandoff({
    brandId: first(query.brandId),
    ...(canvasId ? { canvasId } : {}),
    accessibleBrandIds,
  });
  if (handoff.kind === 'invalid') notFound();
  if (handoff.kind === 'no_access') return <LiveAccountMismatch email={user?.email ?? null} />;

  await setActiveBrandPreference(handoff.brandId);
  redirect(handoff.destination);
}
