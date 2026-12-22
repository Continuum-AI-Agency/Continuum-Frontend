import { describe, expect, test } from 'bun:test';
import {
  type BrandEntitlements,
  brandEntitlementsSchema,
  type ProductCode,
} from '@continuum/contracts';
import {
  type BrandAccess,
  billingHref,
  creditsHref,
  decideProductGate,
  type GatedSurface,
  isEntryLocked,
  isPaidBrand,
  jainaPlansOf,
  lockedProducts,
  onboardingNeedsPlan,
  safeReturnPath,
} from './productAccess';

const live = (products: ProductCode[]): BrandAccess => ({
  billingLive: true,
  products,
  entitlements: null,
  legacyTier: 0,
});
const notLive = (legacyTier: number): BrandAccess => ({
  billingLive: false,
  products: [],
  entitlements: null,
  legacyTier,
});

const ALL_PRODUCTS: ProductCode[] = ['mcp', 'organic_agent', 'paid_media', 'studio', 'trends'];

/** A live read through the contracts schema, so the fixture cannot drift from the RPC's shape. */
const liveWith = (
  legacyTier: number,
  patch: Pick<BrandEntitlements, 'planCode' | 'billingModel' | 'products'>,
): BrandAccess => ({
  billingLive: true,
  products: patch.products,
  legacyTier,
  entitlements: brandEntitlementsSchema.parse({
    brandId: '00000000-0000-4000-8000-0000000000b2',
    status: 'active',
    plans: [],
    addons: [],
    trendsTier: null,
    buckets: [],
    creditBalance: { totalCredits: 0, purchasedCredits: 0, rolloverCredits: 0 },
    ...patch,
  }),
});
const grandfathered = (legacyTier: number) =>
  liveWith(legacyTier, {
    planCode: 'grandfathered',
    billingModel: 'none',
    products: ['organic_agent', 'paid_media', 'studio', 'trends', 'mcp'],
  });
const FORGE_TOAST = {
  kind: 'legacy',
  description: 'Forge is available on Tier 3. Please contact an Administrator.',
};

const SURFACES: GatedSurface[] = ['ai-studio', 'organic', 'scale', 'approvals', 'forge'];
const decide = (access: BrandAccess) =>
  Object.fromEntries(SURFACES.map((surface) => [surface, decideProductGate(surface, access)]));

describe('decideProductGate — billing live (the product matrix)', () => {
  test('an Organic Plus brand opens Canvas and Organic, and is sent to Billing for paid media', () => {
    expect(decide(live(['organic_agent', 'studio']))).toEqual({
      'ai-studio': { kind: 'allow' },
      organic: { kind: 'allow' },
      scale: { kind: 'billing', href: '/settings?section=billing&need=paid_media&from=%2Fscale' },
      approvals: {
        kind: 'billing',
        href: '/settings?section=billing&need=paid_media&from=%2Fscale%2Fapprovals',
      },
      forge: { kind: 'billing', href: '/settings?section=billing&need=paid_media&from=%2Fforge' },
    });
  });

  test('a Performance Plus brand opens paid media only', () => {
    expect(decide(live(['paid_media']))).toEqual({
      'ai-studio': {
        kind: 'billing',
        href: '/settings?section=billing&need=studio&from=%2Fai-studio',
      },
      organic: {
        kind: 'billing',
        href: '/settings?section=billing&need=organic_agent&from=%2Forganic',
      },
      scale: { kind: 'allow' },
      approvals: { kind: 'allow' },
      forge: { kind: 'allow' },
    });
  });

  test('a brand with no product is sent to Billing everywhere — a high tier grants nothing', () => {
    const decisions = decide({ ...live([]), legacyTier: 3 });
    expect(Object.values(decisions).every((decision) => decision.kind === 'billing')).toBe(true);
  });
});

describe('decideProductGate — Campaign Canvas (PP-DT-C-campaign-canvas-skips-product-gate)', () => {
  test('needs Performance Plus like every /scale page, and offers the way back to the Canvas', () => {
    expect(decideProductGate('campaign-canvas' as GatedSurface, live(['organic_agent']))).toEqual({
      kind: 'billing',
      href: '/settings?section=billing&need=paid_media&from=%2Fscale%2Fcampaign-canvas',
    });
    expect(decideProductGate('campaign-canvas' as GatedSurface, live(['paid_media']))).toEqual({
      kind: 'allow',
    });
  });

  test('keeps the tier gate of the other /scale pages while billing is not live', () => {
    expect(decideProductGate('campaign-canvas' as GatedSurface, notLive(0)).kind).toBe('legacy');
    expect(decideProductGate('campaign-canvas' as GatedSurface, notLive(1))).toEqual({
      kind: 'allow',
    });
  });
});

describe('decideProductGate — billing live, grandfathered brands keep Forge at tier 3', () => {
  test('a grandfathered tier-2 brand opens every surface but Forge, which gets the tier toast', () => {
    expect(decide(grandfathered(2))).toEqual({
      'ai-studio': { kind: 'allow' },
      organic: { kind: 'allow' },
      scale: { kind: 'allow' },
      approvals: { kind: 'allow' },
      forge: FORGE_TOAST,
    });
  });

  test('a grandfathered tier-3 brand opens everything', () => {
    expect(Object.values(decide(grandfathered(3))).every((d) => d.kind === 'allow')).toBe(true);
  });

  test('only Forge keeps its tier: a grandfathered tier-0 brand still opens Canvas and paid media', () => {
    expect(decide(grandfathered(0))).toMatchObject({
      'ai-studio': { kind: 'allow' },
      scale: { kind: 'allow' },
      approvals: { kind: 'allow' },
      forge: FORGE_TOAST,
    });
  });

  test('without the product a grandfathered brand is sent to Billing, not the tier toast', () => {
    const access = liveWith(3, {
      planCode: 'grandfathered',
      billingModel: 'none',
      products: ['studio'],
    });
    expect(decideProductGate('forge', access)).toEqual({
      kind: 'billing',
      href: '/settings?section=billing&need=paid_media&from=%2Fforge',
    });
  });

  test('internal (reads as Contract) and Stripe brands open Forge at tier 0', () => {
    const internal = liveWith(0, {
      planCode: 'grandfathered',
      billingModel: 'contract',
      products: ALL_PRODUCTS,
    });
    const stripe = liveWith(0, {
      planCode: 'paid_media',
      billingModel: 'stripe',
      products: ['paid_media'],
    });
    expect(decideProductGate('forge', internal)).toEqual({ kind: 'allow' });
    expect(decideProductGate('forge', stripe)).toEqual({ kind: 'allow' });
  });

  test('a live read that failed (entitlements null) falls back to products alone', () => {
    expect(decideProductGate('forge', { ...live(['paid_media']), legacyTier: 0 })).toEqual({
      kind: 'allow',
    });
  });
});

describe('decideProductGate — billing NOT live (PGRST106): exactly the tier gates of today', () => {
  test('tier 0 is bounced from AI Studio, Scale, Approvals and Forge; Organic had no gate', () => {
    expect(decide(notLive(0))).toEqual({
      'ai-studio': {
        kind: 'legacy',
        description: 'AI Studio is a paid feature. Please contact an Administrator.',
      },
      organic: { kind: 'allow' },
      scale: {
        kind: 'legacy',
        description: 'Paid Media is a paid feature. Please contact an Administrator.',
      },
      approvals: {
        kind: 'legacy',
        description: 'Approvals is a paid feature. Please contact an Administrator.',
      },
      forge: {
        kind: 'legacy',
        description: 'Forge is available on Tier 3. Please contact an Administrator.',
      },
    });
  });

  test('tiers 1 and 2 open everything except Forge; tier 3 opens everything', () => {
    for (const tier of [1, 2]) {
      const decisions = decide(notLive(tier));
      expect(decisions.forge?.kind).toBe('legacy');
      expect(
        (['ai-studio', 'organic', 'scale', 'approvals'] as const).map((s) => decisions[s]?.kind),
      ).toEqual(['allow', 'allow', 'allow', 'allow']);
    }
    expect(Object.values(decide(notLive(3))).every((d) => d.kind === 'allow')).toBe(true);
  });

  test('not live never redirects to Billing', () => {
    for (const tier of [0, 1, 2, 3]) {
      expect(Object.values(decide(notLive(tier))).some((d) => d.kind === 'billing')).toBe(false);
    }
  });
});

describe('decideProductGate — Jaina opens with either plan (owner, 2026-12-20)', () => {
  test('an Organic Plus brand, a Performance Plus brand and a brand with both all open /jaina', () => {
    expect(decideProductGate('jaina', live(['organic_agent', 'studio']))).toEqual({
      kind: 'allow',
    });
    expect(decideProductGate('jaina', live(['paid_media']))).toEqual({ kind: 'allow' });
    expect(decideProductGate('jaina', live(['organic_agent', 'paid_media']))).toEqual({
      kind: 'allow',
    });
  });

  test('a brand with neither plan is offered Performance Plus, with the way back to Jaina', () => {
    expect(decideProductGate('jaina', live(['studio', 'trends']))).toEqual({
      kind: 'billing',
      href: '/settings?section=billing&need=paid_media&from=%2Fjaina',
    });
  });

  test('billing not live: Jaina had no tier gate of its own, so every tier opens it', () => {
    for (const tier of [0, 1, 3]) {
      expect(decideProductGate('jaina', notLive(tier))).toEqual({ kind: 'allow' });
    }
  });
});

describe('jainaPlansOf (the skills Jaina offers on her page)', () => {
  test('names the plans the brand holds; a brand billing does not cover holds both', () => {
    expect(jainaPlansOf(live(['organic_agent']))).toEqual({ paid: false, organic: true });
    expect(jainaPlansOf(live(['paid_media']))).toEqual({ paid: true, organic: false });
    expect(jainaPlansOf(live(['paid_media', 'organic_agent']))).toEqual({
      paid: true,
      organic: true,
    });
    expect(jainaPlansOf(notLive(0))).toEqual({ paid: true, organic: true });
  });
});

describe('isEntryLocked (sidebar)', () => {
  test('an entry one product opens is locked without it', () => {
    expect(isEntryLocked({ product: 'paid_media' }, ['paid_media'])).toBe(true);
    expect(isEntryLocked({ product: 'paid_media' }, ['studio'])).toBe(false);
    expect(isEntryLocked({}, ['paid_media'])).toBe(false);
  });

  test('Jaina is locked only when the brand has neither plan', () => {
    const jaina = { anyOfProducts: ['paid_media', 'organic_agent'] as ProductCode[] };
    expect(isEntryLocked(jaina, ['paid_media'])).toBe(false);
    expect(isEntryLocked(jaina, ['organic_agent'])).toBe(false);
    expect(isEntryLocked(jaina, ['paid_media', 'organic_agent'])).toBe(true);
    expect(isEntryLocked(jaina, [])).toBe(false);
  });
});

describe('lockedProducts (sidebar)', () => {
  test('live: locks exactly the sold products the brand lacks', () => {
    expect(lockedProducts(live(['organic_agent', 'studio']))).toEqual(['paid_media']);
    expect(lockedProducts(live([]))).toEqual(['studio', 'organic_agent', 'paid_media']);
    expect(lockedProducts(live(['studio', 'organic_agent', 'paid_media', 'trends']))).toEqual([]);
  });

  test('not live: no locks at all, whatever the tier', () => {
    expect(lockedProducts(notLive(0))).toEqual([]);
  });
});

describe('onboardingNeedsPlan', () => {
  test('live with no product cannot complete; any product (paid or Contract) can', () => {
    expect(onboardingNeedsPlan(live([]))).toBe(true);
    expect(onboardingNeedsPlan(live(['paid_media']))).toBe(false);
  });

  test('not live completes exactly as today', () => {
    expect(onboardingNeedsPlan(notLive(0))).toBe(false);
  });
});

describe('isPaidBrand (library)', () => {
  test('live: any active product; not live: tier > 0', () => {
    expect(isPaidBrand(live([]))).toBe(false);
    expect(isPaidBrand(live(['trends']))).toBe(true);
    expect(isPaidBrand(notLive(0))).toBe(false);
    expect(isPaidBrand(notLive(2))).toBe(true);
  });
});

describe('the way back from Billing (?from=)', () => {
  test('only a same-origin path outside Settings is offered', () => {
    expect(safeReturnPath('/studio?room=1')).toBe('/studio?room=1');
    for (const unsafe of ['//evil.com', '/\\evil.com', 'https://evil.com', '', null, undefined]) {
      expect(safeReturnPath(unsafe)).toBeNull();
    }
    expect(safeReturnPath('/settings?section=billing')).toBeNull();
    expect(safeReturnPath('/settingsx')).toBe('/settingsx');
  });

  test('hrefs carry it encoded, and drop an unsafe one', () => {
    expect(creditsHref('/studio?room=1')).toBe(
      '/settings?section=billing&from=%2Fstudio%3Froom%3D1#credits',
    );
    expect(creditsHref('//evil.com')).toBe('/settings?section=billing#credits');
    expect(billingHref()).toBe('/settings?section=billing');
    expect(billingHref('studio', '/ai-studio')).toBe(
      '/settings?section=billing&need=studio&from=%2Fai-studio',
    );
  });
});
