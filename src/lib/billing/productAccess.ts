import {
  type BrandEntitlements,
  keepsTierGate,
  type PlanCode,
  type ProductCode,
} from '@continuum/contracts';

export type BrandAccess = {
  /** False while PostgREST does not expose `billing` (PGRST106). */
  billingLive: boolean;
  /** The brand's active products. Empty when billing is not live or the read failed. */
  products: ProductCode[];
  /** The full `get_brand_entitlements` read. Null when billing is not live or the read failed. */
  entitlements: BrandEntitlements | null;
  // grandfathered: the tier-era access rule (`brand_profiles.tier`). Consulted while billing is not
  // live, and after go-live for a grandfathered brand's Forge. Kept at the cutover.
  legacyTier: number;
};

// Which product each gated page needs, and what a brand without it sees. Pure, so every branch
// — live or not — is decided (and unit-tested) here. The Frontend gate is a courtesy: the
// Backend refuses the same brands with 402 `product_required`.

export type GatedSurface =
  | 'ai-studio'
  | 'organic'
  | 'scale'
  | 'approvals'
  | 'campaign-canvas'
  | 'forge';

type SurfaceRule = {
  product: ProductCode;
  /** The page, so a brand sent to Billing from it is offered the way back after buying. */
  path: string;
  // Today's tier rule for this page; `null` = the page had no gate before billing. billing-cutover:
  // used only while billing is not live — except Forge's, which grandfathered brands keep (below).
  legacy: { minTier: number; description: string } | null;
  /** grandfathered: the tier rule outlives go-live for a grandfathered brand (Forge, tier 3). */
  keepsTierForGrandfathered?: true;
};

const SURFACES: Record<GatedSurface, SurfaceRule> = {
  'ai-studio': {
    product: 'studio',
    path: '/ai-studio',
    legacy: {
      minTier: 1,
      description: 'AI Studio is a paid feature. Please contact an Administrator.',
    },
  },
  organic: { product: 'organic_agent', path: '/organic', legacy: null },
  scale: {
    product: 'paid_media',
    path: '/scale',
    legacy: {
      minTier: 1,
      description: 'Paid Media is a paid feature. Please contact an Administrator.',
    },
  },
  approvals: {
    product: 'paid_media',
    path: '/scale/approvals',
    legacy: {
      minTier: 1,
      description: 'Approvals is a paid feature. Please contact an Administrator.',
    },
  },
  'campaign-canvas': {
    product: 'paid_media',
    path: '/scale/campaign-canvas',
    legacy: {
      minTier: 1,
      description: 'Campaign Canvas is a paid feature. Please contact an Administrator.',
    },
  },
  forge: {
    product: 'paid_media',
    path: '/forge',
    legacy: {
      minTier: 3,
      description: 'Forge is available on Tier 3. Please contact an Administrator.',
    },
    keepsTierForGrandfathered: true,
  },
};

/** The self-serve plan that sells each product (the Backend's 402 names the same one). */
export const PLAN_NAME_FOR_PRODUCT: Partial<Record<ProductCode, string>> = {
  studio: 'Organic Plus',
  organic_agent: 'Organic Plus',
  paid_media: 'Performance Plus',
  listening: 'Trends+',
};

/** The self-serve plans' display names (`billing.plan_definitions.display_name`). */
export const PLAN_NAME: Record<PlanCode, string> = {
  organic_studio: 'Organic Plus',
  paid_media: 'Performance Plus',
  trends_plus: 'Trends+',
};

/**
 * `?from=`: the page someone left for Billing. It rides through Stripe Checkout (see
 * `billingReturnUrl`) so the purchase toast can offer the way back — an offer, never a redirect.
 */
export const FROM_PARAM = 'from';

/**
 * A `from` worth offering: a same-origin path, never `//host` or `/\host` (an open redirect), and
 * never Settings itself.
 */
export function safeReturnPath(value: string | null | undefined): string | null {
  if (!value?.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return null;
  if (value === '/settings' || value.startsWith('/settings?') || value.startsWith('/settings/')) {
    return null;
  }
  return value;
}

const BILLING_PATH = '/settings/billing';

function withFrom(query: string, from: string | undefined): string {
  const safe = safeReturnPath(from);
  const params = [query, safe ? `${FROM_PARAM}=${encodeURIComponent(safe)}` : ''].filter(Boolean);
  return params.length ? `?${params.join('&')}` : '';
}

/** Settings → Billing, with the plan that grants `product` highlighted. */
export function billingHref(product?: ProductCode, from?: string): string {
  return `${BILLING_PATH}${withFrom(product ? `need=${product}` : '', from)}`;
}

/** The id of Settings → Billing's credit-pack section, which scrolls into view on that anchor. */
export const CREDITS_ANCHOR = 'credits';

/** Settings → Billing at the credit-pack section. */
export const CREDITS_HREF = `${BILLING_PATH}#${CREDITS_ANCHOR}`;

/** The X API credits section of Settings → Billing. */
export const X_CREDITS_ANCHOR = 'x-credits';

/** Settings → Billing at the X API credits section, for the brand an X publish failed on. */
export function xCreditsHref(brandId: string): string {
  return `${BILLING_PATH}?brand=${encodeURIComponent(brandId)}#${X_CREDITS_ANCHOR}`;
}

/** `CREDITS_HREF`, remembering the page the buyer came from. */
export function creditsHref(from?: string): string {
  return `${BILLING_PATH}${withFrom('', from)}#${CREDITS_ANCHOR}`;
}

export type ProductGateDecision =
  | { kind: 'allow' }
  | { kind: 'billing'; href: string }
  // The tier-era toast + redirect to the dashboard: not live, or a grandfathered brand's Forge.
  | { kind: 'legacy'; description: string };

export function decideProductGate(
  surface: GatedSurface,
  access: Pick<BrandAccess, 'billingLive' | 'products' | 'legacyTier' | 'entitlements'>,
): ProductGateDecision {
  const { product, path, legacy, keepsTierForGrandfathered } = SURFACES[surface];
  if (access.billingLive) {
    if (!access.products.includes(product)) {
      return { kind: 'billing', href: billingHref(product, path) };
    }
    const tierStillGates =
      keepsTierForGrandfathered && access.entitlements && keepsTierGate(access.entitlements);
    if (!tierStillGates) return { kind: 'allow' };
  }
  // Not live ⇒ exactly the tier gate each page had before billing; live ⇒ a grandfathered Forge.
  if (legacy && access.legacyTier < legacy.minTier) {
    return { kind: 'legacy', description: legacy.description };
  }
  return { kind: 'allow' };
}

const SIDEBAR_PRODUCTS: readonly ProductCode[] = ['studio', 'organic_agent', 'paid_media'];

/** Products whose sidebar entries carry a lock. None until billing is live. */
export function lockedProducts(
  access: Pick<BrandAccess, 'billingLive' | 'products'>,
): ProductCode[] {
  if (!access.billingLive) return [];
  return SIDEBAR_PRODUCTS.filter((product) => !access.products.includes(product));
}

/**
 * Onboarding may not complete for a brand with no product once billing is live — a paid plan or
 * a Contract grant. Before go-live it completes exactly as it always did.
 */
export function onboardingNeedsPlan(
  access: Pick<BrandAccess, 'billingLive' | 'products'>,
): boolean {
  return access.billingLive && access.products.length === 0;
}

/** "Paid" for the library's storage tier: any active product once live, else tier > 0. */
export function isPaidBrand(access: BrandAccess): boolean {
  // billing-cutover: the tier answers only while billing is not live.
  return access.billingLive ? access.products.length > 0 : access.legacyTier > 0;
}
