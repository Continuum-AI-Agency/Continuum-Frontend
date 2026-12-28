import 'server-only';

import { cache } from 'react';
import { z } from 'zod';
import { requireClaimsIdentity } from '@/lib/auth/claims';
import type { AuthIdentity } from '@/lib/auth/identity';
import { brandAccessFrom, describeSupabaseError } from '@/lib/billing/brandAccess.server';
import type { BrandAccess } from '@/lib/billing/productAccess';
import { logoUrlFor, readyLogoUrl } from '@/lib/brands/brand-logo-url.server';
import type { BrandSummary } from '@/lib/repositories/brandProfile';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export type ActiveBrandContext = {
  activeBrandId: string | null;
  brandSummaries: BrandSummary[];
  permissions: Array<{
    brand_profile_id: string;
    role: string | null;
  }>;
  /**
   * What the active brand may open: its billing products, whether billing is live, and (until
   * the go-live cutover) the tier that decides access while it is not.
   */
  brandAccess: BrandAccess;
  user: AuthIdentity | null;
};

const NO_BRAND_ACCESS: BrandAccess = {
  billingLive: false,
  products: [],
  entitlements: null,
  legacyTier: 0,
};

const appShellSchema = z.object({
  permissions: z.array(z.object({ brand_profile_id: z.string(), role: z.string().nullable() })),
  brands: z.array(
    z.object({
      id: z.string(),
      name: z.string().nullable(),
      logo_path: z.string().nullable(),
      completed: z.boolean(),
      updated_at: z.string().nullable(),
      pending: z.boolean(),
    }),
  ),
  active_brand_id: z.string().nullable(),
  entitlements: z.unknown(),
  billing_error: z.string().nullable(),
  tier: z.number().nullable(),
});

/**
 * Who is signed in, their brands, this session's brand and what it may open.
 *
 * One database call. `brand_profiles.app_shell()` joins pending invites, reads the memberships
 * and brands, resolves the session's brand (and remembers the fallback when that brand is gone)
 * and reads its entitlements. Every signed-in page waits for this, so a second call here is a
 * second round trip on every page.
 */
export const getActiveBrandContext = cache(async (): Promise<ActiveBrandContext> => {
  const supabase = await createSupabaseServerClient();
  const user = await requireClaimsIdentity();

  const { data, error } = await supabase.schema('brand_profiles').rpc('app_shell');
  // A failed read is not an empty one. Treated as "no brands", a database timeout sent signed-in
  // users to onboarding as if their data were gone; thrown, the error boundary offers a retry.
  if (error) {
    throw new Error(`[activeBrand] app_shell failed: ${describeSupabaseError(error)}`, {
      cause: error,
    });
  }
  const shell = appShellSchema.parse(data);
  const activeBrandId = shell.active_brand_id;

  // The shell draws one logo, the active brand's. The others appear only in brand menus, which
  // load them on opening (useBrandLogos); here they get a URL only when one is already at hand.
  const brandSummaries: BrandSummary[] = await Promise.all(
    shell.brands.map(async (brand) => {
      const logo = brand.logo_path ? { path: brand.logo_path, updatedAt: brand.updated_at } : null;
      const isActive = brand.id === activeBrandId;
      return {
        id: brand.id,
        name: brand.name ?? 'Untitled brand',
        completed: brand.completed,
        logoPath: brand.logo_path,
        logoUrl: !logo
          ? null
          : isActive
            ? await logoUrlFor(supabase, user.id, logo)
            : readyLogoUrl(user.id, logo),
        isPending: brand.pending,
      };
    }),
  );

  return {
    activeBrandId,
    brandSummaries,
    permissions: shell.permissions,
    brandAccess: activeBrandId
      ? brandAccessFrom(
          activeBrandId,
          { data: shell.entitlements, error: shell.billing_error },
          shell.tier ?? 0,
        )
      : NO_BRAND_ACCESS,
    user,
  };
});
