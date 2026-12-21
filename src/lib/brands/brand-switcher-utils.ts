export type UserLike =
  | {
      app_metadata?: unknown | null;
    }
  | null
  | undefined;

export type BrandSummaryLike = {
  id: string;
  name?: string | null;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

export function getUserRoles(user: UserLike): string[] {
  const metadata = isRecord(user?.app_metadata) ? user.app_metadata : null;
  const roles = metadata?.roles;
  return isStringArray(roles) ? roles : [];
}

export function isAdminUser(user: UserLike): boolean {
  const metadata = isRecord(user?.app_metadata) ? user.app_metadata : null;
  const isAdminFlag = Boolean(metadata?.is_admin);
  if (isAdminFlag) return true;
  return getUserRoles(user).includes('admin');
}

export function getActiveBrandLabel(
  brandSummaries: BrandSummaryLike[],
  activeBrandId: string,
): string {
  return brandSummaries.find((brand) => brand.id === activeBrandId)?.name || 'Brands';
}

export function getBrandMenuItemLabel(brand: BrandSummaryLike): string {
  return brand.name?.trim() || 'Untitled brand';
}

/**
 * A brand's name is derived from the scraped site title at onboarding, so re-running
 * onboarding mints a second, genuinely distinct row with the identical name — the
 * switcher then shows what looks like the same brand twice with no way to tell them
 * apart. Same idiom as the admin console's `formatBrandDisambiguationLabel`: append a
 * short id tail, and only for the names that actually collide, so the common case
 * stays clean.
 */
export function getBrandMenuLabels(brands: readonly BrandSummaryLike[]): string[] {
  const owners = new Map<string, string | null>();
  const names = brands.map((brand) => {
    const name = getBrandMenuItemLabel(brand);
    const owner = owners.get(name);
    if (owner === undefined) owners.set(name, brand.id);
    else if (owner !== brand.id) owners.set(name, null);
    return name;
  });
  return names.map((name, index) =>
    owners.get(name) === null ? `${name} — …${brands[index].id.slice(-6)}` : name,
  );
}
